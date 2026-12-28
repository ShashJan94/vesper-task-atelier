// Vigil — Vesper's unique feature: timed focus runs on a task, with interruption telemetry.
import { all, get, run } from '../../db/database.mjs';
import { check } from '../../lib/validate.mjs';
import { conflict, forbidden, notFound } from '../../lib/errors.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { requireCap } from '../../middleware/rbac.mjs';

export function register(router) {
  router.post('/api/tasks/:id/focus/start', {}, (ctx) => {
    const user = requireUser(ctx.req, (u) => requireCap(u, 'focus.run'));
    const input = check(ctx.body, { planned_minutes: { type: 'int', min: 5, max: 180, optional: true, fallback: 25 } });
    const task = get('SELECT * FROM tasks WHERE id = ?', Number(ctx.params.id));
    if (!task) throw notFound('Task not found');
    if (task.status !== 'in_progress') throw conflict('Move the task to In Progress before lighting a Vigil.');
    const active = get('SELECT f.id, t.title FROM focus_sessions f JOIN tasks t ON t.id = f.task_id WHERE f.user_id = ? AND f.ended_at IS NULL', user.id);
    if (active) throw conflict(`A Vigil is already burning on "${active.title}". End it before starting another.`);
    const now = new Date().toISOString();
    const r = run('INSERT INTO focus_sessions (task_id, user_id, started_at, planned_minutes) VALUES (?,?,?,?)', task.id, user.id, now, input.planned_minutes);
    const sid = Number(r.lastInsertRowid);
    run('INSERT INTO task_events (task_id, actor_id, type, payload, created_at) VALUES (?,?,?,?,?)', task.id, user.id, 'focus.started', JSON.stringify({ session_id: sid, planned_minutes: input.planned_minutes }), now);
    return { data: get('SELECT * FROM focus_sessions WHERE id = ?', sid) };
  });

  router.post('/api/focus/:id/stop', {}, (ctx) => {
    const user = requireUser(ctx.req);
    const s = get('SELECT * FROM focus_sessions WHERE id = ?', Number(ctx.params.id));
    if (!s) throw notFound('Session not found');
    if (s.user_id !== user.id) throw forbidden('You can only end your own Vigil.');
    if (s.ended_at) throw conflict('This Vigil has already ended.');
    const now = new Date().toISOString();
    run('UPDATE focus_sessions SET ended_at = ? WHERE id = ?', now, s.id);
    run('INSERT INTO task_events (task_id, actor_id, type, payload, created_at) VALUES (?,?,?,?,?)', s.task_id, user.id, 'focus.ended', JSON.stringify({ session_id: s.id }), now);
    return { data: get('SELECT * FROM focus_sessions WHERE id = ?', s.id) };
  });

  router.post('/api/focus/:id/interrupt', {}, (ctx) => {
    const user = requireUser(ctx.req);
    const s = get('SELECT * FROM focus_sessions WHERE id = ?', Number(ctx.params.id));
    if (!s) throw notFound('Session not found');
    if (s.user_id !== user.id) throw forbidden('You can only log interruptions on your own Vigil.');
    if (s.ended_at) throw conflict('This Vigil has already ended.');
    const now = new Date().toISOString();
    run('UPDATE focus_sessions SET interruptions = interruptions + 1 WHERE id = ?', s.id);
    run('INSERT INTO task_events (task_id, actor_id, type, payload, created_at) VALUES (?,?,?,?,?)', s.task_id, user.id, 'focus.interrupted', JSON.stringify({ session_id: s.id }), now);
    return { data: get('SELECT * FROM focus_sessions WHERE id = ?', s.id) };
  });

  router.get('/api/focus/active', {}, (ctx) => {
    const user = requireUser(ctx.req);
    const row = get(`SELECT f.*, t.title AS task_title, t.status AS task_status, p.key AS project_key, t.number AS task_number
      FROM focus_sessions f JOIN tasks t ON t.id = f.task_id JOIN projects p ON p.id = t.project_id
      WHERE f.user_id = ? AND f.ended_at IS NULL ORDER BY f.id DESC LIMIT 1`, user.id);
    return { data: row || null };
  });

  router.get('/api/focus/recent', {}, (ctx) => {
    const user = requireUser(ctx.req);
    const rows = all(`SELECT f.id, f.task_id, f.started_at, f.ended_at, f.planned_minutes, f.interruptions, f.note,
      t.title AS task_title, t.number AS task_number, p.key AS project_key
      FROM focus_sessions f JOIN tasks t ON t.id = f.task_id JOIN projects p ON p.id = t.project_id
      WHERE f.user_id = ? ORDER BY f.id DESC LIMIT 25`, user.id);
    return { data: rows };
  });
}
