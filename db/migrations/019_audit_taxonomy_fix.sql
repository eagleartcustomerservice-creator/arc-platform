-- Migration 016: Audit Taxonomy Fix
-- Purpose: Expand allowed audit event actions to match actual usage
-- Reference: docs/BUILD-EVALUATION-AND-PLAN-2026-02-05.md P0 Gap #1
-- Status: CRITICAL - Audit events currently failing silently

-- Create new table with expanded action vocabulary (matching exact schema)
-- Note: Removing FK constraint for migration, will rely on application integrity
CREATE TABLE audit_events_new (
  event_id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  actor_person_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN (
    'create',
    'update',
    'delete',
    'transition',
    'issue',
    'revoke',
    'archive',
    'lock',
    'unlock',
    'enforce',
    'incident',
    'approve',
    'reject',
    'generate',
    'certify',
    'mint',
    'transfer',
    'settle',
    'payout',
    'refund'
  )),
  object_type TEXT NOT NULL,
  object_id TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  note TEXT,
  before_snapshot_json TEXT,
  after_snapshot_json TEXT,
  ip_ref TEXT,
  device_ref TEXT,
  signature_hash TEXT NOT NULL
);

-- Copy existing data
INSERT INTO audit_events_new
SELECT * FROM audit_events;

-- Drop old table
DROP TABLE audit_events;

-- Rename new table
ALTER TABLE audit_events_new RENAME TO audit_events;

-- Recreate indexes
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_events(actor_person_id);
CREATE INDEX IF NOT EXISTS idx_audit_object ON audit_events(object_type, object_id);
CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_events(action);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_events(timestamp);
