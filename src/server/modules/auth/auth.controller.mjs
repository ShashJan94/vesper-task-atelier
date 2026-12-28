// Authentication: invite acceptance, login, logout, session introspection.
import { get, run, tx } from '../../db/database.mjs';
import { hashPassword, verifyPassword, newToken, sha256 } from '../../lib/crypto.mjs';
import { check } from '../../lib/validate.mjs';
import { HttpError, unauthorized, forbidden, tooMany, unprocessable } from '../../lib/errors.mjs';
import { createSession, destroySession, requireUser, currentUser } from '../../middleware/auth.mjs';
import { MATRIX } from '../../middleware/rbac.mjs';
import * as audit from '../audit/audit.service.mjs';
import { INVITE_TTL_HOURS } from '../../config.mjs';

const attempts = new Map();
const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 6;

function throttle(key) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) { attempts.set(key, { count: 1, resetAt: now + WINDOW_MS }); return; }
  entry.count += 1;
  if (entry.count > MAX_ATTEMPTS) throw tooMany('Too many sign-in attempts. Wait a few minutes and try again.');
}

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, status: u.status, email_verified: Boolean(u.email_verified_at), last_login_at: u.last_login_at });

export function register(router) {
  router.post('/api/auth/login', {}, (ctx) => {
    const { email, password } = check(ctx.body, {
      email: { type: 'email' },
      password: { type: 'password', min: 1 },
    });
    const key = `${ctx.ip}|${email}`;
    throttle(key);
    const user = get('SELECT * FROM users WHERE email = ?', email);
    const ok = user && verifyPassword(password, user.password_salt, user.password_hash);
    if (!ok) {
      audit.log(user?.id ?? null, 'auth.login_failed', 'user', user?.id ?? null, { email }, ctx.ip);
      throw unauthorized('Invalid email or password');
    }
    if (user.status === 'suspended') throw forbidden('This account has been suspended. Contact an administrator.');
    if (user.status !== 'active' || !user.email_verified_at) throw forbidden('This account has not been verified yet. Use the invitation link you received.');
    attempts.delete(key);
    createSession(ctx.res, user.id, { ip: ctx.ip, userAgent: ctx.req.headers['user-agent'] });
    audit.log(user.id, 'auth.login', 'user', user.id, {}, ctx.ip);
    return { data: { user: publicUser(user), capabilities: [...MATRIX[user.role]] } };
  });

  router.post('/api/auth/logout', {}, (ctx) => {
    const user = requireUser(ctx.req);
    destroySession(ctx.req, ctx.res);
    audit.log(user.id, 'auth.logout', 'user', user.id, {}, ctx.ip);
    return { data: { ok: true } };
  });

  router.get('/api/auth/me', {}, (ctx) => {
    const user = currentUser(ctx.req);
    if (!user) return { data: { user: null, capabilities: [] } };
    return { data: { user: publicUser(user), capabilities: [...MATRIX[user.role]] } };
  });

  // The invite link is proof of mailbox possession; accepting it verifies the email.
  router.post('/api/auth/accept-invite', {}, (ctx) => {
    const { token, name, password } = check(ctx.body, {
      token: { min: 20, max: 200 },
      name: { min: 2, max: 80 },
      password: { type: 'password', min: 10 },
    });
    const now = new Date().toISOString();
    const inv = get(`SELECT * FROM invitations WHERE token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?`, sha256(token), now);
    if (!inv) throw unprocessable('This invitation is invalid, already used, revoked or expired.', { token: 'not usable' });
    if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      throw unprocessable('Some fields need attention', { password: 'must contain at least one letter and one number' });
    }
    tx(() => {
      const user = get('SELECT * FROM users WHERE email = ?', inv.email);
      if (!user) throw new HttpError(409, 'conflict', 'The invited account no longer exists');
      const { hash, salt } = hashPassword(password);
      run(`UPDATE users SET name = ?, password_hash = ?, password_salt = ?, role = ?, status = 'active', email_verified_at = ? WHERE id = ?`,
        name, hash, salt, inv.role, now, user.id);
      run('UPDATE invitations SET accepted_at = ? WHERE id = ?', now, inv.id);
      audit.log(user.id, 'invite.accepted', 'user', user.id, { role: inv.role }, ctx.ip);
    });
    const user = get('SELECT * FROM users WHERE email = ?', inv.email);
    createSession(ctx.res, user.id, { ip: ctx.ip, userAgent: ctx.req.headers['user-agent'] });
    return { data: { user: publicUser(user), capabilities: [...MATRIX[user.role]] } };
  });
}
