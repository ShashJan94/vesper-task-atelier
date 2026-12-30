// Outbox = letters Vesper composes. With SMTP configured they are delivered immediately;
// otherwise they stay queued here until an administrator retries or copies the link.
import { all, get, run } from '../../db/database.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { requireCap } from '../../middleware/rbac.mjs';
import { deliverMail, smtpConfig } from '../../lib/mailer.mjs';
import { notFound } from '../../lib/errors.mjs';
import * as audit from '../audit/audit.service.mjs';

export const MAIL_FIELDS = 'id, to_email, subject, body, link, created_at, delivery_status, delivery_error, sent_at';

export async function deliver(outboxId) {
  const row = get('SELECT id, to_email, subject, body FROM outbox WHERE id = ?', outboxId);
  if (!row) return null;
  const result = await deliverMail({ to: row.to_email, subject: row.subject, text: row.body });
  run('UPDATE outbox SET delivery_status = ?, delivery_error = ?, sent_at = ? WHERE id = ?',
    result.status, result.error || null, result.status === 'sent' ? new Date().toISOString() : null, outboxId);
  return { id: outboxId, to: row.to_email, ...result };
}

export const smtpReady = () => Boolean(smtpConfig());

export function register(router) {
  router.get('/api/outbox', {}, (ctx) => {
    requireUser(ctx.req, (u) => requireCap(u, 'outbox.read'));
    return {
      data: all(`SELECT ${MAIL_FIELDS} FROM outbox ORDER BY id DESC LIMIT 50`),
      meta: { smtp_configured: smtpReady() },
    };
  });

  router.post('/api/outbox/:id/deliver', {}, async (ctx) => {
    const admin = requireUser(ctx.req, (u) => requireCap(u, 'outbox.read'));
    const row = get('SELECT id FROM outbox WHERE id = ?', Number(ctx.params.id));
    if (!row) throw notFound('Letter not found');
    const result = await deliver(row.id);
    audit.log(admin.id, `outbox.delivery_${result.status}`, 'outbox', row.id, { to: result.to }, ctx.ip);
    return { data: result };
  });
}
