// Minimal SMTP client — dependency-free, STARTTLS + AUTH LOGIN — so invitation mail can really leave the box.
// Configure with SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS / MAIL_FROM (see .env.example).
import net from 'node:net';
import tls from 'node:tls';
import os from 'node:os';

export function smtpConfig(env = process.env) {
  if (!env.SMTP_HOST) return null;
  const secure = env.SMTP_SECURE === '1';
  return {
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || (secure ? 465 : 587)),
    secure,
    starttls: env.SMTP_STARTTLS !== '0',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || env.SMTP_USER || 'vesper@localhost',
    ehloName: env.SMTP_EHLO_NAME || os.hostname() || 'vesper.local',
    timeout: Number(env.SMTP_TIMEOUT_MS || 15000),
  };
}

function openSocket(cfg) {
  return new Promise((resolve, reject) => {
    const opts = { host: cfg.host, port: cfg.port };
    const done = () => resolve(sock);
    const sock = cfg.secure
      ? tls.connect({ ...opts, servername: cfg.host, rejectUnauthorized: process.env.SMTP_TLS_INSECURE !== '1' }, done)
      : net.connect(opts, done);
    sock.setTimeout(cfg.timeout, () => sock.destroy(new Error('SMTP socket timeout')));
    sock.once('error', reject);
  });
}

function upgradeSocket(sock, cfg) {
  return new Promise((resolve, reject) => {
    const t = tls.connect({ socket: sock, servername: cfg.host, rejectUnauthorized: process.env.SMTP_TLS_INSECURE !== '1' }, () => resolve(t));
    t.once('error', reject);
  });
}

// Reads SMTP replies (incl. multi-line "250-…" continuations) into a promise queue.
function reader(sock, timeout) {
  let buf = '';
  let lines = [];
  let queue = [];
  let waiter = null;
  let failure = null;
  const feed = (chunk) => {
    buf += chunk.toString('utf8');
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 2);
      lines.push(line);
      if (line.length < 4 || line[3] !== '-') {
        const resp = { code: Number(line.slice(0, 3)), text: lines.join('\n') };
        lines = [];
        if (waiter) { const w = waiter; waiter = null; w.resolve(resp); } else queue.push(resp);
      }
    }
  };
  const onErr = (err) => { failure = err; if (waiter) { const w = waiter; waiter = null; w.reject(err); } };
  sock.on('data', feed);
  sock.on('error', onErr);
  return {
    next() {
      if (queue.length) return Promise.resolve(queue.shift());
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { waiter = null; reject(new Error('SMTP response timeout')); }, timeout);
        waiter = {
          resolve: (r) => { clearTimeout(timer); resolve(r); },
          reject: (e) => { clearTimeout(timer); reject(e); },
        };
      });
    },
    detach() { sock.removeListener('data', feed); sock.removeListener('error', onErr); },
  };
}

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const headerSafe = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

export function buildMessage(cfg, { to, subject, text }) {
  const body = b64(String(text).replace(/\r?\n/g, '\r\n')).replace(/.{76}/g, '$&\r\n');
  const id = `<${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 10)}@vesper.local>`;
  return [
    `From: Vesper <${cfg.from}>`,
    `To: <${to}>`,
    `Subject: ${headerSafe(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${id}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}

export async function sendSmtp(cfg, msg) {
  let sock = await openSocket(cfg);
  let conn = reader(sock, cfg.timeout);
  const write = (line) => new Promise((resolve, reject) => sock.write(`${line}\r\n`, (e) => (e ? reject(e) : resolve())));
  const expect = async (code, what) => {
    const r = await conn.next();
    if (r.code !== code) throw new Error(`SMTP ${what}: expected ${code}, got ${r.code} — ${r.text.split('\n').pop()}`);
    return r;
  };

  await expect(220, 'greeting');
  await write(`EHLO ${cfg.ehloName}`);
  let caps = await expect(250, 'EHLO');
  if (cfg.starttls && !cfg.secure && /STARTTLS/i.test(caps.text)) {
    await write('STARTTLS');
    await expect(220, 'STARTTLS');
    conn.detach();
    sock = await upgradeSocket(sock, cfg);
    conn = reader(sock, cfg.timeout);
    await write(`EHLO ${cfg.ehloName}`);
    caps = await expect(250, 'EHLO after STARTTLS');
  }
  if (cfg.user) {
    await write('AUTH LOGIN');
    await expect(334, 'AUTH LOGIN');
    await write(b64(cfg.user));
    await expect(334, 'AUTH username');
    await write(b64(cfg.pass));
    await expect(235, 'AUTH password');
  }
  await write(`MAIL FROM:<${cfg.from}>`);
  await expect(250, 'MAIL FROM');
  await write(`RCPT TO:<${msg.to}>`);
  await expect(250, 'RCPT TO');
  await write('DATA');
  await expect(354, 'DATA');
  const payload = buildMessage(cfg, msg).replace(/^\./gm, '..');
  await write(`${payload}\r\n.`);
  await expect(250, 'message accepted');
  try { await write('QUIT'); } catch { /* server may close first */ }
  try { conn.detach(); sock.end(); } catch { /* ignore */ }
  return true;
}

// Returns { status: 'sent' | 'queued' | 'failed', error }
export async function deliverMail(msg) {
  const cfg = smtpConfig();
  if (!cfg) return { status: 'queued', error: 'SMTP is not configured — the letter stays in the Outbox' };
  try {
    await sendSmtp(cfg, msg);
    return { status: 'sent', error: null };
  } catch (err) {
    return { status: 'failed', error: String(err?.message || err).slice(0, 300) };
  }
}
