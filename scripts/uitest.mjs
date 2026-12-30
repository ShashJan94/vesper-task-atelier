// UI click-through test: drives real clicks and typing in headless Chrome/Edge against a running Vesper server.
// Usage: node scripts/uitest.mjs [baseUrl]   (use a throwaway database — this script creates a member and a task)
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch } from './cdp.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BASE = (process.argv[2] || 'http://127.0.0.1:4180').replace(/\/$/, '');
const PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'vesper-gothic-2026';
const results = [];
const stamp = Date.now().toString(36);
const inviteEmail = `ui.invitee.${stamp}@vesper.dev`;
const taskTitle = `UI flow task ${stamp}`;

const b = await launch({ port: 9337, width: 1440, height: 900 });
const ev = (expr) => b.evaluate(expr);
const j = JSON.stringify;

async function click(sel) {
  const out = await ev(`(() => { const el = document.querySelector(${j(sel)}); if (!el) return 'missing'; el.click(); return 'ok'; })()`);
  if (out !== 'ok') throw new Error(`click target missing: ${sel}`);
}
async function fill(sel, value) {
  const out = await ev(`(() => {
    const el = document.querySelector(${j(sel)}); if (!el) return 'missing';
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${j(value)});
    el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
    return 'ok';
  })()`);
  if (out !== 'ok') throw new Error(`fill target missing: ${sel}`);
}
const waitFor = (expr, label) => b.waitFor(expr, { timeout: 15000, label });
async function api(route, opts) { return ev(`fetch(${j(route)}, {headers:{'X-Requested-With':'vesper'}}).then(r => r.json()).then(x => x.data)`); }
async function t(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`  PASS  ${name}`); }
  catch (err) { results.push({ name, ok: false, error: err.message }); console.log(`  FAIL  ${name} — ${err.message}`); }
}
const expect = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };

console.log(`Vesper UI click-through → ${BASE}`);

async function login(email, password) {
  await b.goto(`${BASE}/`, { ready: `!!document.querySelector('.auth-card')` });
  await fill('#login-email', email);
  await fill('#login-password', password);
  await click('#login-submit');
  await waitFor(`!!document.querySelector('.kpis')`, 'dashboard after form login');
}

async function logout() {
  await click('#logout-btn');
  await waitFor(`!!document.querySelector('.auth-card')`, 'login screen after logout');
}

let taskId = 0;
let inviteLink = '';
let newMemberId = 0;

