// Work items: create, read, update and the guarded workflow transition graph.
import { all, get, run, tx } from '../../db/database.mjs';
import { check } from '../../lib/validate.mjs';
import { conflict, notFound, unprocessable } from '../../lib/errors.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { assertTaskWrite, requireCap } from '../../middleware/rbac.mjs';
import * as audit from '../audit/audit.service.mjs';
import { STATUSES, TYPES, PRIORITIES } from '../../config.mjs';

export const TRANSITIONS = {
  backlog: ['ready'],
  ready: ['in_progress', 'backlog'],
  in_progress: ['review', 'blocked', 'done'],
  review: ['done', 'in_progress'],
  blocked: ['in_progress', 'ready'],
  done: ['in_progress'],
};

const SELECT_TASK = `SELECT t.*, p.key AS project_key, p.name AS project_name,
  COALESCE(a.name, 'Unassigned') AS assignee_name, COALESCE(a.role, '') AS assignee_role,
  COALESCE(r.name, '—') AS reporter_name,
  (SELECT CAST(COALESCE(SUM((julianday(COALESCE(f.ended_at, ?)) - julianday(f.started_at)) * 1440), 0) AS INTEGER) FROM focus_sessions f WHERE f.task_id = t.id) AS focus_minutes,
  (SELECT COUNT(*) FROM focus_sessions f WHERE f.task_id = t.id AND f.ended_at IS NULL) AS active_focus,
  (SELECT COALESCE(SUM(f.interruptions), 0) FROM focus_sessions f WHERE f.task_id = t.id) AS interruptions
  FROM tasks t JOIN projects p ON p.id = t.project_id
  LEFT JOIN users a ON a.id = t.assignee_id LEFT JOIN users r ON r.id = t.reporter_id`;

const label = (t) => ({ label: `${t.project_key}-${t.number}`, id: t.id });

export function taskDetail(id) {
  const now = new Date().toISOString();
  const task = get(`${SELECT_TASK} WHERE t.id = ?`, now, id);
  if (!task) throw notFound('Task not found');
  task.events = all(`SELECT e.id, e.type, e.from_status, e.to_status, e.payload, e.created_at, COALESCE(u.name, 'system') AS actor_name
    FROM task_events e LEFT JOIN users u ON u.id = e.actor_id WHERE e.task_id = ? ORDER BY e.id DESC LIMIT 60`, id)
    .map((e) => ({ ...e, payload: JSON.parse(e.payload || '{}') }));
  task.focus_sessions = all(`SELECT f.id, f.user_id, f.started_at, f.ended_at, f.planned_minutes, f.interruptions, f.note, u.name AS user_name
    FROM focus_sessions f JOIN users u ON u.id = f.user_id WHERE f.task_id = ? ORDER BY f.id DESC LIMIT 20`, id);
  return task;
}

