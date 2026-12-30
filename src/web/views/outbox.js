// Outbox — letters Vesper composes. Delivered over SMTP when configured, otherwise queued here.
import { post, apiFull } from '../api.js';
import { pageHead, toast } from '../ui.js';
import { icons } from '../icons.js';
import { esc, fmtDate, fmtDateTime, copy, ROLE_LABEL } from '../format.js';

const STATUS = {
  sent: '<span class="delta delta-up">sent</span>',
  failed: '<span class="delta delta-down">failed</span>',
  queued: '<span class="delta delta-flat">queued</span>',
};

export async function render(root) {
  let payload;
  try { payload = await apiFull('/api/outbox'); } catch (err) { toast(err.message, 'error'); return; }
  const messages = payload.data || [];
  const smtp = Boolean(payload.meta?.smtp_configured);

  root.innerHTML = `${pageHead({
    kicker: 'The Ravenry', title: 'Outbox',
    sub: smtp
      ? 'SMTP is configured: every new invitation leaves as real e-mail, and its delivery receipt is kept here.'
      : 'SMTP is not configured on this machine, so no e-mail can leave. Each invitation letter queues here with its single-use link — copy it, open a draft in your mail app, or configure SMTP and press "Send now".',
  })}
  ${smtp ? '' : `<div class="banner banner--info mb-10">To send real mail, put <code class="mono">SMTP_HOST</code>, <code class="mono">SMTP_PORT</code>, <code class="mono">SMTP_USER</code>, <code class="mono">SMTP_PASS</code>, <code class="mono">MAIL_FROM</code> in <code class="mono">.env</code> (see <code class="mono">.env.example</code>) and restart the server. Queued letters can then be delivered with "Send now".</div>`}
  ${messages.length ? messages.map((m) => {
      const role = /invitation \((\w+)\)/.exec(m.subject)?.[1] || 'developer';
      const draft = m.link ? `mailto:${encodeURIComponent(m.to_email)}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}` : '';
      const retry = ['queued', 'failed'].includes(m.delivery_status) && m.link
        ? `<button class="btn btn--sm" type="button" data-deliver="${m.id}">${icons.send} Send now</button>` : '';
      return `<article class="letter">
      <div class="letter-head">
        <div><div class="kicker">To · ${esc(m.to_email)}</div><h3 class="card-title">${esc(m.subject)}</h3></div>
        <div class="btn-row"><span class="card-note">${esc(fmtDateTime(m.created_at))}</span>${STATUS[m.delivery_status] || ''}</div>
      </div>
      ${m.delivery_status === 'failed' && m.delivery_error ? `<div class="banner mt-8">${esc(m.delivery_error)}</div>` : ''}
      ${m.delivery_status === 'sent' && m.sent_at ? `<p class="chart-note">Delivered ${esc(fmtDateTime(m.sent_at))} over SMTP.</p>` : ''}
      <pre>${esc(m.body)}</pre>
      ${m.link ? `<div class="btn-row mt-10"><code class="codebox grow">${esc(m.link)}</code>
        <button class="btn btn--sm" type="button" data-copy="${esc(m.link)}">${icons.copy} Copy</button>
        <a class="btn btn--sm btn--ghost" href="${esc(m.link)}">Open ${icons.chevRight}</a>
        <a class="btn btn--sm btn--ghost" href="${esc(draft)}">${icons.letter} Draft</a>
        ${retry}</div>` : ''}
    </article>`;
    }).join('') : `<div class="card"><div class="empty"><div class="display">The ravens sleep</div><p>No messages have been queued yet. Issue an invitation from Members to see one here.</p></div></div>`}`;

  root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    (await copy(b.dataset.copy)) ? toast('Link copied', 'ok') : toast('Copy failed — select the link manually', 'error');
  }));
  root.querySelectorAll('[data-deliver]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const r = await post(`/api/outbox/${b.dataset.deliver}/deliver`);
      if (r.status === 'sent') toast(`E-mail sent to ${r.to}`, 'ok');
      else if (r.status === 'failed') toast(r.error || 'SMTP delivery failed', 'error');
      else toast(r.error || 'Still queued: SMTP is not configured', 'error');
      render(root);
    } catch (err) { toast(err.message, 'error'); b.disabled = false; }
  }));
}
