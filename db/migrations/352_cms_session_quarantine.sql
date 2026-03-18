-- ─────────────────────────────────────────────────────────────────────────────
-- 352  CMS Session Quarantine
--
-- Purpose:
--   Adds quarantine overlay columns to cms_sessions.
--   Quarantine is orthogonal to session status — a session can be
--   'rendering' and quarantined simultaneously (e.g., critical drift detected).
--   Unquarantine requires an approved cms_approval_requests row.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE cms_sessions ADD COLUMN quarantine_status TEXT
  CHECK (quarantine_status IS NULL OR quarantine_status IN ('quarantined', 'cleared'));

ALTER TABLE cms_sessions ADD COLUMN quarantine_reason TEXT;

ALTER TABLE cms_sessions ADD COLUMN quarantine_incident_id TEXT;

ALTER TABLE cms_sessions ADD COLUMN quarantine_approval_request_id TEXT;

ALTER TABLE cms_sessions ADD COLUMN quarantined_at TEXT;

ALTER TABLE cms_sessions ADD COLUMN quarantined_by TEXT;

CREATE INDEX IF NOT EXISTS idx_cms_sessions_quarantine
  ON cms_sessions(quarantine_status)
  WHERE quarantine_status IS NOT NULL;