export function register(router) {
  router.get('/api/tasks', {}, (ctx) => {
    requireUser(ctx.req);
    const q = ctx.url.searchParams;
    const where = ['t.archived_at IS NULL'];
    const params = [new Date().toISOString()];
    if (q.get('project')) { where.push('t.project_id = ?'); params.push(Number(q.get('project'))); }
    if (q.get('status') && STATUSES.includes(q.get('status'))) { where.push('t.status = ?'); params.push(q.get('status')); }
    if (q.get('type') && TYPES.includes(q.get('type'))) { where.push('t.type = ?'); params.push(q.get('type')); }
    let assignee = q.get('assignee');
    if (assignee === 'me') assignee = ctx.user.id;
    if (assignee === 'none') where.push('t.assignee_id IS NULL');
    else if (assignee) { where.push('t.assignee_id = ?'); params.push(Number(assignee)); }
    if (q.get('q')) { where.push('(t.title LIKE ? OR t.description LIKE ?)'); const like = `%${q.get('q').slice(0, 80)}%`; params.push(like, like); }
    const rows = all(`${SELECT_TASK} WHERE ${where.join(' AND ')}
      ORDER BY CASE t.status WHEN 'in_progress' THEN 0 WHEN 'review' THEN 1 WHEN 'blocked' THEN 2 WHEN 'ready' THEN 3 WHEN 'backlog' THEN 4 ELSE 5 END,
               t.priority, t.updated_at DESC LIMIT 400`, ...params);
    return { data: rows };
  });

  router.post('/api/tasks', {}, (ctx) => {
    const user = requireUser(ctx.req, (u) => requireCap(u, 'tasks.create'));
    const input = check(ctx.body, {
      project_id: { type: 'int', min: 1 },
      title: { min: 3, max: 140 },
      description: { min: 0, max: 4000, optional: true, fallback: '' },
      type: { type: 'enum', values: TYPES, optional: true, fallback: 'feature' },
      priority: { type: 'enum', values: PRIORITIES, optional: true, fallback: 'p2' },
      assignee_id: { type: 'int', min: 1, optional: true },
      estimate_hours: { type: 'number', min: 0, max: 500, optional: true, fallback: 0 },
      due_date: { type: 'date', optional: true },
    });
    const project = get('SELECT * FROM projects WHERE id = ?', input.project_id);
    if (!project) throw unprocessable('Some fields need attention', { project_id: 'unknown project' });
    if (input.assignee_id) {
      const assignee = get(`SELECT id FROM users WHERE id = ? AND status = 'active'`, input.assignee_id);
      if (!assignee) throw unprocessable('Some fields need attention', { assignee_id: 'not an active member' });
    }
    const now = new Date().toISOString();
    const id = tx(() => {
      const next = get('SELECT COALESCE(MAX(number), 0) + 1 AS n FROM tasks WHERE project_id = ?', project.id).n;
      const r = run(`INSERT INTO tasks (project_id, number, title, description, type, priority, status, assignee_id, reporter_id, estimate_hours, due_date, created_at, updated_at)
        VALUES (?,?,?,?,?,?,'backlog',?,?,?,?,?,?)`,
        project.id, next, input.title, input.description, input.type, input.priority, input.assignee_id ?? null, user.id, input.estimate_hours, input.due_date ?? null, now, now);
      const taskId = Number(r.lastInsertRowid);
      run('INSERT INTO task_events (task_id, actor_id, type, to_status, payload, created_at) VALUES (?,?,?,?,?,?)',
        taskId, user.id, 'created', 'backlog', JSON.stringify({ title: input.title, type: input.type }), now);
      audit.log(user.id, 'task.created', 'task', taskId, { ref: `${project.key}-${next}` }, ctx.ip);
      return taskId;
    });
    return { data: taskDetail(id) };
  });

  router.get('/api/tasks/:id', {}, (ctx) => {
    requireUser(ctx.req);
    return { data: taskDetail(Number(ctx.params.id)) };
  });

  router.patch('/api/tasks/:id', {}, (ctx) => {
    const user = requireUser(ctx.req);
    const id = Number(ctx.params.id);
    const task = get('SELECT * FROM tasks WHERE id = ?', id);
    if (!task) throw notFound('Task not found');
    assertTaskWrite(user, task);
    const patch = check(ctx.body, {
      title: { min: 3, max: 140, optional: true },
      description: { min: 0, max: 4000, optional: true },
      type: { type: 'enum', values: TYPES, optional: true },
      priority: { type: 'enum', values: PRIORITIES, optional: true },
      assignee_id: { type: 'int', min: 1, optional: true },
      estimate_hours: { type: 'number', min: 0, max: 500, optional: true },
      due_date: { type: 'date', optional: true },
    });
    const sets = [];
    const params = [];
    const changed = [];
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'assignee_id') {
        if (v !== null && !get(`SELECT id FROM users WHERE id = ? AND status = 'active'`, v)) throw unprocessable('Some fields need attention', { assignee_id: 'not an active member' });
        if (v === task.assignee_id) continue;
        sets.push('assignee_id = ?'); params.push(v); changed.push('assignee_id');
      } else if (v !== null && v !== task[k]) { sets.push(`${k} = ?`); params.push(v); changed.push(k); }
    }
    if (!sets.length) return { data: taskDetail(id) };
    const now = new Date().toISOString();
    tx(() => {
      run(`UPDATE tasks SET ${sets.join(', ')}, updated_at = ? WHERE id = ?`, ...params, now, id);
      if (changed.includes('assignee_id')) {
        run('INSERT INTO task_events (task_id, actor_id, type, payload, created_at) VALUES (?,?,?,?,?)', id, user.id, 'assigned', JSON.stringify({ assignee_id: patch.assignee_id }), now);
      }
      run('INSERT INTO task_events (task_id, actor_id, type, payload, created_at) VALUES (?,?,?,?,?)', id, user.id, 'updated', JSON.stringify({ fields: changed }), now);
      audit.log(user.id, 'task.updated', 'task', id, { fields: changed }, ctx.ip);
    });
    return { data: taskDetail(id) };
  });

  router.post('/api/tasks/:id/transition', {}, (ctx) => {
    const user = requireUser(ctx.req);
    const id = Number(ctx.params.id);
    const task = get('SELECT * FROM tasks WHERE id = ?', id);
    if (!task) throw notFound('Task not found');
    assertTaskWrite(user, task);
    const { to, note } = check(ctx.body, { to: { type: 'enum', values: STATUSES }, note: { min: 0, max: 400, optional: true, fallback: '' } });
    if (!TRANSITIONS[task.status].includes(to)) {
      throw conflict(`Cannot move ${task.status} → ${to}. Allowed: ${TRANSITIONS[task.status].join(', ') || 'none'}.`);
    }
    if (task.status === 'done' && user.role === 'developer') throw conflict('Only maintainers or admins can reopen a completed task.');
    const now = new Date().toISOString();
    tx(() => {
      let started = task.started_at;
      let completed = task.completed_at;
      if (to === 'in_progress' && !started) started = now;
      if (to === 'done') completed = now;
      if (task.status === 'done' && to !== 'done') completed = null;
      run('UPDATE tasks SET status = ?, started_at = ?, completed_at = ?, updated_at = ? WHERE id = ?', to, started, completed, now, id);
      if (to === 'done') run('UPDATE focus_sessions SET ended_at = ? WHERE task_id = ? AND ended_at IS NULL', now, id);
      run('INSERT INTO task_events (task_id, actor_id, type, from_status, to_status, payload, created_at) VALUES (?,?,?,?,?,?,?)',
        id, user.id, 'status', task.status, to, JSON.stringify({ note }), now);
      audit.log(user.id, 'task.transition', 'task', id, { from: task.status, to }, ctx.ip);
    });
    return { data: taskDetail(id) };
  });
}
