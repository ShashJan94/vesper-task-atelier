// Member administration (admin only) + assignment directory (all verified members).
import { all, get, run, tx } from '../../db/database.mjs';
import { check } from '../../lib/validate.mjs';
import { conflict, notFound } from '../../lib/errors.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { requireCap } from '../../middleware/rbac.mjs';
import * as audit from '../audit/audit.service.mjs';
import { ROLES } from '../../config.mjs';

const activeAdmins = (excludeId) => get(`SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND status = 'active' AND id != ?`, excludeId ?? 0).n;

export function register(router) {
  router.get('/api/users', {}, (ctx) => {
    requireUser(ctx.req, (u) => requireCap(u, 'members.manage'));
    const now = new Date().toISOString();
    return {
      data: all(`SELECT u.id, u.email, u.name, u.role, u.status, u.email_verified_at, u.created_at, u.last_login_at,
                 (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS sessions,
                 (SELECT COUNT(*) FROM tasks t WHERE t.assignee_id = u.id AND t.status IN ('ready','in_progress','review','blocked')) AS open_tasks
                 FROM users u ORDER BY CASE u.status WHEN 'invited' THEN 1 WHEN 'suspended' THEN 2 ELSE 0 END, u.id`, now)
      .map((u) => ({ ...u, email_verified: Boolean(u.email_verified_at) })),
    };
  });

  router.patch('/api/users/:id', {}, (ctx) => {
    const admin = requireUser(ctx.req, (u) => requireCap(u, 'members.manage'));
    const id = Number(ctx.params.id);
    const target = get('SELECT * FROM users WHERE id = ?', id);
    if (!target) throw notFound('Member not found');
    const patch = check(ctx.body, {
      role: { type: 'enum', values: ROLES, optional: true },
      status: { type: 'enum', values: ['active', 'suspended'], optional: true },
    });
    const nextRole = patch.role || target.role;
    const nextStatus = patch.status || target.status;

    if (target.status === 'invited' && patch.status) throw conflict('Invited members become active only by accepting their invitation.');

    const losesAdmin = target.role === 'admin' && target.status === 'active' && (nextRole !== 'admin' || nextStatus !== 'active');
    if (losesAdmin && activeAdmins(target.id) === 0) throw conflict('Vesper must keep at least one active administrator.');
    if (target.id === admin.id && nextStatus === 'suspended') throw conflict('You cannot suspend your own session.');

    tx(() => {
      if (target.status === 'invited' && patch.role) {
        run(`UPDATE invitations SET role = ? WHERE email = ? AND accepted_at IS NULL AND revoked_at IS NULL`, patch.role, target.email);
      }
      run('UPDATE users SET role = ?, status = ? WHERE id = ?', nextRole, nextStatus, id);
      if (nextStatus === 'suspended' && target.status !== 'suspended') {
        run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL', new Date().toISOString(), id);
      }
      audit.log(admin.id, 'user.updated', 'user', id, { before: { role: target.role, status: target.status }, after: { role: nextRole, status: nextStatus } }, ctx.ip);
    });
    return { data: { id, role: nextRole, status: nextStatus } };
  });

  // Assignee picker for every signed-in member (no emails exposed here).
  router.get('/api/directory', {}, (ctx) => {
    requireUser(ctx.req, (u) => requireCap(u, 'directory.read'));
    return { data: all(`SELECT id, name, role FROM users WHERE status = 'active' ORDER BY name`) };
  });
}
