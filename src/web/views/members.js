// Members & Roles — admin-only chapter house: invite by email + role, manage seats.
import { get, post, patch, del } from '../api.js';
import { state } from '../store.js';
import { pageHead, toast, showErrors, clearErrors } from '../ui.js';
import { icons } from '../icons.js';
import { esc, roleChip, initials, ROLE_LABEL, fmtDate, relTime, copy } from '../format.js';

let lastInvite = null;

const ROLE_NOTES = [
  ['admin', 'Everything: members, invitations, outbox, audit, all task actions.'],
  ['maintainer', 'Creates projects and tasks, moves any task, may reopen completed work.'],
  ['developer', 'Raises tasks and may edit or move only tasks they reported or are assigned.'],
  ['viewer', 'Read-only: dashboards, board and ledger. No write capability.'],
];

const INV_STATUS_CLASS = { pending: 'st st-in_progress', accepted: 'st st-done', expired: 'st st-backlog', revoked: 'st st-blocked' };

export function mailDraft(link, email, role, expiresAt) {
  const subject = `Your Vesper invitation (${role})`;
  const body = `You have been named ${role} of Vesper.\n\nOpen this single-use link to set your password:\n${link}\n\nIt expires ${fmtDate(expiresAt)}.\n\nIf you were not expecting this, ignore this message.`;
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function deliveryChip(delivery) {
  if (!delivery) return '';
  if (delivery.status === 'sent') return '<span class="delta delta-up">email sent</span>';
  if (delivery.status === 'failed') return `<span class="delta delta-down">email failed</span> <span class="card-note">${esc(delivery.error || '')}</span>`;
  return `<span class="delta delta-flat">not emailed yet</span> <span class="card-note">${esc(delivery.error || 'SMTP is not configured — the letter waits in the Outbox')}</span>`;
}

export async function render(root) {
  let users = [];
  let invitations = [];
  try {
    [users, invitations] = await Promise.all([get('/api/users'), get('/api/invitations')]);
  } catch (err) { toast(err.message, 'error'); return; }

  root.innerHTML = `${pageHead({
    kicker: 'The Chapter', title: 'Members', accent: '& Roles',
    sub: 'Admission is by invitation only. The administrator names the email and the role; the member proves the address and seals the credentials.',
  })}
  <div class="admin-grid">
    <div class="stack">
      <section class="card card--glass">
        <div class="card-head"><div><div class="kicker">Summon</div><h3 class="card-title">Add a member</h3></div></div>
        <form id="invite-form" novalidate>
          <div class="field"><label class="label" for="inv-email">Email address</label>
            <input class="input" id="inv-email" name="email" type="email" placeholder="new.member@vesper.dev" autocomplete="off" required>
            <div class="field-error" data-error-for="email"></div></div>
          <div class="field mt-10"><label class="label" for="inv-role">Role</label>
            <select class="select" id="inv-role" name="role">${Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}" ${k === 'developer' ? 'selected' : ''}>${v}</option>`).join('')}</select>
            <div class="field-error" data-error-for="role"></div></div>
          <button class="btn btn--primary mt-14" type="submit" id="invite-submit">${icons.send} Issue invitation</button>
        </form>
        <div id="invite-result">${lastInvite ? `<div class="banner banner--ok mt-14">
          <b>Invitation issued to ${esc(lastInvite.email)}</b> as ${esc(ROLE_LABEL[lastInvite.role] || lastInvite.role)}. ${deliveryChip(lastInvite.delivery)}
          <code class="codebox mt-8" id="last-link">${esc(lastInvite.link)}</code>
          <span class="btn-row mt-8">
            <button class="btn btn--sm" type="button" id="copy-link">${icons.copy} Copy link</button>
            <a class="btn btn--sm btn--ghost" href="${esc(lastInvite.link)}">Open link ${icons.chevRight}</a>
            <a class="btn btn--sm btn--ghost" href="${esc(mailDraft(lastInvite.link, lastInvite.email, lastInvite.role, lastInvite.expires_at))}">${icons.letter} Draft in mail app</a>
          </span>
          <span class="card-note">Single-use link, expires ${esc(fmtDate(lastInvite.expires_at))}. It is also kept in the Outbox, where sending can be retried once SMTP is configured.</span></div>` : `<p class="chart-note mt-10">The invitation link is shown once here and kept in the Outbox; only a hash of the token is stored.</p>`}</div>
      </section>

      <section class="card">
        <div class="card-head"><div><div class="kicker">Rights</div><h3 class="card-title">What each role may do</h3></div></div>
        ${ROLE_NOTES.map(([r, note]) => `<div class="role-note">${roleChip(r)}<p>${esc(note)}</p></div>`).join('')}
      </section>
    </div>

    <div class="stack">
      <section class="card card--glass">
        <div class="card-head"><div><div class="kicker">Summonses</div><h3 class="card-title">Invitations</h3></div><span class="card-note">${invitations.length} on record</span></div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Email</th><th>Role</th><th>Status</th><th>Expires</th><th></th></tr></thead>
          <tbody>${invitations.length ? invitations.map((i) => `<tr>
            <td>${esc(i.email)}</td><td>${roleChip(i.role)}</td>
            <td><span class="${INV_STATUS_CLASS[i.status] || 'pill-soft'}">${esc(i.status)}</span></td>
            <td class="dim nowrap">${esc(fmtDate(i.expires_at))}</td>
            <td><div class="member-actions">
              ${i.status === 'pending' || i.status === 'expired' ? `<button class="btn btn--sm" type="button" data-resend="${i.id}">Resend</button>` : ''}
              ${i.status === 'pending' ? `<button class="btn btn--sm btn--danger" type="button" data-revoke="${i.id}">Revoke</button>` : ''}
            </div></td></tr>`).join('') : '<tr><td colspan="5" class="dim">No invitations yet.</td></tr>'}</tbody>
        </table></div>
      </section>

      <section class="card card--glass">
        <div class="card-head"><div><div class="kicker">The Chapter</div><h3 class="card-title">Seats</h3></div><span class="card-note">${users.filter((u) => u.status === 'active').length} verified · ${users.filter((u) => u.status === 'invited').length} pending</span></div>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>Member</th><th>Role</th><th>Status</th><th>Last seen</th><th></th></tr></thead>
          <tbody>${users.map((u) => {
            const self = u.id === state.user.id;
            return `<tr>
              <td><span class="who"><span class="avatar" aria-hidden="true">${esc(initials(u.name || u.email))}</span>
                <span class="who-text"><b>${esc(u.name || 'Unverified invitee')}${self ? ' <span class="dim">(you)</span>' : ''}</b><span class="dim">${esc(u.email)}${u.email_verified ? ' · verified' : ''}</span></span></span></td>
              <td>${u.status === 'invited' ? roleChip(u.role) : `<select class="select role-select" aria-label="Role for ${esc(u.email)}" data-role-user="${u.id}">${Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}" ${k === u.role ? 'selected' : ''}>${v}</option>`).join('')}</select>`}</td>
              <td><span class="${u.status === 'active' ? 'st st-done' : u.status === 'suspended' ? 'st st-blocked' : 'st st-backlog'}">${esc(u.status)}</span></td>
              <td class="dim nowrap">${u.last_login_at ? esc(relTime(u.last_login_at)) : '—'}</td>
              <td><div class="member-actions">
                ${u.status === 'active' && !self ? `<button class="btn btn--sm btn--danger" type="button" data-suspend="${u.id}">Suspend</button>` : ''}
                ${u.status === 'suspended' ? `<button class="btn btn--sm" type="button" data-reactivate="${u.id}">Reactivate</button>` : ''}
              </div></td></tr>`;
          }).join('')}</tbody>
        </table></div>
        <p class="chart-note">Changing a role takes effect immediately; suspending revokes every active session. Vesper refuses to demote or suspend its last active administrator.</p>
      </section>
    </div>
  </div>`;

  const copyBtn = root.querySelector('#copy-link');
  if (copyBtn) copyBtn.addEventListener('click', async () => { (await copy(lastInvite.link)) ? toast('Link copied', 'ok') : toast('Copy failed — select the link manually', 'error'); });

  const form = root.querySelector('#invite-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const btn = root.querySelector('#invite-submit');
    btn.disabled = true;
    try {
      const data = await post('/api/invitations', { email: form.email.value.trim(), role: form.role.value });
      lastInvite = data;
      toast(`Invitation issued to ${data.email}`, 'ok');
      render(root);
    } catch (err) { showErrors(form, err); btn.disabled = false; }
  });

  root.querySelectorAll('[data-resend]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { lastInvite = await post(`/api/invitations/${b.dataset.resend}/resend`); toast('Fresh link issued', 'ok'); render(root); }
    catch (err) { toast(err.message, 'error'); b.disabled = false; }
  }));
  root.querySelectorAll('[data-revoke]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { await del(`/api/invitations/${b.dataset.revoke}`); toast('Invitation revoked', 'ok'); render(root); }
    catch (err) { toast(err.message, 'error'); b.disabled = false; }
  }));
  root.querySelectorAll('[data-role-user]').forEach((sel) => sel.addEventListener('change', async () => {
    sel.disabled = true;
    try { await patch(`/api/users/${sel.dataset.roleUser}`, { role: sel.value }); toast('Role updated', 'ok'); render(root); }
    catch (err) { toast(err.message, 'error'); render(root); }
  }));
  root.querySelectorAll('[data-suspend]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { await patch(`/api/users/${b.dataset.suspend}`, { status: 'suspended' }); toast('Member suspended and sessions revoked', 'ok'); render(root); }
    catch (err) { toast(err.message, 'error'); b.disabled = false; }
  }));
  root.querySelectorAll('[data-reactivate]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try { await patch(`/api/users/${b.dataset.reactivate}`, { status: 'active' }); toast('Member reactivated', 'ok'); render(root); }
    catch (err) { toast(err.message, 'error'); b.disabled = false; }
  }));
}
