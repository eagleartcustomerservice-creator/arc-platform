-- Add 'approved_waiting' status to cms_actions for cooling-off delay support
-- SQLite requires table recreation to alter CHECK constraints

CREATE TABLE IF NOT EXISTS cms_actions_new (
  id              TEXT PRIMARY KEY,
  action_type     TEXT NOT NULL,
  actor_id        TEXT NOT NULL,
  payload_json    TEXT NOT NULL,
  payload_sha256  TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'executed'
    CHECK (status IN ('executed', 'pending_approval', 'approved', 'rejected', 'approved_waiting')),
  subject_type    TEXT,
  subject_id      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO cms_actions_new SELECT * FROM cms_actions;

DROP TABLE cms_actions;
ALTER TABLE cms_actions_new RENAME TO cms_actions;

CREATE INDEX IF NOT EXISTS idx_cms_actions_type
  ON cms_actions(action_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_actions_subject
  ON cms_actions(subject_type, subject_id);
