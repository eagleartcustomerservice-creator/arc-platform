PRAGMA foreign_keys = ON;

-- Add lifecycle transition timestamps to master_assets
ALTER TABLE master_assets ADD COLUMN activated_at TEXT;
ALTER TABLE master_assets ADD COLUMN activated_by_person_id TEXT;
ALTER TABLE master_assets ADD COLUMN distributed_at TEXT;
ALTER TABLE master_assets ADD COLUMN distributed_by_person_id TEXT;
ALTER TABLE master_assets ADD COLUMN archived_at TEXT;
ALTER TABLE master_assets ADD COLUMN archived_by_person_id TEXT;
ALTER TABLE master_assets ADD COLUMN archive_reason TEXT;

-- Add foreign keys for lifecycle actors
-- Note: SQLite doesn't support adding FK constraints to existing tables via ALTER
-- These are logical constraints enforced in application code

-- Lifecycle transition log for detailed audit trail
CREATE TABLE IF NOT EXISTS lifecycle_transitions (
  transition_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  from_state TEXT NOT NULL,
  to_state TEXT NOT NULL,
  actor_person_id TEXT NOT NULL,
  transition_reason TEXT,
  transition_metadata JSON,
  created_at TEXT NOT NULL,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(actor_person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_lifecycle_master ON lifecycle_transitions(master_id);
CREATE INDEX IF NOT EXISTS idx_lifecycle_state ON lifecycle_transitions(to_state);
CREATE INDEX IF NOT EXISTS idx_lifecycle_created ON lifecycle_transitions(created_at);
