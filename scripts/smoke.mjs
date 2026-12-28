// End-to-end acceptance test against a running Vesper server. Zero dependencies.
// Usage: node scripts/smoke.mjs [baseUrl]
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const BASE = (process.argv[2] || process.env.VESPER_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const SEED_PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'vesper-gothic-2026';

function makeClient() {
  let cookie = '';
  return async function call(method, route, body, { csrf = true } = {}) {
    const res = await fetch(BASE + route, {
      method,
      headers: {
        ...(csrf ? { 'X-Requested-With': 'vesper' } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const sc = res.headers.getSetCookie?.() || [];
    if (sc.length) { const first = sc[0].split(';')[0]; cookie = first.endsWith('=') ? '' : first; }
    let json = null;
    try { json = await res.json(); } catch { /* non-JSON */ }
    return { status: res.status, body: json, data: json?.data, error: json?.error, headers: res.headers };
  };
}

const admin = makeClient();
const anon = makeClient();
const dev = makeClient();
const viewer = makeClient();
const results = [];
const expect = (cond, msg) => { if (!cond) throw new Error(msg || 'assertion failed'); };
const eq = (a, b, msg) => expect(a === b, `${msg || 'value'} — expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);

async function t(name, fn) {
  try { await fn(); results.push({ name, ok: true }); console.log(`  PASS  ${name}`); }
  catch (err) { results.push({ name, ok: false, error: err.message }); console.log(`  FAIL  ${name} — ${err.message}`); }
}

const stamp = Date.now().toString(36);
const projectId = 1;

console.log(`Vesper smoke test → ${BASE}`);

await t('health endpoint reports ok', async () => {
  const r = await anon('GET', '/api/health');
  eq(r.status, 200); eq(r.data.status, 'ok');
});

await t('anonymous session has no user', async () => {
  const r = await anon('GET', '/api/auth/me');
  eq(r.status, 200); eq(r.data.user, null);
});

await t('security headers are present', async () => {
  const res = await fetch(`${BASE}/`);
  const csp = res.headers.get('content-security-policy') || '';
  expect(csp.includes("default-src 'self'"), 'CSP missing');
  eq(res.headers.get('x-content-type-options'), 'nosniff');
  eq(res.headers.get('x-frame-options'), 'DENY');
});

await t('login rejects wrong password', async () => {
  const r = await anon('POST', '/api/auth/login', { email: 'admin@vesper.dev', password: 'not-the-password' });
  eq(r.status, 401);
});

await t('six bad attempts trigger 429', async () => {
  for (let i = 0; i < 6; i += 1) {
    const r = await anon('POST', '/api/auth/login', { email: `ghost.${stamp}@vesper.dev`, password: 'wrong-password' });
    eq(r.status, 401, `attempt ${i + 1}`);
  }
  const blocked = await anon('POST', '/api/auth/login', { email: `ghost.${stamp}@vesper.dev`, password: 'wrong-password' });
  eq(blocked.status, 429);
});

await t('login succeeds with seeded admin', async () => {
  const r = await admin('POST', '/api/auth/login', { email: 'admin@vesper.dev', password: SEED_PASSWORD });
  eq(r.status, 200); eq(r.data.user.role, 'admin'); expect(r.data.capabilities.includes('members.manage'));
});

await t('mutating call without CSRF header is refused', async () => {
  const r = await admin('POST', '/api/tasks', { project_id: projectId, title: 'CSRF probe' }, { csrf: false });
  eq(r.status, 403); eq(r.error.code, 'csrf');
});

await t('unknown API route is 404 and wrong verb is 405', async () => {
  eq((await admin('GET', '/api/nope')).status, 404);
  eq((await admin('PUT', '/api/tasks', {})).status, 405);
});

// ---------- invitation lifecycle (FR-02, FR-03) ----------
const inviteEmail = `smoke.${stamp}@vesper.dev`;
let inviteToken = '';

await t('admin issues invitation for new email', async () => {
  const r = await admin('POST', '/api/invitations', { email: inviteEmail, role: 'developer' });
  eq(r.status, 200); eq(r.data.role, 'developer'); expect(r.data.link.includes('token='), 'no link');
  inviteToken = r.data.link.split('token=')[1];
});

await t('lookup resolves invitation', async () => {
  const r = await anon('GET', `/api/invitations/lookup?token=${encodeURIComponent(inviteToken)}`);
  eq(r.status, 200); eq(r.data.email, inviteEmail); eq(r.data.role, 'developer');
});

await t('accept invite creates verified active member', async () => {
  const r = await dev('POST', '/api/auth/accept-invite', { token: inviteToken, name: 'Smoke Tester', password: 'smoke-test-1234' });
  eq(r.status, 200); eq(r.data.user.role, 'developer'); eq(r.data.user.email_verified, true); eq(r.data.user.status, 'active');
  const me = await dev('GET', '/api/auth/me');
  eq(me.data.user.email, inviteEmail);
  expect(me.data.capabilities.includes('tasks.create')); expect(!me.data.capabilities.includes('members.manage'));
});

await t('invitation token is single-use', async () => {
  const r = await anon('POST', '/api/auth/accept-invite', { token: inviteToken, name: 'Replay', password: 'smoke-test-1234' });
  eq(r.status, 422);
  eq((await anon('GET', `/api/invitations/lookup?token=${encodeURIComponent(inviteToken)}`)).status, 404);
});

await t('new member can sign in with the chosen password', async () => {
  const fresh = makeClient();
  const r = await fresh('POST', '/api/auth/login', { email: inviteEmail, password: 'smoke-test-1234' });
  eq(r.status, 200); eq(r.data.user.name, 'Smoke Tester');
  await fresh('POST', '/api/auth/logout', {});
});

// ---------- RBAC boundary (FR-04) ----------
await t('developer cannot list members or issue invitations', async () => {
  eq((await dev('GET', '/api/users')).status, 403);
  eq((await dev('POST', '/api/invitations', { email: 'x@vesper.dev', role: 'viewer' })).status, 403);
  eq((await dev('GET', '/api/outbox')).status, 403);
  eq((await dev('GET', '/api/audit')).status, 403);
});

await t('viewer can read but cannot create tasks', async () => {
  const r = await viewer('POST', '/api/auth/login', { email: 'elena@vesper.dev', password: SEED_PASSWORD });
  eq(r.status, 200); eq(r.data.user.role, 'viewer');
  eq((await viewer('GET', '/api/tasks')).status, 200);
  eq((await viewer('POST', '/api/tasks', { project_id: projectId, title: 'Viewer probe' })).status, 403);
  expect((await viewer('GET', '/api/metrics/overview?weeks=4')).status === 200);
});

// ---------- work items & workflow (FR-05, FR-06) ----------
let devTaskId = 0;
await t('member creates a task', async () => {
  const r = await dev('POST', '/api/tasks', { project_id: projectId, title: `Smoke task ${stamp}`, priority: 'p1', estimate_hours: 2 });
  eq(r.status, 200); eq(r.data.status, 'backlog');
  expect(r.data.project_key, 'project key missing');
  devTaskId = r.data.id;
});

await t('illegal transition is rejected with 409', async () => {
  const r = await dev('POST', `/api/tasks/${devTaskId}/transition`, { to: 'in_progress' });
  expect(r.status === 409, `expected 409, got ${r.status}`);
});

await t('valid path reaches done and stamps timestamps', async () => {
  eq((await dev('POST', `/api/tasks/${devTaskId}/transition`, { to: 'ready' })).status, 200);
  const started = await dev('POST', `/api/tasks/${devTaskId}/transition`, { to: 'in_progress' });
  eq(started.status, 200); expect(Boolean(started.data.started_at), 'started_at not set');
  eq((await dev('POST', `/api/tasks/${devTaskId}/transition`, { to: 'review' })).status, 200);
  const done = await dev('POST', `/api/tasks/${devTaskId}/transition`, { to: 'done' });
  eq(done.status, 200); expect(Boolean(done.data.completed_at), 'completed_at not set');
});

await t('developer cannot reopen a completed task', async () => {
  const r = await dev('POST', `/api/tasks/${devTaskId}/transition`, { to: 'in_progress' });
  eq(r.status, 409);
});

await t('maintainer reopens a completed task', async () => {
  const mara = makeClient();
  eq((await mara('POST', '/api/auth/login', { email: 'mara@vesper.dev', password: SEED_PASSWORD })).status, 200);
  const r = await mara('POST', `/api/tasks/${devTaskId}/transition`, { to: 'in_progress' });
  eq(r.status, 200); eq(r.data.completed_at, null); eq(r.data.status, 'in_progress');
});

await t('developer can only edit tasks they reported or are assigned', async () => {
  const created = await admin('POST', '/api/tasks', { project_id: projectId, title: `Admin-owned task ${stamp}`, priority: 'p2' });
  eq(created.status, 200);
  eq((await dev('PATCH', `/api/tasks/${created.data.id}`, { title: 'hijacked' })).status, 403);
  eq((await dev('POST', `/api/tasks/${created.data.id}/transition`, { to: 'ready' })).status, 403);
});

await t('assigning the task lets the developer edit it', async () => {
  const members = await admin('GET', '/api/users');
  const me = members.data.find((u) => u.email === inviteEmail);
  const created = await admin('POST', '/api/tasks', { project_id: projectId, title: `Assignable ${stamp}`, assignee_id: me.id });
  eq(created.status, 200);
  const patched = await dev('PATCH', `/api/tasks/${created.data.id}`, { priority: 'p0' });
  eq(patched.status, 200); eq(patched.data.priority, 'p0');
  const detail = await dev('GET', `/api/tasks/${created.data.id}`);
  expect(detail.data.events.some((e) => e.type === 'assigned'), 'assigned event missing');
  expect(detail.data.events.some((e) => e.type === 'updated'), 'updated event missing');
});

await t('task list filters return the expected subset', async () => {
  const r = await admin('GET', '/api/tasks?status=in_progress&project=1');
  eq(r.status, 200); expect(r.data.length > 0, 'no in-progress tasks in project 1');
  expect(r.data.every((x) => x.status === 'in_progress' && x.project_id === 1), 'filter leaked other rows');
});

// ---------- Vigil (FR-07) ----------
let vigilId = 0;
await t('vigil requires an in-progress task', async () => {
  const backlog = await admin('POST', '/api/tasks', { project_id: projectId, title: `Backlog only ${stamp}` });
  eq((await admin('POST', `/api/tasks/${backlog.data.id}/focus/start`, { planned_minutes: 25 })).status, 409);
});

await t('member starts a vigil on an in-progress task', async () => {
  const r = await dev('POST', `/api/tasks/${devTaskId}/focus/start`, { planned_minutes: 25 });
  eq(r.status, 200); expect(Boolean(r.data.started_at)); vigilId = r.data.id;
  const active = await dev('GET', '/api/focus/active');
  eq(active.data.id, vigilId);
});

await t('only one active vigil per member', async () => {
  const other = await admin('POST', '/api/tasks', { project_id: projectId, title: `Second ${stamp}` });
  eq((await admin('POST', `/api/tasks/${other.data.id}/transition`, { to: 'ready' })).status, 200);
  eq((await admin('POST', `/api/tasks/${other.data.id}/transition`, { to: 'in_progress' })).status, 200);
  const first = await admin('POST', `/api/tasks/${other.data.id}/focus/start`, {});
  eq(first.status, 200);
  const second = await admin('POST', `/api/tasks/${devTaskId}/focus/start`, {});
  eq(second.status, 409);
  const active = await dev('GET', '/api/focus/active');
  expect(active.data && active.data.id === vigilId, 'dev vigil disturbed');
  eq((await admin('POST', `/api/focus/${first.data.id}/stop`, {})).status, 200);
});

await t('interruption increments counter', async () => {
  const r = await dev('POST', `/api/focus/${vigilId}/interrupt`, {});
  eq(r.status, 200); eq(r.data.interruptions, 1);
});

await t('stopping vigil stamps ended_at', async () => {
  const r = await dev('POST', `/api/focus/${vigilId}/stop`, {});
  eq(r.status, 200); expect(Boolean(r.data.ended_at), 'ended_at missing');
  eq((await dev('GET', '/api/focus/active')).data, null);
  eq((await dev('POST', `/api/focus/${vigilId}/stop`, {})).status, 409);
});

await t('stopping someone else\'s vigil is forbidden', async () => {
  const probe = await admin('POST', '/api/tasks', { project_id: projectId, title: `Admin vigil probe ${stamp}` });
  await admin('POST', `/api/tasks/${probe.data.id}/transition`, { to: 'ready' });
  await admin('POST', `/api/tasks/${probe.data.id}/transition`, { to: 'in_progress' });
  const r = await admin('POST', `/api/tasks/${probe.data.id}/focus/start`, { planned_minutes: 25 });
  eq(r.status, 200);
  const mine = r.data;
  eq((await dev('POST', `/api/focus/${mine.id}/stop`, {})).status, 403);
  eq((await dev('POST', `/api/focus/${mine.id}/interrupt`, {})).status, 403);
  eq((await admin('POST', `/api/focus/${mine.id}/stop`, {})).status, 200);
});

await t('task detail exposes events and focus sessions', async () => {
  const r = await admin('GET', `/api/tasks/${devTaskId}`);
  eq(r.status, 200);
  expect(Array.isArray(r.data.events) && r.data.events.length >= 4, 'events missing');
  expect(r.data.focus_sessions.length >= 1, 'focus sessions missing');
  expect(r.data.events.some((e) => e.type === 'focus.started'), 'focus.started missing');
});

// ---------- metrics (FR-08) ----------
await t('metrics overview returns all series', async () => {
  const r = await admin('GET', '/api/metrics/overview?weeks=8');
  eq(r.status, 200);
  const d = r.data;
  eq(d.weekly.length, 8);
  ['backlog', 'ready', 'in_progress', 'review', 'blocked', 'done'].forEach((k) => eq(d.cfd.series[k].length, 8, `cfd ${k}`));
  expect(typeof d.kpis.throughput.current === 'number', 'throughput');
  expect(d.assignees.length > 0, 'assignees empty');
  expect(Array.isArray(d.scatter), 'scatter missing');
  expect(d.meta.definitions.cycle_time, 'definitions missing');
});

await t('project filter narrows the dataset', async () => {
  const all = await admin('GET', '/api/metrics/overview?weeks=8');
  const one = await admin('GET', '/api/metrics/overview?weeks=8&project=1');
  expect(one.data.meta.totals.tasks <= all.data.meta.totals.tasks && one.data.meta.totals.tasks > 0, 'filter did not narrow');
});

// ---------- user administration (FR-04) ----------
await t('last active admin cannot be demoted', async () => {
  const r = await admin('PATCH', '/api/users/1', { role: 'viewer' });
  eq(r.status, 409);
});

await t('role change takes effect on next request', async () => {
  const members = await admin('GET', '/api/users');
  const me = members.data.find((u) => u.email === inviteEmail);
  eq((await admin('PATCH', `/api/users/${me.id}`, { role: 'viewer' })).status, 200);
  const fresh = makeClient();
  eq((await fresh('POST', '/api/auth/login', { email: inviteEmail, password: 'smoke-test-1234' })).status, 200);
  const caps = await fresh('GET', '/api/auth/me');
  eq(caps.data.user.role, 'viewer'); expect(!caps.data.capabilities.includes('tasks.create'));
  eq((await admin('PATCH', `/api/users/${me.id}`, { role: 'developer' })).status, 200);
});

await t('suspend revokes sessions and blocks login', async () => {
  const members = await admin('GET', '/api/users');
  const me = members.data.find((u) => u.email === inviteEmail);
  eq((await admin('PATCH', `/api/users/${me.id}`, { status: 'suspended' })).status, 200);
  const after = await dev('GET', '/api/auth/me');
  eq(after.data.user, null);
  const relogin = await anon('POST', '/api/auth/login', { email: inviteEmail, password: 'smoke-test-1234' });
  eq(relogin.status, 403);
  eq((await admin('PATCH', `/api/users/${me.id}`, { status: 'active' })).status, 200);
});

await t('admin cannot suspend their own session', async () => {
  eq((await admin('PATCH', '/api/users/1', { status: 'suspended' })).status, 409);
});

// ---------- invitation resend / revoke ----------
let secondToken = '';
await t('resend replaces link and revokes old', async () => {
  const email = `resend.${stamp}@vesper.dev`;
  const first = await admin('POST', '/api/invitations', { email, role: 'viewer' });
  const token1 = first.data.link.split('token=')[1];
  const inv = (await admin('GET', '/api/invitations')).data.find((i) => i.email === email);
  const resent = await admin('POST', `/api/invitations/${inv.id}/resend`, {});
  eq(resent.status, 200); secondToken = resent.data.link.split('token=')[1];
  expect(token1 !== secondToken, 'token unchanged');
  eq((await anon('GET', `/api/invitations/lookup?token=${encodeURIComponent(token1)}`)).status, 404);
  eq((await anon('GET', `/api/invitations/lookup?token=${encodeURIComponent(secondToken)}`)).status, 200);
});

await t('revoke makes invite unusable', async () => {
  const inv = (await admin('GET', '/api/invitations')).data.find((i) => i.status === 'pending');
  eq((await admin('DELETE', `/api/invitations/${inv.id}`)).status, 200);
  eq((await anon('GET', `/api/invitations/lookup?token=${encodeURIComponent(secondToken)}`)).status, 404);
});

await t('duplicate active member cannot be re-invited', async () => {
  const r = await admin('POST', '/api/invitations', { email: 'mara@vesper.dev', role: 'developer' });
  eq(r.status, 409);
});

await t('outbox holds the invitation letter', async () => {
  const r = await admin('GET', '/api/outbox');
  eq(r.status, 200);
  expect(r.data.some((m) => m.to_email === inviteEmail), 'letter for invited member missing');
});

await t('audit records security-relevant actions', async () => {
  const r = await admin('GET', '/api/audit?limit=300');
  eq(r.status, 200);
  const actions = new Set(r.data.map((a) => a.action));
  ['auth.login_failed', 'auth.login', 'invite.created', 'invite.accepted', 'task.transition', 'user.updated', 'invite.revoked'].forEach((a) => expect(actions.has(a), `audit missing ${a}`));
});

await t('logout destroys the session', async () => {
  const c = makeClient();
  eq((await c('POST', '/api/auth/login', { email: 'elena@vesper.dev', password: SEED_PASSWORD })).status, 200);
  eq((await c('POST', '/api/auth/logout', {})).status, 200);
  eq((await c('GET', '/api/auth/me')).data.user, null);
});

const passed = results.filter((r) => r.ok).length;
const failed = results.length - passed;
mkdirSync(path.join(ROOT, 'docs', 'metrics'), { recursive: true });
writeFileSync(path.join(ROOT, 'docs', 'metrics', 'smoke.json'), JSON.stringify({ base: BASE, ran_at: new Date().toISOString(), total: results.length, passed, failed, results }, null, 2));
console.log(`\n${passed}/${results.length} passed, ${failed} failed → docs/metrics/smoke.json`);
process.exit(failed ? 1 : 0);
