// Audit — append-only record of security-relevant actions.
import { get } from '../api.js';
import { pageHead, toast } from '../ui.js';
import { esc, fmtDateTime, relTime } from '../format.js';

const TONE = { 'auth.login': 'st st-done', 'auth.login_failed': 'st st-blocked', 'auth.logout': 'st st-backlog', 'invite.created': 'st st-ready', 'invite.accepted': 'st st-done', 'invite.revoked': 'st st-blocked', 'user.updated': 'st st-in_progress', 'task.created': 'st st-ready', 'task.transition': 'st st-in_progress', 'task.updated': 'st st-backlog', 'project.created': 'st st-ready' };

export async function render(root) {
  let rows;
  try { rows = await get('/api/audit?limit=200'); } catch (err) { toast(err.message, 'error'); return; }
  root.innerHTML = `${pageHead({
    kicker: 'The Watchlog', title: 'Audit',
    sub: 'Who did what, from where, when. Sign-ins, failures, invitations, role changes and every task mutation are recorded here.',
  })}
  <div class="card card--glass">
    ${rows.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>Detail</th><th>IP</th></tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td class="nowrap"><span title="${esc(fmtDateTime(r.created_at))}">${esc(relTime(r.created_at))}</span></td>
        <td><b>${esc(r.actor_name)}</b><span class="dim"> ${r.actor_email && r.actor_email !== '—' ? `· ${esc(r.actor_email)}` : ''}</span></td>
        <td><span class="${TONE[r.action] || 'pill-soft'}">${esc(r.action)}</span></td>
        <td class="dim mono">${esc(r.entity || '—')}${r.entity_id ? `#${r.entity_id}` : ''}</td>
        <td class="mono dim">${esc(JSON.stringify(r.meta))}</td>
        <td class="mono dim">${esc(r.ip || '—')}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty"><p>The log is empty.</p></div>`}
  </div>`;
}
