-- Migration 059: GDPR Erasure Log
-- Purpose: Track GDPR Article 17 "Right to Erasure" requests
-- Each erasure is logged with affected tables and completion status.

CREATE TABLE IF NOT EXISTS gdpr_erasure_log (
  erasure_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  requested_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','processing','completed','failed')),
  tables_affected TEXT NOT NULL DEFAULT '[]',   -- JSON array of table names touched
  rows_affected INTEGER NOT NULL DEFAULT 0,
  error_details TEXT,
  performed_by TEXT NOT NULL                    -- admin actor who executed
);

CREATE INDEX IF NOT EXISTS idx_gdpr_erasure_person ON gdpr_erasure_log(person_id);
CREATE INDEX IF NOT EXISTS idx_gdpr_erasure_status ON gdpr_erasure_log(status);