try {
  await t('sign-in form logs the admin in and renders the dashboard', async () => {
    await login('admin@vesper.dev', PASSWORD);
    expect(await ev(`document.querySelectorAll('.kpi').length`) === 6, 'expected 6 KPI tiles');
    expect(await ev(`document.querySelectorAll('.chart').length`) >= 6, 'expected charts');
  });

  await t('nav shows admin-only sections for the admin', async () => {
    const nav = await ev(`[...document.querySelectorAll('.nav-item')].map(a => a.dataset.nav).join(',')`);
    ['Dashboard', 'Board', 'Tasks', 'Vigil', 'Members', 'Outbox', 'Audit'].forEach((n) => expect(nav.includes(n), `missing nav ${n} in ${nav}`));
  });

  await t('Raise task dialog creates a task that appears on the board', async () => {
    await ev(`location.hash = '#/board'`);
    await waitFor(`!!document.querySelector('.board')`, 'board');
    await click('#new-task-btn');
    await waitFor(`!!document.querySelector('.modal')`, 'new-task modal');
    await fill('#nt-title', taskTitle);
    await fill('#nt-type', 'bug');
    await fill('#nt-priority', 'p1');
    await fill('#nt-estimate_hours', '3');
    await click('.modal button[type=submit]');
    await waitFor(`!document.querySelector('.modal') && [...document.querySelectorAll('.tcard-title')].some(el => el.textContent.includes(${j(taskTitle)}))`, 'new card on board');
    const href = await ev(`[...document.querySelectorAll('.tcard-link')].find(a => a.textContent.includes(${j(taskTitle)}))?.getAttribute('href')`);
    taskId = Number(String(href).split('/').pop());
    expect(taskId > 0, 'task id not resolved');
  });

  await t('board move button advances backlog → ready and journals it', async () => {
    const clicked = await ev(`(() => { const card = [...document.querySelectorAll('.tcard')].find(c => c.textContent.includes(${j(taskTitle)})); const btn = card && card.querySelector('[data-move]'); if (!btn) return 'missing'; btn.click(); return btn.dataset.move; })()`);
    expect(clicked !== 'missing', 'no move button');
    await waitFor(`!!document.querySelector('.toast')`, 'toast after move');
    for (let i = 0; i < 25; i += 1) {
      const tt = await api(`/api/tasks/${taskId}`);
      if (tt.status === 'ready') return;
      await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('task did not reach ready');
  });

  await t('task detail advance, Vigil start/interrupt/stop, and property edit all work', async () => {
    await ev(`location.hash = '#/tasks/${taskId}'`);
    await waitFor(`!!document.querySelector('#transition-row [data-to="in_progress"]')`, 'transition buttons');
    await click('#transition-row [data-to="in_progress"]');
    await waitFor(`!!document.querySelector('#btn-start')`, 'vigil start button after move to in progress');
    await click('#btn-start');
    await waitFor(`!!document.querySelector('.vigil-time')`, 'burning vigil clock');
    await click('#btn-interrupt');
    await waitFor(`document.querySelector('#vigil-box').textContent.includes('1 interruption')`, 'interruption counter visible');
    await click('#btn-stop');
    await waitFor(`!!document.querySelector('#btn-start')`, 'vigil stopped');
    const before = await api(`/api/tasks/${taskId}`);
    expect(before.status === 'in_progress', 'task not in progress');
    expect(before.focus_sessions.length === 1, 'missing focus session');
    expect(before.focus_sessions[0].interruptions === 1, 'interruption not persisted');
    expect(before.events.some((e) => e.type === 'focus.started') && before.events.some((e) => e.type === 'focus.ended'), 'focus events missing');
    // edit
    await click('#edit-task');
    await waitFor(`!!document.querySelector('#ed-title')`, 'edit modal');
    await fill('#ed-title', `${taskTitle} edited`);
    await click('.modal button[type=submit]');
    await waitFor(`!document.querySelector('.modal') && document.querySelector('.title-lg').textContent.includes('edited')`, 'title updated in header');
    expect((await api(`/api/tasks/${taskId}`)).title.endsWith('edited'), 'title not saved');
  });

  await t('Vigil page lights and ends a vigil on an in-progress task', async () => {
    await ev(`location.hash = '#/vigil'`);
    await waitFor(`!!document.querySelector('.vigil-grid')`, 'vigil page');
    if (await ev(`!!document.querySelector('[data-light]')`)) {
      await click('[data-light]');
      await waitFor(`!!document.querySelector('.vigil-stage.lit')`, 'lit stage');
      await click('#btn-stop');
      await waitFor(`!!document.querySelector('.vigil-stage:not(.lit)')`, 'stage idle again');
    }
  });

  await t('Members form issues an invitation, shows the link and a mail draft', async () => {
    await ev(`location.hash = '#/members'`);
    await waitFor(`!!document.querySelector('#invite-form')`, 'members page');
    await fill('#inv-email', inviteEmail);
    await fill('#inv-role', 'developer');
    await click('#invite-submit');
    await waitFor(`!!document.querySelector('#invite-result .banner')`, 'invite result banner');
    inviteLink = await ev(`document.querySelector('#last-link').textContent.trim()`);
    expect(inviteLink.includes('#/invite?token='), `bad link: ${inviteLink}`);
    const banner = await ev(`document.querySelector('#invite-result .banner').textContent`);
    expect(/not emailed yet|email sent|email failed/.test(banner), `missing delivery status in: ${banner}`);
    expect(await ev(`!!document.querySelector('#copy-link')`), 'copy button missing');
    const draft = await ev(`document.querySelector('#invite-result a[href^="mailto:"]')?.getAttribute('href') || ''`);
    expect(draft.startsWith('mailto:') && draft.includes(encodeURIComponent(inviteEmail)), 'mail draft link missing');
  });

  await t('Outbox lists the invitation letter with a Send now action', async () => {
    await ev(`location.hash = '#/outbox'`);
    await waitFor(`!!document.querySelector('.letter')`, 'outbox letters');
    const found = await ev(`[...document.querySelectorAll('.letter')].some(l => l.textContent.includes(${j(inviteEmail)}))`);
    expect(found, 'letter for invited address not in outbox');
    expect(await ev(`!!document.querySelector('[data-deliver]')`), 'send-now button missing on queued letter');
  });

  await t('invitee accepts the link, is verified and lands on the dashboard as developer', async () => {
    await ev(`location.href = ${j(inviteLink)}`);
    await waitFor(`!!document.querySelector('#invite-form')`, 'invite acceptance form');
    await fill('#inv-name', 'Ulric Invitee');
    await fill('#inv-password', 'ui-test-1234');
    await fill('#inv-confirm', 'ui-test-1234');
    await click('#invite-submit');
    await waitFor(`!!document.querySelector('.kpis')`, 'dashboard for new member');
    const me = await api('/api/auth/me');
    expect(me.user.email === inviteEmail, 'wrong session after accept');
    expect(me.user.role === 'developer' && me.user.email_verified === true, 'member not verified developer');
    newMemberId = me.user.id;
  });

  await t('developer navigation hides governance and #/members shows the sealed-door page', async () => {
    const nav = await ev(`[...document.querySelectorAll('.nav-item')].map(a => a.dataset.nav).join(',')`);
    expect(!nav.includes('Members') && !nav.includes('Outbox') && nav.includes('Vigil'), `unexpected dev nav: ${nav}`);
    await ev(`location.hash = '#/members'`);
    await waitFor(`document.querySelector('#view')?.textContent.includes('Sealed door')`, 'sealed door page');
  });

  await t('admin changes role, suspends and reactivates the new member from the table', async () => {
    await logout();
    await login('admin@vesper.dev', PASSWORD);
    await ev(`location.hash = '#/members'`);
    await waitFor(`!!document.querySelector('[data-role-user="${newMemberId}"]')`, 'member row with role select');
    await fill(`[data-role-user="${newMemberId}"]`, 'viewer');
    await waitFor(`!!document.querySelector('.toast')`, 'role toast');
    for (let i = 0; i < 20; i += 1) {
      const users = await api('/api/users');
      if (users.find((u) => u.id === newMemberId)?.role === 'viewer') break;
      await new Promise((r) => setTimeout(r, 200));
      if (i === 19) throw new Error('role not updated');
    }
    await waitFor(`!!document.querySelector('[data-suspend="${newMemberId}"]')`, 'suspend button');
    await click(`[data-suspend="${newMemberId}"]`);
    await waitFor(`!!document.querySelector('[data-reactivate="${newMemberId}"]')`, 'reactivate button');
    await click(`[data-reactivate="${newMemberId}"]`);
    await waitFor(`!!document.querySelector('[data-suspend="${newMemberId}"]')`, 'suspend button back');
    const users = await api('/api/users');
    const u = users.find((x) => x.id === newMemberId);
    expect(u.status === 'active' && u.role === 'viewer', `unexpected final state ${u.status}/${u.role}`);
  });

  await t('signed-in audit log records the actions performed through the UI', async () => {
    await ev(`location.hash = '#/audit'`);
    await waitFor(`!!document.querySelector('.table')`, 'audit table');
    const text = await ev(`document.querySelector('#view').textContent`);
    ['invite.created', 'invite.accepted', 'task.created', 'task.transition', 'user.updated'].forEach((a) => expect(text.includes(a), `audit missing ${a}`));
  });
} catch (err) {
  console.error('ui test run aborted:', err.message || err);
  process.exitCode = 1;
} finally {
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  mkdirSync(path.join(ROOT, 'docs', 'metrics'), { recursive: true });
  writeFileSync(path.join(ROOT, 'docs', 'metrics', 'uitest.json'), JSON.stringify({ base: BASE, ran_at: new Date().toISOString(), total: results.length, passed, failed, results, console_errors: b.consoleErrors, page_errors: b.pageErrors }, null, 2));
  console.log(`\n${passed}/${results.length} UI steps passed → docs/metrics/uitest.json`);
  if (b.consoleErrors.length) console.log('console errors:', b.consoleErrors.slice(0, 8));
  if (b.pageErrors.length) console.log('page errors:', b.pageErrors.slice(0, 5));
  await b.close();
}
