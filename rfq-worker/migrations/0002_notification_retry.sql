-- Phase 3D: notification lease/retry tracking for dedicated eden-rfq-intake D1.
-- No customer data is changed. Apply once after 0001_create_rfqs.sql.
ALTER TABLE rfqs ADD COLUMN notification_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE rfqs ADD COLUMN notification_claimed_until TEXT;
ALTER TABLE rfqs ADD COLUMN notification_next_attempt_at TEXT;
CREATE INDEX IF NOT EXISTS idx_rfqs_notification_retry
  ON rfqs(notification_status, notification_next_attempt_at, notification_claimed_until);
