// Deterministic fixture generator: 10 weeks of developer work so dashboards are meaningful on first run.
// Usage: node scripts/seed.mjs [--reset]
import { rmSync } from 'node:fs';
import path from 'node:path';
import { DB_PATH, WEB_DIR } from '../src/server/config.mjs';

const RESET = process.argv.includes('--reset');
if (RESET) {
  // Prefer a clean file; fall back to clearing rows in place when a server holds the file open.
  for (const suffix of ['', '-wal', '-shm']) { try { rmSync(DB_PATH + suffix, { force: true }); } catch { /* locked, handled below */ } }
}

const { db, migrate, run, get, all, tx } = await import('../src/server/db/database.mjs');
migrate();
if (get('SELECT COUNT(*) AS n FROM users').n > 0) {
  if (!RESET) {
    console.log('database already seeded — run with --reset to rebuild');
    process.exit(0);
  }
  tx(() => {
    for (const t of ['task_events', 'focus_sessions', 'tasks', 'projects', 'invitations', 'sessions', 'outbox', 'audit_log', 'users']) db.exec(`DELETE FROM ${t}`);
    try { db.exec('DELETE FROM sqlite_sequence'); } catch { /* no autoincrement sequences */ }
  });
  console.log('cleared existing rows for reseed');
}

const { hashPassword } = await import('../src/server/lib/crypto.mjs');
const { WIP_LIMIT } = await import('../src/server/config.mjs');

