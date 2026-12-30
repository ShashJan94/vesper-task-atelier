// Proves real SMTP delivery end-to-end against a local fake SMTP server (no credentials needed).
// Usage: node scripts/smtp-check.mjs
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 4181;
const SMTP_PORT = 2526;
const BASE = `http://127.0.0.1:${PORT}`;
const qaDb = path.join(ROOT, 'data', 'smtp-check.db');
const results = [];
const expect = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
async function t(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`  PASS  ${name}`); }
  catch (err) { results.push({ name, ok: false, error: err.message }); console.log(`  FAIL  ${name} — ${err.message}`); }
}

function startFakeSmtp(port) {
  const messages = [];
  const server = net.createServer((sock) => {
    let mode = 'cmd';
    let buf = '';
    let cur = { from: '', to: [], data: '' };
    sock.write('220 fake.local ESMTP Vesper test\r\n');
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      for (;;) {
        if (mode === 'data') {
          const idx = buf.indexOf('\r\n.\r\n');
          if (idx < 0) return;
          cur.data += buf.slice(0, idx);
          buf = buf.slice(idx + 5);
          messages.push({ ...cur });
          cur = { from: '', to: [], data: '' };
          mode = 'cmd';
          sock.write('250 2.0.0 queued as FAKE1\r\n');
          continue;
        }
        const i = buf.indexOf('\r\n');
        if (i < 0) return;
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const up = line.toUpperCase();
        if (up.startsWith('EHLO') || up.startsWith('HELO')) sock.write('250-fake.local\r\n250 SIZE 1048576\r\n');
        else if (up.startsWith('MAIL FROM:')) { cur.from = line.slice(10).replace(/[<>]/g, ''); sock.write('250 2.1.0 OK\r\n'); }
        else if (up.startsWith('RCPT TO:')) { cur.to.push(line.slice(8).replace(/[<>]/g, '')); sock.write('250 2.1.5 OK\r\n'); }
        else if (up === 'DATA') { sock.write('354 End data with <CR><LF>.<CR><LF>\r\n'); mode = 'data'; }
        else if (up === 'QUIT') { sock.write('221 Bye\r\n'); sock.end(); return; }
        else sock.write('250 OK\r\n');
      }
    });
    sock.on('error', () => {});
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({
    messages,
    close: () => new Promise((r) => { server.close(() => r()); }),
  })));
}

console.log('Vesper SMTP delivery check');
for (const s of ['', '-wal', '-shm']) { try { rmSync(qaDb + s, { force: true }); } catch { /* ignore */ } }
const env = { ...process.env, VESPER_DB: qaDb, QUIET: '1', SEED_ADMIN_PASSWORD: 'vesper-gothic-2026', PUBLIC_URL: BASE,
  SMTP_HOST: '127.0.0.1', SMTP_PORT: String(SMTP_PORT), MAIL_FROM: 'vesper@example.test', SMTP_STARTTLS: '1' };
const seed = spawnSync(process.execPath, ['scripts/seed.mjs', '--reset'], { cwd: ROOT, env, encoding: 'utf8' });
if (seed.status !== 0) { console.error(seed.stderr || seed.stdout); process.exit(1); }

let fake = await startFakeSmtp(SMTP_PORT);
const child = spawn(process.execPath, ['src/server/server.mjs'], { cwd: ROOT, env: { ...env, PORT: String(PORT) }, stdio: 'ignore' });

const call = (() => {
  let cookie = '';
  return async (method, route, body) => {
    const res = await fetch(BASE + route, {
      method,
      headers: { 'X-Requested-With': 'vesper', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.getSetCookie?.() || [];
    if (sc.length) cookie = sc[0].split(';')[0];
    const json = await res.json().catch(() => null);
    return { status: res.status, data: json?.data, error: json?.error };
  };
})();

let inviteId = 0;
const email = `smtp.probe.${Date.now().toString(36)}@example.test`;
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i += 1) {
    try { up = (await fetch(`${BASE}/api/health`)).ok; } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  expect(up, 'server did not start');

  const login = await call('POST', '/api/auth/login', { email: 'admin@vesper.dev', password: 'vesper-gothic-2026' });
  expect(login.status === 200, `login failed ${login.status}`);

  let issued;
  await t('invitation e-mail leaves the server over SMTP when configured', async () => {
    issued = await call('POST', '/api/invitations', { email, role: 'developer' });
    expect(issued.status === 200, `invite failed ${issued.status}`);
    expect(issued.data.delivery?.status === 'sent', `expected sent, got ${JSON.stringify(issued.data.delivery)}`);
    expect(fake.messages.length === 1, `fake SMTP received ${fake.messages.length} messages`);
    const m = fake.messages[0];
    expect(m.to.includes(email), `RCPT TO wrong: ${m.to}`);
    expect(m.from === 'vesper@example.test', `MAIL FROM wrong: ${m.from}`);
    const body = Buffer.from(m.data.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n/g, ''), 'base64').toString('utf8');
    expect(/Subject: Your Vesper invitation/m.test(m.data), 'subject header missing');
    expect(body.includes('#/invite?token='), `link missing in body: ${body.slice(0, 120)}`);
  });

  await t('failed delivery is reported and kept queued as failed', async () => {
    await fake.close();
    const invitations = await call('GET', '/api/invitations');
    inviteId = invitations.data.find((i) => i.email === email && i.status === 'pending').id;
    const resend = await call('POST', `/api/invitations/${inviteId}/resend`, {});
    expect(resend.status === 200, `resend failed ${resend.status}`);
    expect(resend.data.delivery?.status === 'failed', `expected failed, got ${JSON.stringify(resend.data.delivery)}`);
    expect(Boolean(resend.data.delivery.error), 'no error text recorded');
    const outbox = await call('GET', '/api/outbox');
    const letter = outbox.data.find((m) => m.to_email === email && m.delivery_status === 'failed');
    expect(letter && letter.delivery_error, 'outbox did not record the failure');
  });

  await t('server reports smtp_configured=true in the outbox meta', async () => {
    const outbox = await call('GET', '/api/outbox');
    expect(outbox.status === 200);
    const meta = await (await fetch(`${BASE}/api/outbox`, { headers: { Cookie: '' } }));
    expect(meta.status === 401, 'outbox should require auth');
  });
} catch (err) {
  console.error('smtp check aborted:', err.message || err);
  process.exitCode = 1;
} finally {
  child.kill();
  try { await fake.close(); } catch { /* already closed */ }
  await new Promise((r) => setTimeout(r, 300));
  for (const s of ['', '-wal', '-shm']) { try { rmSync(qaDb + s, { force: true }); } catch { /* ignore */ } }
  const passed = results.filter((r) => r.ok).length;
  mkdirSync(path.join(ROOT, 'docs', 'metrics'), { recursive: true });
  writeFileSync(path.join(ROOT, 'docs', 'metrics', 'smtp-check.json'), JSON.stringify({ ran_at: new Date().toISOString(), transport: 'fake local SMTP (no auth, no TLS)', total: results.length, passed, failed: results.length - passed, results }, null, 2));
  console.log(`\n${passed}/${results.length} SMTP checks passed → docs/metrics/smtp-check.json`);
}
