// Outbox = the messages Vesper would send. In this prototype the admin reads them here
// (delivery adapter for SMTP is a deferred requirement, see docs/traceability.yaml).
import { all } from '../../db/database.mjs';
import { requireUser } from '../../middleware/auth.mjs';
import { requireCap } from '../../middleware/rbac.mjs';

export function register(router) {
  router.get('/api/outbox', {}, (ctx) => {
    requireUser(ctx.req, (u) => requireCap(u, 'outbox.read'));
    return { data: all('SELECT id, to_email, subject, body, link, created_at FROM outbox ORDER BY id DESC LIMIT 50') };
  });
}
