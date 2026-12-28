// Outbox — the messages Vesper would send (no SMTP in the prototype; see traceability.yaml).
import { get } from '../api.js';
import { pageHead, toast } from '../ui.js';
import { icons } from '../icons.js';
import { esc, fmtDateTime, copy } from '../format.js';

export async function render(root) {
  let messages;
  try { messages = await get('/api/outbox'); } catch (err) { toast(err.message, 'error'); return; }

  root.innerHTML = `${pageHead({
    kicker: 'The Ravenry', title: 'Outbox',
    sub: 'Every message Vesper would send, rendered here because no mail server is wired into the prototype. Invitation links are kept on these letters.',
  })}
  ${messages.length ? messages.map((m) => `<article class="letter">
      <div class="letter-head">
        <div><div class="kicker">To · ${esc(m.to_email)}</div><h3 class="card-title">${esc(m.subject)}</h3></div>
        <span class="card-note">${esc(fmtDateTime(m.created_at))}</span>
      </div>
      <pre>${esc(m.body)}</pre>
      ${m.link ? `<div class="btn-row mt-10"><code class="codebox grow">${esc(m.link)}</code>
        <button class="btn btn--sm" type="button" data-copy="${esc(m.link)}">${icons.copy} Copy</button>
        <a class="btn btn--sm btn--ghost" href="${esc(m.link)}">Open ${icons.chevRight}</a></div>` : ''}
    </article>`).join('') : `<div class="card"><div class="empty"><div class="display">The ravens sleep</div><p>No messages have been queued yet. Issue an invitation from Members to see one here.</p></div></div>`}`;

  root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    (await copy(b.dataset.copy)) ? toast('Link copied', 'ok') : toast('Copy failed — select the link manually', 'error');
  }));
}
