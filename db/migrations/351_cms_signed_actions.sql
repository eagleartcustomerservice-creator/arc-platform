-- ─────────────────────────────────────────────────────────────────────────────
-- 351  CMS Signed Actions + Approval Requests
--
-- Purpose:
--   Governance-grade action log for CMS operations.
--   Every mutating governance action (evidence attach, incident resolve, etc.)
--   gets a signed action record. Critical actions require approval.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS cms_actions (
  id              TEXT PRIMARY KEY,           -- act_<uuid>
  action_type     TEXT NOT NULL,              -- e.g. 'evidence.link.attach.v1'
  actor_id        TEXT NOT NULL,              -- who initiated
  payload_json    TEXT NOT NULL,              -- canonical JSON of action inputs
  payload_sha256  TEXT NOT NULL,              -- SHA-256 of payload_json
  status          TEXT NOT NULL DEFAULT 'executed'
    CHECK (status IN ('executed', 'pending_approval', 'approved', 'rejected')),
  subject_type    TEXT,                       -- polymorphic subject
  subject_id      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cms_actions_type
  ON cms_actions(action_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_actions_subject
  ON cms_actions(subject_type, subject_id);

CREATE TABLE IF NOT EXISTS cms_approval_requests (
  id              TEXT PRIMARY KEY,           -- apr_<uuid>
  action_id       TEXT NOT NULL REFERENCES cms_actions(id),
  reason          TEXT NOT NULL,              -- why approval is needed
  status          TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by      TEXT,
  decided_at      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cms_approval_requests_status
  ON cms_approval_requests(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_approval_requests_action
  ON cms_approval_requests(action_id);
