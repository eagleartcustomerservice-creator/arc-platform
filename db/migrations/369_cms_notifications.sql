-- Cooldown notification audit + idempotency
-- Each (kind, action_id, recipient) is unique to prevent duplicate sends

CREATE TABLE IF NOT EXISTS cms_notifications (
  id                    TEXT PRIMARY KEY,
  kind                  TEXT NOT NULL
    CHECK (kind IN ('cooldown_started', 'cooldown_ready')),
  action_id             TEXT NOT NULL,
  approval_request_id   TEXT NOT NULL,
  incident_id           TEXT,
  session_id            TEXT,
  recipient             TEXT NOT NULL,
  payload_json          TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed')),
  error                 TEXT,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  sent_at               TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS uniq_cms_notifications_dedupe
  ON cms_notifications(kind, action_id, recipient);

CREATE INDEX IF NOT EXISTS idx_cms_notifications_status
  ON cms_notifications(status, created_at);
