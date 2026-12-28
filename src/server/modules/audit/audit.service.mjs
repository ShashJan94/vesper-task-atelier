import { all, run } from '../../db/database.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { requireCap } from '../../middleware/rbac.mjs';

export function log(actorId, action, entity = null, entityId = null, meta = {}, ip = null) {
  run('INSERT INTO audit_log (actor_id, action, entity, entity_id, meta, ip, created_at) VALUES (?,?,?,?,?,?,?)',
    actorId ?? null, action, entity, entityId ?? null, JSON.stringify(meta), ip, new Date().toISOString());
}

export function list({ limit = 100 } = {}) {
  return all(`SELECT a.id, a.action, a.entity, a.entity_id, a.meta, a.ip, a.created_at,
              COALESCE(u.name, 'system') AS actor_name, COALESCE(u.email, '—') AS actor_email
              FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
              ORDER BY a.id DESC LIMIT ?`, limit)
    .map((r) => ({ ...r, meta: JSON.parse(r.meta || '{}') }));
}

export function register(router) {
  router.get('/api/audit', {}, (ctx) => {
    requireUser(ctx.req, (u) => requireCap(u, 'audit.read'));
    return { data: list({ limit: Math.min(Number(ctx.url.searchParams.get('limit')) || 100, 300) }) };
  });
}
