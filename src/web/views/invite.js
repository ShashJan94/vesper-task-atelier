// Invitation acceptance: proves mailbox possession, verifies the email, sets the password.
import { get, post } from '../api.js';
import { icons, rose } from '../icons.js';
import { showErrors, clearErrors, toast } from '../ui.js';
import { esc, ROLE_LABEL } from '../format.js';

function shell(inner) {
  return `<div class="auth">
    <section class="auth-hero">
      ${rose('auth-rose')}
      <div class="auth-brand">${rose('brand-mark')}<span class="kicker">DLBCSPSE01 · Software Engineering</span></div>
      <div class="display auth-word">Vesper</div>
      <p class="auth-tag">Every seat is summoned by name. This link is the summons.</p>
      <div class="auth-verse">One link · one seat · seventy-two hours</div>
    </section>
    <section class="auth-panel"><div class="auth-card">${inner}</div></section>
  </div>`;
}

export async function render(root, hash) {
  const token = new URLSearchParams((hash.split('?')[1] || '')).get('token') || '';
  root.innerHTML = shell(`<h2>Inspecting the seal…</h2><p class="lede">Checking the invitation.</p>`);
  let invite;
  try {
    invite = await get(`/api/invitations/lookup?token=${encodeURIComponent(token)}`);
  } catch (err) {
    root.innerHTML = shell(`<h2>Seal broken</h2><p class="lede">${esc(err.message || 'This invitation cannot be used.')}</p>
      <p class="auth-meta">Ask the administrator to resend the invitation from the Members page, or <a href="#/login">return to sign in</a>.</p>`);
    return;
  }

  root.innerHTML = shell(`
    <h2>Take your seat</h2>
    <p class="lede"><b class="gold">${esc(invite.email)}</b> — summoned as <b class="gold">${esc(ROLE_LABEL[invite.role] || invite.role)}</b>.</p>
    <form id="invite-form" novalidate>
      <div class="field">
        <label class="label" for="inv-name">Your name</label>
        <input class="input" id="inv-name" name="name" autocomplete="name" placeholder="e.g. Ilse Darkwood" required>
        <div class="field-error" data-error-for="name"></div>
      </div>
      <div class="field">
        <label class="label" for="inv-password">Choose a password</label>
        <input class="input" id="inv-password" name="password" type="password" autocomplete="new-password" placeholder="At least 10 characters incl. a number" required>
        <div class="field-error" data-error-for="password"></div>
      </div>
      <div class="field">
        <label class="label" for="inv-confirm">Repeat the password</label>
        <input class="input" id="inv-confirm" name="confirm" type="password" autocomplete="new-password" required>
        <div class="field-error" data-error-for="confirm"></div>
      </div>
      <button class="btn btn--primary" type="submit" id="invite-submit">Seal the pact ${icons.chevRight}</button>
    </form>
    <p class="auth-meta">Accepting this link marks <b>${esc(invite.masked)}</b> as verified — possession of the link is the proof. The link expires ${esc(new Date(invite.expires_at).toLocaleString())} and can be used once.</p>`);

  const form = root.querySelector('#invite-form');
  root.querySelector('#inv-name').focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const name = form.name.value.trim();
    const password = form.password.value;
    const confirm = form.confirm.value;
    if (password !== confirm) {
      root.querySelector('[data-error-for="confirm"]').textContent = 'The two passwords do not match';
      toast('Passwords do not match', 'error');
      return;
    }
    const btn = root.querySelector('#invite-submit');
    btn.disabled = true;
    try {
      await post('/api/auth/accept-invite', { token, name, password });
      toast('Welcome to Vesper', 'ok');
      location.hash = '#/dashboard';
      location.reload();
    } catch (err) {
      showErrors(form, err);
      btn.disabled = false;
      btn.innerHTML = `Seal the pact ${icons.chevRight}`;
    }
  });
}
