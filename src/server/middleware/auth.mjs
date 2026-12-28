// Sessions: opaque token in an HttpOnly cookie; only its SHA-256 lives in the database.
import { all, get, run } from '../db/database.mjs';
import { newToken, sha256 } from '../lib/crypto.mjs';
import { unauthorized } from '../lib/errors.mjs';
import { parseCookies, setCookie } from '../lib/http.mjs';
import { SESSION_COOKIE, SESSION_TTL_HOURS } from '../config.mjs';

export const ttlSeconds = SESSION_TTL_HOURS * 3600;

export function createSession(res, userId, { ip, userAgent } = {}) {
  const token = newToken(32);
  const now = new Date();
  const expires = new Date(now.getTime() + ttlSeconds * 1000);
  run('INSERT INTO sessions (user_id, token_hash, ip, user_agent, created_at, expires_at) VALUES (?,?,?,?,?,?)',
    userId, sha256(token), ip || null, String(userAgent || '').slice(0, 200), now.toISOString(), expires.toISOString());
  run('UPDATE users SET last_login_at = ? WHERE id = ?', now.toISOString(), userId);
  setCookie(res, SESSION_COOKIE, token, { maxAge: ttlSeconds });
  return token;
}

export function destroySession(req, res) {
  const token = parseCookies(req.headers.cookie || '')[SESSION_COOKIE];
  if (token) run('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?', new Date().toISOString(), sha256(token));
  setCookie(res, SESSION_COOKIE, '', { maxAge: 0 });
}

export function currentUser(req) {
  const token = parseCookies(req.headers.cookie || '')[SESSION_COOKIE];
  if (!token) return null;
  const row = get(`SELECT u.id, u.email, u.name, u.role, u.status, u.email_verified_at, u.last_login_at, s.id AS session_id, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status = 'active'`,
    sha256(token), new Date().toISOString());
  return row ? { ...row, email_verified: Boolean(row.email_verified_at) } : null;
}

export function requireUser(req, capCheck) {
  const user = currentUser(req);
  if (!user) throw unauthorized();
  if (capCheck) capCheck(user);
  return user;
}

export const activeSessions = (userId) => all('SELECT id, ip, created_at, expires_at FROM sessions WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?', userId, new Date().toISOString());