const DAY = 86400000;
const now = Date.now();
const rng = (() => { let a = 20261228; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const weighted = (pairs) => { let r = rng(); for (const [v, p] of pairs) { if ((r -= p) <= 0) return v; } return pairs[0][0]; };
const iso = (ms) => new Date(Math.min(ms, now - 60000)).toISOString();

const PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'vesper-gothic-2026';
const PEOPLE = [
  ['admin@vesper.dev', 'Ada Vex', 'admin'],
  ['mara@vesper.dev', 'Mara Crowe', 'maintainer'],
  ['ivo@vesper.dev', 'Ivo Sable', 'developer'],
  ['nadia@vesper.dev', 'Nadia Rook', 'developer'],
  ['tobias@vesper.dev', 'Tobias Wren', 'developer'],
  ['elena@vesper.dev', 'Elena Hart', 'viewer'],
];

const FEATURES = [
  'Add OAuth device flow for CLI login', 'Build cycle burndown export', 'Support bulk task reassignment', 'Implement saved views for board filters',
  'Add webhook retries with exponential backoff', 'Design keyboard command palette', 'Model task dependency blocking graph', 'Enforce per-project WIP limits',
  'Export metrics as CSV', 'Implement smoke-test harness', 'Add pagination to the task list API', 'Render markdown in task descriptions',
  'Add session revocation endpoint', 'Introduce focus-session interruption log', 'Add aging WIP panel to dashboard', 'Support role change for pending invites',
  'Add outbox read/unread state', 'Add project archive action', 'Add percentile bands to cycle-time chart', 'Implement audit log filters by actor',
];
const BUGS = [
  'Session cookie not cleared on logout', 'Race when two tabs transition the same task', 'Cycle-time percentile off by one',
  'Dashboard crashes with zero completed tasks', 'Stale WIP count after reopening a task', 'Timezone drift in weekly metric buckets',
  'CSRF header missing on invite resend', 'Invite link expires earlier than shown', 'Board column overflows on 1024px viewport',
  'Focus timer keeps running after task is completed', 'Audit log misses suspended members', 'Empty state flickers on slow networks',
];
const CHORES = [
  'Bump Node baseline to 22.5 in CI', 'Split task controller into smaller modules', 'Add migration for audit indexes', 'Remove dead chart helper',
  'Document RBAC matrix in README', 'Make seed fixtures deterministic', 'Add security headers to static responses', 'Add request latency logging',
];
const SPIKES = [
  'Evaluate SQLite WAL for concurrent writers', 'Prototype rose-window SVG chart theme', 'Spike: event-sourced metrics vs rollups',
  'Investigate scrypt cost on low-end laptops', 'Prototype gothic icon set for navigation', 'Research cycle-time benchmarks for small teams',
];
const BANK = [
  ...FEATURES.map((title) => ['feature', title]), ...BUGS.map((title) => ['bug', title]),
  ...CHORES.map((title) => ['chore', title]), ...SPIKES.map((title) => ['spike', title]),
];

const userIds = {};
tx(() => {
  // members
  for (const [email, name, role] of PEOPLE) {
    const { hash, salt } = hashPassword(PASSWORD);
    const r = run(`INSERT INTO users (email, name, role, status, password_hash, password_salt, email_verified_at, created_at, last_login_at)
      VALUES (?,?,?, 'active', ?,?,?,?,?)`, email, name, role, hash, salt, iso(now - 30 * DAY), iso(now - 45 * DAY), iso(now - rng() * 3 * DAY));
    userIds[email] = Number(r.lastInsertRowid);
  }
  const admin = userIds['admin@vesper.dev'];
  // two historical accepted invitations + their outbox notices
  for (const [email, role] of [['mara@vesper.dev', 'maintainer'], ['ivo@vesper.dev', 'developer']]) {
    run(`INSERT INTO invitations (email, role, token_hash, invited_by, expires_at, accepted_at, created_at) VALUES (?,?,?,?,?,?,?)`,
      email, role, 'accepted-' + email, admin, iso(now - 40 * DAY), iso(now - 42 * DAY), iso(now - 45 * DAY));
    run('INSERT INTO outbox (to_email, subject, body, link, created_at) VALUES (?,?,?,?,?)', email, `Your Vesper invitation (${role})`,
      `You have been named ${role} of Vesper by Ada Vex.\n\nAccept within 72 hours and set your password.`, null, iso(now - 45 * DAY));
  }
  // projects
  const projects = [
    ['VES', 'Vesper Core', 'Identity, RBAC, task workflow and the Vigil focus engine.', userIds['admin@vesper.dev']],
    ['CATH', 'Cathedral Engine', 'Dashboard analytics, charting primitives and the gothic design system.', userIds['mara@vesper.dev']],
  ].map(([key, name, description, owner]) => {
    const r = run('INSERT INTO projects (key, name, description, owner_id, created_at) VALUES (?,?,?,?,?)', key, name, description, owner, iso(now - 44 * DAY));
    return { id: Number(r.lastInsertRowid), key };
  });

  const workers = ['mara@vesper.dev', 'ivo@vesper.dev', 'nadia@vesper.dev', 'tobias@vesper.dev'];
  const reporters = ['admin@vesper.dev', 'mara@vesper.dev', 'ivo@vesper.dev', 'nadia@vesper.dev'];
  const estPool = [[1, 0.1], [2, 0.2], [3, 0.2], [4, 0.15], [6, 0.12], [8, 0.1], [12, 0.08], [16, 0.05]];
  const counters = {};

  for (let i = 0; i < 104; i++) {
    const [type, title] = BANK[i % BANK.length];
    const project = i % 5 < 3 ? projects[0] : projects[1];
    const createdMs = now - (3 + rng() * 74) * DAY - rng() * DAY;
    const ageDays = (now - createdMs) / DAY;
    const assigneeEmail = rng() < 0.12 ? null : pick(workers);
    const reporterEmail = pick(reporters);
    const est = weighted(estPool);
    const priority = weighted([['p0', 0.06], ['p1', 0.26], ['p2', 0.44], ['p3', 0.24]]);
    const dueMs = createdMs + (7 + rng() * 14) * DAY;

    const pDone = ageDays > 42 ? 0.93 : ageDays > 28 ? 0.84 : ageDays > 14 ? 0.68 : ageDays > 7 ? 0.42 : ageDays > 3 ? 0.18 : 0.04;
    let status; let startedMs = null; let completedMs = null;
    const startDelay = (0.3 + rng() * 2.2) * DAY;
    const cycleD = 0.4 + Math.pow(rng(), 1.6) * 9.5; // right-skewed: many fast, few long
    if (rng() < pDone && ageDays > 1.2) {
      status = 'done';
      startedMs = Math.min(createdMs + startDelay, now - (cycleD + 0.2) * DAY);
      if (startedMs < createdMs + 3600000) startedMs = createdMs + 3600000;
      completedMs = Math.min(startedMs + cycleD * DAY, now - 60000);
      if (completedMs <= startedMs) completedMs = startedMs + 3600000;
    } else {
      const roll = rng();
      if (ageDays > 10) status = roll < 0.45 ? 'in_progress' : roll < 0.7 ? 'review' : roll < 0.85 ? 'blocked' : 'ready';
      else status = roll < 0.3 ? 'backlog' : roll < 0.55 ? 'ready' : roll < 0.8 ? 'in_progress' : roll < 0.92 ? 'review' : 'blocked';
      if (['in_progress', 'review', 'blocked'].includes(status)) {
        startedMs = Math.min(createdMs + startDelay, now - 3600000);
      }
    }
    const num = (counters[project.key] = (counters[project.key] || 0) + 1);
    const desc = type === 'bug'
      ? 'Reported in the field. See the reproduction steps attached to the issue thread. Expected behaviour differs from what the dashboard currently shows.'
      : type === 'spike'
        ? 'Time-boxed investigation. Output is a written recommendation, not production code. Record findings on this task when closing it.'
        : type === 'chore'
          ? 'Maintenance work that keeps the delivery pipeline and the codebase healthy. Low risk, no user-visible behaviour change.'
          : 'Acceptance criteria:\n- behaviour described in the title works end to end\n- covered by an automated check\n- reviewed by a second developer';
    run(`INSERT INTO tasks (project_id, number, title, description, type, priority, status, assignee_id, reporter_id, estimate_hours, due_date, created_at, started_at, completed_at, updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      project.id, num, title, desc, type, priority, status, assigneeEmail ? userIds[assigneeEmail] : null, userIds[reporterEmail], est, iso(dueMs),
      iso(createdMs), startedMs ? iso(startedMs) : null, completedMs ? iso(completedMs) : null, iso(completedMs || startedMs || createdMs));
    const taskId = Number(get('SELECT last_insert_rowid() AS id').id);
    const actor = reporterEmail ? userIds[reporterEmail] : admin;
    const ev = (type_, at, from, to, extra = {}) => {
      run('INSERT INTO task_events (task_id, actor_id, type, from_status, to_status, payload, created_at) VALUES (?,?,?,?,?,?,?)',
        taskId, actor, type_, from, to, JSON.stringify(extra), iso(at));
    };
    ev('created', createdMs, null, 'backlog', { title, type });

    // status timeline
    const path = [];
    if (status !== 'backlog') path.push(['ready', createdMs + rng() * 0.6 * DAY]);
    if (startedMs) path.push(['in_progress', startedMs]);
    if (completedMs && completedMs - startedMs > 1.4 * DAY && rng() < 0.3) {
      const bAt = startedMs + (completedMs - startedMs) * 0.35;
      const backAt = startedMs + (completedMs - startedMs) * 0.55;
      path.push(['blocked', bAt]); path.push(['in_progress', backAt]);
    }
    if (status === 'blocked' && !completedMs) path.push(['blocked', now - rng() * 2 * DAY]);
    if (completedMs && completedMs - startedMs > 0.9 * DAY) path.push(['review', completedMs - Math.min(rng() * 0.8 * DAY, (completedMs - startedMs) * 0.3)]);
    if (status === 'review' && !completedMs) path.push(['review', now - rng() * 1.5 * DAY]);
    if (completedMs) path.push(['done', completedMs]);
    path.sort((a, b) => a[1] - b[1]);
    let prev = 'backlog';
    for (const [to, at] of path) { if (to === prev) continue; ev('status', at, prev, to, {}); prev = to; }

    // Vigil focus sessions
    if (startedMs) {
      const spanEnd = completedMs || now;
      const span = Math.max(3600000, spanEnd - startedMs);
      const count = completedMs ? Math.max(1, Math.min(9, Math.round(cycleD * 1.9))) : Math.max(1, Math.min(4, Math.round(((now - startedMs) / DAY) * 0.7)));
      for (let k = 0; k < count; k++) {
        const planned = pick([25, 25, 50, 50, 90]);
        const start = startedMs + (k + 0.2 + rng() * 0.5) * (span / count);
        const durMin = Math.max(6, planned * (0.5 + rng() * 0.6));
        const end = Math.min(start + Math.min(durMin, 170) * 60000, now - 30000);
        if (end <= start + 60000) continue;
        const interruptions = weighted([[0, 0.5], [1, 0.3], [2, 0.15], [3, 0.05]]);
        run('INSERT INTO focus_sessions (task_id, user_id, started_at, ended_at, planned_minutes, interruptions, note) VALUES (?,?,?,?,?,?,?)',
          taskId, assigneeEmail ? userIds[assigneeEmail] : admin, iso(start), iso(end), planned, interruptions, '');
      }
    }
  }

  // a few audit entries so the log is not empty before first login
  const seedAudit = [
    [admin, 'project.created', 'project', projects[0].id, { key: 'VES' }], [admin, 'project.created', 'project', projects[1].id, { key: 'CATH' }],
    [admin, 'invite.created', 'user', userIds['mara@vesper.dev'], { email: 'mara@vesper.dev', role: 'maintainer' }],
    [userIds['mara@vesper.dev'], 'invite.accepted', 'user', userIds['mara@vesper.dev'], { role: 'maintainer' }],
    [admin, 'invite.created', 'user', userIds['ivo@vesper.dev'], { email: 'ivo@vesper.dev', role: 'developer' }],
    [userIds['ivo@vesper.dev'], 'invite.accepted', 'user', userIds['ivo@vesper.dev'], { role: 'developer' }],
  ];
  seedAudit.forEach(([actor, action, entity, entityId, meta], idx) => {
    run('INSERT INTO audit_log (actor_id, action, entity, entity_id, meta, ip, created_at) VALUES (?,?,?,?,?,?,?)',
      actor, action, entity, entityId, JSON.stringify(meta), '127.0.0.1', iso(now - (45 - idx) * DAY));
  });
});

const counts = {
  users: get("SELECT COUNT(*) AS n FROM users").n, projects: get('SELECT COUNT(*) AS n FROM projects').n,
  tasks: get('SELECT COUNT(*) AS n FROM tasks').n,
  done: get("SELECT COUNT(*) AS n FROM tasks WHERE status='done'").n,
  events: get('SELECT COUNT(*) AS n FROM task_events').n, focus_sessions: get('SELECT COUNT(*) AS n FROM focus_sessions').n,
};
console.log('seeded', counts);
console.log(`sign in: admin@vesper.dev / ${PASSWORD}  (all demo members share this password)`);
if (process.env.SEED_ADMIN_PASSWORD) console.log('(password from SEED_ADMIN_PASSWORD)');
