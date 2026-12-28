// Role-based access control — one table, referenced by the report (Ch. 3.4).
import { forbidden } from '../lib/errors.mjs';

export const MATRIX = {
  admin: new Set(['members.manage', 'audit.read', 'outbox.read', 'projects.create', 'tasks.create', 'tasks.update', 'tasks.transition', 'tasks.delete', 'focus.run', 'metrics.read', 'directory.read']),
  maintainer: new Set(['projects.create', 'tasks.create', 'tasks.update', 'tasks.transition', 'tasks.delete', 'focus.run', 'metrics.read', 'directory.read']),
  developer: new Set(['tasks.create', 'tasks.update', 'tasks.transition', 'focus.run', 'metrics.read', 'directory.read']),
  viewer: new Set(['metrics.read', 'directory.read']),
};

export const can = (user, cap) => Boolean(user && MATRIX[user.role]?.has(cap));

export function requireCap(user, cap) {
  if (!can(user, cap)) throw forbidden(`Your role (${user?.role || 'anonymous'}) cannot perform: ${cap}`);
  return user;
}

// Developers may only mutate tasks they reported or are assigned to.
export function assertTaskWrite(user, task) {
  requireCap(user, 'tasks.update');
  if (user.role === 'developer' && task.reporter_id !== user.id && task.assignee_id !== user.id) {
    throw forbidden('Developers can only change tasks they reported or are assigned to');
  }
}
