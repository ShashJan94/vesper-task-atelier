// Admin-managed membership: invitations by email + role, delivered through the outbox.
import { all, get, run, tx } from '../../db/database.mjs';
import { newToken, sha256 } from '../../lib/crypto.mjs';
import { check } from '../../lib/validate.mjs';
import { conflict, notFound, unprocessable } from '../../lib/errors.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { requireCap } from '../../middleware/rbac.mjs';
import * as audit from '../audit/audit.service.mjs';
import { deliver } from '../outbox/outbox.controller.mjs';
import { INVITE_TTL_HOURS, APP_NAME, ROLES, PORT } from '../../config.mjs';
import { newId } from '../../lib/ids.mjs';

function invitationView(r) {
  const now = new Date().toISOString();
  const status = r.revoked_at ? 'revoked' : r.accepted_at ? 'accepted' : r.expires_at <= now ? 'expired' : 'pending';
  return { id: r.id, email: r.email, role: r.role, status, invited_by: r.invited_by_name, created_at: r.created_at, expires_at: r.expires_at, accepted_at: r.accepted_at };
}

export function register(router) {
  router.get('/api/invitations', {}, (ctx) => {
    requireUser(ctx.req, (u) => requireCap(u, 'members.manage'));
    const rows = all(`SELECT i.*, u.name AS invited_by_name FROM invitations i LEFT JOIN users u ON u.id = i.invited_by ORDER BY i.id DESC LIMIT 100`);
    return { data: rows.map(invitationView) };
  });

  router.post('/api/invitations', {}, async (ctx) => {
    const admin = requireUser(ctx.req, (u) => requireCap(u, 'members.manage'));
    const { email, role } = check(ctx.body, { email: { type: 'email' }, role: { type: 'enum', values: ROLES } });
    const now = new Date();
    const created = tx(() => {
      let user = get('SELECT * FROM users WHERE email = ?', email);
      if (user && user.status === 'active') throw conflict('A verified member with this email already exists.', { email: 'already registered' });
      if (user && user.status === 'suspended') throw conflict('This account is suspended. Reactivate it from the member table instead.', { email: 'suspended' });
      // supersede any pending invitations for that address
      run(`UPDATE invitations SET revoked_at = ? WHERE email = ? AND accepted_at IS NULL AND revoked_at IS NULL`, now.toISOString(), email);
      if (!user) {
        const r = run(`INSERT INTO users (email, name, role, status, created_at) VALUES (?, '', ?, 'invited', ?)`, email, role, now.toISOString());
        user = { id: Number(r.lastInsertRowid) };
      } else {
        run('UPDATE users SET role = ? WHERE id = ?', role, user.id);
      }
      const token = newToken(24);
      const expires = new Date(now.getTime() + INVITE_TTL_HOURS * 3600 * 1000).toISOString();
      run('INSERT INTO invitations (email, role, token_hash, invited_by, expires_at, created_at) VALUES (?,?,?,?,?,?)',
        email, role, sha256(token), admin.id, expires, now.toISOString());
      const link = `${process.env.PUBLIC_URL || `http://127.0.0.1:${PORT}`}/#/invite?token=${token}`;
      const body = `You have been named ${role} of ${APP_NAME} by ${admin.name || admin.email}.\n\nAccept within ${INVITE_TTL_HOURS} hours and set your password:\n${link}\n\nIf you were not expecting this, ignore this message.`;
      const letter = run('INSERT INTO outbox (to_email, subject, body, link, created_at) VALUES (?,?,?,?,?)',
        email, `Your ${APP_NAME} invitation (${role})`, body, link, now.toISOString());
      audit.log(admin.id, 'invite.created', 'invitation', user.id, { email, role }, ctx.ip);
      return { email, role, link, expires_at: expires, outbox_id: Number(letter.lastInsertRowid) };
    });
    // Try to e-mail the invitation right away; without SMTP config it stays queued in the Outbox.
    const delivery = await deliver(created.outbox_id);
    const { outbox_id: _letter, ...rest } = created;
    return { data: { ...rest, delivery } };
  });

  // Public: lets the invite page confirm who the link was issued to before the visitor sets a password.
  router.get('/api/invitations/lookup', {}, (ctx) => {
    const token = String(ctx.url.searchParams.get('token') || '');
    const inv = token.length >= 20
      ? get(`SELECT email, role, expires_at FROM invitations WHERE token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?`, sha256(token), new Date().toISOString())
      : null;
    if (!inv) throw notFound('This invitation link is invalid, already used, revoked or expired.');
    const [local, domain] = inv.email.split('@');
    return { data: { email: inv.email, masked: `${local.slice(0, 2)}•••@${domain}`, role: inv.role, expires_at: inv.expires_at } };
  });

  router.post('/api/invitations/:id/resend', {}, async (ctx) => {
    const admin = requireUser(ctx.req, (u) => requireCap(u, 'members.manage'));
    const inv = get('SELECT * FROM invitations WHERE id = ?', Number(ctx.params.id));
    if (!inv) throw notFound('Invitation not found');
    if (inv.accepted_at) throw conflict('This invitation was already accepted.');
    const issued = issueReplacement(inv, admin, ctx.ip);
    const delivery = await deliver(issued.outbox_id);
    const { outbox_id: _letter, ...rest } = issued;
    return { data: { ...rest, delivery } };
  });

  router.delete('/api/invitations/:id', {}, (ctx) => {
    const admin = requireUser(ctx.req, (u) => requireCap(u, 'members.manage'));
    const inv = get('SELECT * FROM invitations WHERE id = ?', Number(ctx.params.id));
    if (!inv) throw notFound('Invitation not found');
    if (inv.accepted_at) throw conflict('Accepted invitations cannot be revoked.');
    run('UPDATE invitations SET revoked_at = ? WHERE id = ?', new Date().toISOString(), inv.id);
    run(`UPDATE users SET status = 'invited' WHERE email = ? AND status = 'invited'`, inv.email);
    audit.log(admin.id, 'invite.revoked', 'invitation', inv.id, { email: inv.email }, ctx.ip);
    return { data: { ok: true } };
  });
}

function issueReplacement(inv, admin, ip) {
  const now = new Date();
  const token = newToken(24);
  const expires = new Date(now.getTime() + INVITE_TTL_HOURS * 3600 * 1000).toISOString();
  run('UPDATE invitations SET token_hash = ?, expires_at = ?, revoked_at = NULL WHERE id = ?', sha256(token), expires, inv.id);
  const link = `${process.env.PUBLIC_URL || `http://127.0.0.1:${PORT}`}/#/invite?token=${token}`;
  const letter = run('INSERT INTO outbox (to_email, subject, body, link, created_at) VALUES (?,?,?,?,?)',
    inv.email, `Reminder: your ${APP_NAME} invitation (${inv.role})`, `A fresh invitation link was issued by ${admin.name || admin.email}:\n${link}\n\nIt expires ${expires}.`, link, now.toISOString());
  audit.log(admin.id, 'invite.resent', 'invitation', inv.id, { email: inv.email }, ip);
  return { id: inv.id, email: inv.email, role: inv.role, link, expires_at: expires, outbox_id: Number(letter.lastInsertRowid) };
}
