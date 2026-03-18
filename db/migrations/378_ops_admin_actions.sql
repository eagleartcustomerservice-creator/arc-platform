-- ─────────────────────────────────────────────────────────────────────────────
-- 378  Ops Admin Actions + Approval Requests
--
-- Purpose:
--   Governance-grade action log for ops scope mutations.
--   Every governed scope action (unfreeze, state change) gets an action record.
--   Production-scope mutations require approval before execution.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS ops_admin_actions (
  id              TEXT PRIMARY KEY,           -- oaa_<uuid>
  action_type     TEXT NOT NULL,              -- e.g. 'transport.binding.unfreeze.v1'
  actor_id        TEXT NOT NULL,              -- who initiated
  canonical_json  TEXT NOT NULL,              -- canonical JSON of action inputs
  canonical_sha256 TEXT NOT NULL,             -- SHA-256 of canonical_json
  status          TEXT NOT NULL DEFAULT 'prepared'
    CHECK (status IN ('prepared', 'executed', 'pending_approval', 'approved', 'rejected', 'expired')),
  subject_type    TEXT,                       -- polymorphic: 'scope_printer', 'scope_queue'
  subject_id      TEXT,
  result_json     TEXT,                       -- executor result after execution
  expires_at      TEXT,                       -- TTL for prepared actions (5 min)
  executed_at     TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ops_admin_actions_type
  ON ops_admin_actions(action_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_admin_actions_status
  ON ops_admin_actions(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_admin_actions_subject
  ON ops_admin_actions(subject_type, subject_id);

CREATE TABLE IF NOT EXISTS ops_approval_requests (
  id              TEXT PRIMARY KEY,           -- oar_<uuid>
  action_id       TEXT NOT NULL REFERENCES ops_admin_actions(id),
  reason          TEXT NOT NULL,              -- why approval is needed
  status          TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by      TEXT,
  decided_at      TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ops_approval_requests_status
  ON ops_approval_requests(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_approval_requests_action
  ON ops_approval_requests(action_id);
