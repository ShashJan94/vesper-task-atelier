// DOM UI helpers: toasts, modal, page header, field errors.
import { esc } from './format.js';
import { icons } from './icons.js';

export function toast(message, kind = 'ok') {
  let host = document.getElementById('toasts');
  if (!host) { host = document.createElement('div'); host.id = 'toasts'; host.className = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite'); document.body.appendChild(host); }
  const el = document.createElement('div');
  el.className = `toast toast--${kind}`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => el.remove(), kind === 'error' ? 6500 : 3800);
}

export function openModal({ title, body, submitLabel = 'Save', onSubmit, danger = false }) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h3 class="modal-title">${esc(title)}</h3><button type="button" class="btn btn--ghost btn--icon" data-modal-close aria-label="Close">${icons.x}</button></div>
      <form novalidate>${body}
        <div class="modal-foot"><button type="button" class="btn btn--ghost" data-modal-close>Cancel</button>
        <button type="submit" class="btn ${danger ? 'btn--danger' : 'btn--primary'}">${esc(submitLabel)}</button></div>
      </form></div>`;
  document.body.appendChild(overlay);
  const form = overlay.querySelector('form');
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  overlay.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));
  const first = overlay.querySelector('input, select, textarea');
  if (first) first.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type=submit]');
    clearErrors(form);
    btn.disabled = true;
    try {
      const done = await onSubmit(new FormData(form), form);
      if (done !== false) close();
    } catch (err) {
      showErrors(form, err);
    } finally { btn.disabled = false; }
  });
  return { close, overlay };
}

export function clearErrors(scope) {
  scope.querySelectorAll('.field-error').forEach((e) => { e.textContent = ''; });
  scope.querySelectorAll('[aria-invalid]').forEach((e) => e.removeAttribute('aria-invalid'));
}

export function showErrors(scope, err) {
  const fields = err?.fields || {};
  let matched = false;
  for (const [name, message] of Object.entries(fields)) {
    const slot = scope.querySelector(`[data-error-for="${name}"]`);
    const input = scope.querySelector(`[name="${name}"]`);
    if (slot) { slot.textContent = message; matched = true; }
    if (input) input.setAttribute('aria-invalid', 'true');
  }
  toast(err?.message || 'Something went wrong', 'error');
  if (matched) return;
}

export function pageHead({ kicker, title, accent, sub, actions = '' }) {
  return `<div class="page-head">
    <div>
      ${kicker ? `<div class="kicker">${esc(kicker)}</div>` : ''}
      <h1 class="page-title display">${esc(title)}${accent ? ` <span class="accent">${esc(accent)}</span>` : ''}</h1>
      ${sub ? `<p class="page-sub">${esc(sub)}</p>` : ''}
    </div>
    ${actions ? `<div class="page-actions">${actions}</div>` : ''}
  </div>`;
}

export const field = ({ name, label, type = 'text', value = '', placeholder = '', required = false, attrs = '', hint = '' }) => `
  <div class="field">
    <label class="label" for="f-${esc(name)}">${esc(label)}</label>
    <input class="input" id="f-${esc(name)}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${required ? 'required' : ''} ${attrs}>
    ${hint ? `<div class="field-error" data-hint>${esc(hint)}</div>` : ''}
    <div class="field-error" data-error-for="${esc(name)}"></div>
  </div>`;

export const selectField = ({ name, label, options, value = '', attrs = '' }) => `
  <div class="field">
    <label class="label" for="f-${esc(name)}">${esc(label)}</label>
    <select class="select" id="f-${esc(name)}" name="${esc(name)}" ${attrs}>
      ${options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
    </select>
    <div class="field-error" data-error-for="${esc(name)}"></div>
  </div>`;

export const skeleton = () => '<div class="skeleton skeleton--panel" aria-hidden="true"></div>';
