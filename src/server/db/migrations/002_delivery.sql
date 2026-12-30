-- 002: outbox delivery tracking (SMTP transport, see lib/mailer.mjs)
ALTER TABLE outbox ADD COLUMN delivery_status TEXT NOT NULL DEFAULT 'queued';
ALTER TABLE outbox ADD COLUMN delivery_error TEXT;
ALTER TABLE outbox ADD COLUMN sent_at TEXT;
