// Vesper SPA shell: hash router, navigation, session bootstrap.
import { api } from './api.js';
import { state, setSession, loadReference, can, refreshFocus } from './store.js';
import { icons, rose } from './icons.js';
import { esc, roleChip, initials, ROLE_LABEL } from './format.js';

import * as login from './views/login.js';
import * as invite from './views/invite.js';
import * as dashboard from './views/dashboard.js';
import * as board from './views/board.js';
import * as tasks from './views/tasks.js';
import * as task from './views/task.js';
import * as vigil from './views/vigil.js';
import * as members from './views/members.js';
import * as outbox from './views/outbox.js';
import * as audit from './views/audit.js';

const ROUTES = [
  { re: /^#\/dashboard$/, href: '#/dashboard', view: dashboard, cap: 'metrics.read', nav: 'Dashboard', icon: 'dashboard', group: 'Observe', crumb: 'Dashboard' },
  { re: /^#\/board$/, href: '#/board', view: board, cap: 'metrics.read', nav: 'Board', icon: 'board', group: 'Work', crumb: 'Board' },
  { re: /^#\/tasks$/, href: '#/tasks', view: tasks, cap: 'metrics.read', nav: 'Tasks', icon: 'tasks', group: 'Work', crumb: 'Task ledger' },
  { re: /^#\/tasks\/(\d+)$/, href: '#/tasks', view: task, cap: 'metrics.read', nav: null, crumb: 'Task' },
  { re: /^#\/vigil$/, href: '#/vigil', view: vigil, cap: 'focus.run', nav: 'Vigil', icon: 'candle', group: 'Work', crumb: 'Vigil' },
  { re: /^#\/members$/, href: '#/members', view: members, cap: 'members.manage', nav: 'Members', icon: 'keys', group: 'Governance', crumb: 'Members' },
  { re: /^#\/outbox$/, href: '#/outbox', view: outbox, cap: 'outbox.read', nav: 'Outbox', icon: 'letter', group: 'Governance', crumb: 'Outbox' },
  { re: /^#\/audit$/, href: '#/audit', view: audit, cap: 'audit.read', nav: 'Audit', icon: 'eye', group: 'Governance', crumb: 'Audit' },
];

const app = document.getElementById('app');
let shellBuilt = false;

function buildNav() {
  const groups = [];
  for (const r of ROUTES) {
    if (!r.nav || !can(r.cap)) continue;
    let g = groups.find((x) => x.name === r.group);
    if (!g) { g = { name: r.group, items: [] }; groups.push(g); }
    g.items.push(r);
  }
  return groups.map((g) => `<div class="nav-label">${esc(g.name)}</div>${g.items.map((r) => `
    <a class="nav-item" href="${esc(r.href)}" data-nav="${esc(r.nav)}">${icons[r.icon]}<span>${esc(r.nav)}</span></a>`).join('')}`).join('');
}

function renderShell() {
  const u = state.user;
  app.innerHTML = `<div class="app">
    <aside class="sidebar" aria-label="Primary">
      <div class="brand">${rose()}<div class="brand-text"><span class="display">Vesper</span><span class="brand-sub">task atelier</span></div></div>
      <nav class="nav" aria-label="Sections">${buildNav()}</nav>
      <div class="side-foot">
        <div class="side-step side-user">
          <span class="avatar" aria-hidden="true">${esc(initials(u.name || u.email))}</span>
          <div><div class="name">${esc(u.name || u.email)}</div><div class="role">${esc(ROLE_LABEL[u.role] || u.role)}</div></div>
        </div>
        <div class="row"><button class="btn btn--ghost btn--sm" id="logout-btn" type="button">${icons.logout}<span>Sign out</span></button></div>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="crumbs"><span class="kicker">Vesper</span><span aria-hidden="true">/</span><b id="crumb">Dashboard</b></div>
        <div class="top-spacer"></div>
        <div id="top-status"></div>
      </header>
      <main id="view" class="page" tabindex="-1"></main>
    </div>
  </div>`;
  shellBuilt = true;
  document.getElementById('logout-btn').addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* already out */ }
    setSession({ user: null, capabilities: [] });
    location.hash = '#/login';
    location.reload();
  });
  updateTopStatus();
}

async function updateTopStatus() {
  const slot = document.getElementById('top-status');
  if (!slot || !state.user) return;
  if (!can('focus.run')) { slot.innerHTML = ''; return; }
  await refreshFocus();
  const f = state.activeFocus;
  if (f) {
    const mins = Math.max(0, Math.floor((Date.now() - Date.parse(f.started_at)) / 60000));
    slot.innerHTML = `<a class="vigil-pill" href="#/vigil" title="Open the Vigil"><span class="dot"></span>Vigil · ${esc(f.project_key)}-${f.task_number} · ${mins}m</a>`;
  } else {
    slot.innerHTML = '';
  }
}

function renderAuth() {
  shellBuilt = false;
  app.innerHTML = '';
  login.render(app);
}

function renderNotPermitted(crumb) {
  const view = document.getElementById('view');
  if (!view) return;
  view.innerHTML = `<div class="card card--arch"><div class="empty"><div class="display">Sealed door</div>
    <p>Your role (${esc(state.user.role)}) is not permitted to open ${esc(crumb)}. Ask an administrator to change your role.</p>
    <p><a class="btn btn--ghost" href="#/dashboard">Return to the Dashboard</a></p></div></div>`;
}

function handle401() {
  setSession({ user: null, capabilities: [] });
  location.hash = '#/login';
  renderAuth();
}

async function route() {
  if (window.__vesperTicker) { clearInterval(window.__vesperTicker); window.__vesperTicker = null; }
  const hash = location.hash || '#/dashboard';
  if (hash.startsWith('#/invite')) { shellBuilt = false; app.innerHTML = ''; return invite.render(app, hash); }
  if (!state.user) { if (hash !== '#/login') history.replaceState(null, '', '#/login'); return renderAuth(); }
  if (hash === '#/login' || hash === '#/' || hash === '') { location.hash = '#/dashboard'; return; }
  if (!shellBuilt) renderShell();

  const found = ROUTES.find((r) => r.re.test(hash));
  const view = document.getElementById('view');
  const crumb = document.getElementById('crumb');
  if (!found) {
    crumb.textContent = 'Not found';
    view.innerHTML = `<div class="card card--arch"><div class="empty"><div class="display">Lost in the cloister</div><p>That page does not exist.</p></div></div>`;
    return;
  }
  document.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.nav === found.nav));
  if (!can(found.cap)) { crumb.textContent = 'Restricted'; return renderNotPermitted(found.crumb); }
  crumb.textContent = found.crumb;
  const m = found.re.exec(hash);
  view.innerHTML = `<div class="skeleton skeleton--panel"></div>`;
  try {
    await found.view.render(view, m ? m.slice(1) : [], found);
    view.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch (err) {
    if (err?.status === 401) return handle401();
    view.innerHTML = `<div class="card card-danger"><div class="empty"><div class="display">Something cracked</div><p>${esc(err?.message || 'Unexpected error')}</p></div></div>`;
  }
}

async function boot() {
  try {
    const me = await api('/api/auth/me');
    setSession(me);
    if (me.user) await loadReference();
  } catch {
    setSession({ user: null, capabilities: [] });
  }
  window.addEventListener('hashchange', route);
  await route();
  setInterval(() => { if (state.user && !document.hidden) updateTopStatus(); }, 30000);
}

boot();
