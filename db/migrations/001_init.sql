--PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Master assets (minimal v1 persistence)
CREATE TABLE IF NOT EXISTS master_assets (
  master_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  creator_person_id TEXT NOT NULL,
  era_id TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('captured','mastered','activated','distributed','archived')),
  lifecycle_phase TEXT NOT NULL CHECK(lifecycle_phase IN ('active_circulation','restricted_circulation','dormant','archived','historical_anchor')),
  fingerprint_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Append-only audit log (non-repudiation)
CREATE TABLE IF NOT EXISTS audit_events (
  event_id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  actor_person_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('create','update','transition','issue','revoke','archive','lock','unlock','enforce','incident')),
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

CREATE INDEX IF NOT EXISTS idx_audit_object ON audit_events(object_type, object_id);
CREATE INDEX IF NOT EXISTS idx_audit_time ON audit_events(timestamp);
