// Sign-in screen: gothic hero + arch-shaped credential card.
import { post } from '../api.js';
import { icons, rose } from '../icons.js';
import { showErrors, clearErrors, toast } from '../ui.js';

export function render(root) {
  root.innerHTML = `<div class="auth">
    <section class="auth-hero" aria-label="Vesper">
      ${rose('auth-rose')}
      <div class="auth-brand">${rose('brand-mark')}<span class="kicker">DLBCSPSE01 · Software Engineering</span></div>
      <div class="display auth-word">Vesper</div>
      <p class="auth-tag">A task atelier for developers who keep the flame — plan the work, guard the focus, read the flow.</p>
      <div class="auth-verse">Admission by verified invitation only</div>
    </section>
    <section class="auth-panel">
      <div class="auth-card">
        <h2>Enter the atelier</h2>
        <p class="lede">Present the credentials issued for your seat.</p>
        <form id="login-form" novalidate>
          <div class="field">
            <label class="label" for="login-email">Email</label>
            <input class="input" id="login-email" name="email" type="email" autocomplete="username" placeholder="name@vesper.dev" required>
            <div class="field-error" data-error-for="email"></div>
          </div>
          <div class="field">
            <label class="label" for="login-password">Password</label>
            <input class="input" id="login-password" name="password" type="password" autocomplete="current-password" placeholder="••••••••••" required>
            <div class="field-error" data-error-for="password"></div>
          </div>
          <button class="btn btn--primary" type="submit" id="login-submit">Sign in ${icons.chevRight}</button>
        </form>
        <div class="demo-creds">Seeded administrator — <code>admin@vesper.dev</code> · <code>vesper-gothic-2026</code></div>
        <p class="auth-meta">There is no self-registration. An administrator adds members by email and assigns a role; the single-use invitation link verifies the address and lets the member set a password.</p>
        <div class="auth-foot">Vesper ⟡ MMXXVI</div>
      </div>
    </section>
  </div>`;

  const form = root.querySelector('#login-form');
  const email = root.querySelector('#login-email');
  email.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearErrors(form);
    const btn = root.querySelector('#login-submit');
    btn.disabled = true;
    btn.textContent = 'Opening the door…';
    try {
      await post('/api/auth/login', { email: email.value.trim(), password: root.querySelector('#login-password').value });
      location.hash = '#/dashboard';
      location.reload();
    } catch (err) {
      showErrors(form, err);
      if (!err.fields || !Object.keys(err.fields).length) toast(err.message, 'error');
      btn.disabled = false;
      btn.innerHTML = `Sign in ${icons.chevRight}`;
    }
  });
}
