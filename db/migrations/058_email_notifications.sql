-- Migration 058: Email Notification Infrastructure
-- Provides queued email delivery with retry, templating, and preference management.

-- User notification preferences (opt-in / opt-out per event type)
CREATE TABLE IF NOT EXISTS email_preferences (
  person_id        TEXT NOT NULL REFERENCES people(person_id) ON DELETE CASCADE,
  event_type       TEXT NOT NULL,
  channel          TEXT NOT NULL DEFAULT 'email' CHECK(channel IN ('email','sms','push','webhook')),
  enabled          INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (person_id, event_type, channel)
);

-- Outbox-style email queue for reliable delivery
CREATE TABLE IF NOT EXISTS email_queue (
  email_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  idempotency_key  TEXT UNIQUE,                                   -- prevents duplicate sends
  recipient_email  TEXT NOT NULL,
  recipient_name   TEXT,
  from_email       TEXT NOT NULL,
  from_name        TEXT,
  subject          TEXT NOT NULL,
  template         TEXT NOT NULL,                                  -- template identifier
  template_data    TEXT,                                           -- JSON payload for template
  html_body        TEXT,                                           -- rendered HTML (cached after first render)
  text_body        TEXT,                                           -- plain-text fallback

  -- Delivery state machine
  status           TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending','sending','sent','delivered','bounced','failed','cancelled'
  )),
  attempt_count    INTEGER NOT NULL DEFAULT 0,
  max_attempts     INTEGER NOT NULL DEFAULT 3,
  last_attempt_at  TEXT,
  next_retry_at    TEXT,
  error_message    TEXT,

  -- Provenance
  event_type       TEXT,                                           -- domain event that triggered this email
  event_id         TEXT,                                           -- correlation to domain_events
  person_id        TEXT,                                           -- recipient person_id (if known)
  entity_type      TEXT,                                           -- e.g. 'order','payout','certification'
  entity_id        TEXT,                                           -- e.g. order_id, payout_id

  -- Provider response
  provider         TEXT,                                           -- 'sendgrid','ses','smtp'
  provider_message_id TEXT,                                        -- external ID for tracking

  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  sent_at          TEXT
);

-- Indexes for queue processing
CREATE INDEX IF NOT EXISTS idx_email_queue_status_retry
  ON email_queue(status, next_retry_at)
  WHERE status IN ('pending','sending');

CREATE INDEX IF NOT EXISTS idx_email_queue_idempotency
  ON email_queue(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_email_queue_person
  ON email_queue(person_id, created_at DESC)
  WHERE person_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_email_queue_entity
  ON email_queue(entity_type, entity_id)
  WHERE entity_type IS NOT NULL;

-- Immutability: prevent updates on terminal states
CREATE TRIGGER IF NOT EXISTS trg_email_queue_terminal_immutable
BEFORE UPDATE ON email_queue
WHEN OLD.status IN ('delivered','bounced','cancelled')
BEGIN
  SELECT RAISE(ABORT, 'EMAIL_TERMINAL_STATE_IMMUTABLE');
END;

-- Aggregate view for monitoring
CREATE VIEW IF NOT EXISTS v_email_stats AS
SELECT
  status,
  template,
  event_type,
  COUNT(*)                                     AS total,
  AVG(attempt_count)                           AS avg_attempts,
  MIN(created_at)                              AS oldest,
  MAX(created_at)                              AS newest
FROM email_queue
GROUP BY status, template, event_type;
