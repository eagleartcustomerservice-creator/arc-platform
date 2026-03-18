-- Migration 305: Estimate & Recurring Enhancements
-- estimate_versions, estimate_followups, recurring_failures

CREATE TABLE IF NOT EXISTS estimate_versions (
  version_id   TEXT PRIMARY KEY,
  estimate_id  TEXT NOT NULL,
  version_num  INTEGER NOT NULL DEFAULT 1,
  snapshot     TEXT NOT NULL,
  created_by   TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_estimate_versions_estimate
  ON estimate_versions(estimate_id, version_num DESC);

CREATE TABLE IF NOT EXISTS estimate_followups (
  followup_id  TEXT PRIMARY KEY,
  estimate_id  TEXT NOT NULL,
  action_type  TEXT NOT NULL CHECK (action_type IN ('call','email','meeting','other')),
  due_date     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','cancelled')),
  notes        TEXT,
  completed_at TEXT,
  assigned_to  TEXT NOT NULL,
  created_by   TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_estimate_followups_estimate
  ON estimate_followups(estimate_id);
CREATE INDEX IF NOT EXISTS idx_estimate_followups_status
  ON estimate_followups(status, due_date);

CREATE TABLE IF NOT EXISTS recurring_failures (
  failure_id   TEXT PRIMARY KEY,
  schedule_id  TEXT NOT NULL,
  error_message TEXT NOT NULL,
  error_code   TEXT,
  retried      INTEGER NOT NULL DEFAULT 0,
  retried_at   TEXT,
  retry_result TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_recurring_failures_schedule
  ON recurring_failures(schedule_id, created_at DESC);
