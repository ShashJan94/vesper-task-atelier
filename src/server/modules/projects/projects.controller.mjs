// Projects: containers for tasks, keyed like engineering issue prefixes (VES-12).
import { all, get, run } from '../../db/database.mjs';
import { check } from '../../lib/validate.mjs';
import { conflict, notFound, unprocessable } from '../../lib/errors.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { requireCap } from '../../middleware/rbac.mjs';
import * as audit from '../audit/audit.service.mjs';

function serialize(p) {
  return {
    id: p.id, key: p.key, name: p.name, description: p.description, owner_id: p.owner_id,
    owner_name: p.owner_name || '—', created_at: p.created_at,
    open_count: p.open_count || 0, done_count: p.done_count || 0, total_count: p.total_count || 0,
  };
}

export function register(router) {
  router.get('/api/projects', {}, (ctx) => {
    requireUser(ctx.req);
    const rows = all(`SELECT p.*, u.name AS owner_name,
      SUM(CASE WHEN t.status = 'done' THEN 1 ELSE 0 END) AS done_count,
      SUM(CASE WHEN t.status != 'done' THEN 1 ELSE 0 END) AS open_count,
      COUNT(t.id) AS total_count
      FROM projects p LEFT JOIN users u ON u.id = p.owner_id
      LEFT JOIN tasks t ON t.project_id = p.id AND t.archived_at IS NULL
      GROUP BY p.id ORDER BY p.id`);
    return { data: rows.map(serialize) };
  });

  router.post('/api/projects', {}, (ctx) => {
    const user = requireUser(ctx.req, (u) => requireCap(u, 'projects.create'));
    const input = check(ctx.body, {
      key: { min: 2, max: 6 },
      name: { min: 3, max: 80 },
      description: { min: 0, max: 400, optional: true, fallback: '' },
    });
    const key = input.key.toUpperCase();
    if (!/^[A-Z][A-Z0-9]{1,5}$/.test(key)) throw unprocessable('Some fields need attention', { key: 'use 2–6 letters, starting with a letter' });
    if (get('SELECT id FROM projects WHERE key = ?', key)) throw conflict('That project key is already taken.', { key: 'already in use' });
    const r = run('INSERT INTO projects (key, name, description, owner_id, created_at) VALUES (?,?,?,?,?)', key, input.name, input.description, user.id, new Date().toISOString());
    audit.log(user.id, 'project.created', 'project', Number(r.lastInsertRowid), { key }, ctx.ip);
    return { data: serialize(get('SELECT * FROM projects WHERE id = ?', Number(r.lastInsertRowid))) };
  });

  router.get('/api/projects/:id', {}, (ctx) => {
    requireUser(ctx.req);
    const p = get('SELECT * FROM projects WHERE id = ?', Number(ctx.params.id));
    if (!p) throw notFound('Project not found');
    return { data: serialize(p) };
  });
}
