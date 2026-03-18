PRAGMA foreign_keys = ON;

-- =============================================================================
-- MEDIA FILES: OBJECT STORAGE SEMANTICS + IMMUTABILITY + LINEAGE
-- =============================================================================

ALTER TABLE media_files ADD COLUMN storage_provider TEXT NOT NULL DEFAULT 'filesystem';
ALTER TABLE media_files ADD COLUMN bucket_name TEXT NOT NULL DEFAULT 'local';
ALTER TABLE media_files ADD COLUMN object_key TEXT;
ALTER TABLE media_files ADD COLUMN storage_etag TEXT;
ALTER TABLE media_files ADD COLUMN content_hash_sha256 TEXT;
ALTER TABLE media_files ADD COLUMN content_hash_sha512 TEXT;
ALTER TABLE media_files ADD COLUMN source_file_id TEXT;
ALTER TABLE media_files ADD COLUMN derivative_kind TEXT;
ALTER TABLE media_files ADD COLUMN is_immutable INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media_files ADD COLUMN retention_mode TEXT NOT NULL DEFAULT 'mutable';
ALTER TABLE media_files ADD COLUMN is_deprecated INTEGER NOT NULL DEFAULT 0;
ALTER TABLE media_files ADD COLUMN deprecated_at TEXT;
ALTER TABLE media_files ADD COLUMN deprecated_by_file_id TEXT;
ALTER TABLE media_files ADD COLUMN deprecation_reason TEXT;
ALTER TABLE media_files ADD COLUMN last_verified_at TEXT;

-- Backfill basic object locator for legacy rows where possible.
UPDATE media_files
SET object_key = 'legacy/' || stored_filename
WHERE object_key IS NULL
  AND stored_filename IS NOT NULL
  AND length(trim(stored_filename)) > 0;

CREATE INDEX IF NOT EXISTS idx_media_files_hash_sha256 ON media_files(content_hash_sha256);
CREATE INDEX IF NOT EXISTS idx_media_files_source_file ON media_files(source_file_id);
CREATE INDEX IF NOT EXISTS idx_media_files_deprecated ON media_files(is_deprecated);
CREATE INDEX IF NOT EXISTS idx_media_files_retention_mode ON media_files(retention_mode);
CREATE INDEX IF NOT EXISTS idx_media_files_derivative_kind ON media_files(derivative_kind);
CREATE UNIQUE INDEX IF NOT EXISTS idx_media_files_object_locator
  ON media_files(storage_provider, bucket_name, object_key)
  WHERE object_key IS NOT NULL;

-- =============================================================================
-- MASTER ARCHIVE STATE: FINGERPRINT + LOCK STATUS
-- =============================================================================

CREATE TABLE IF NOT EXISTS master_asset_archive_state (
  master_id TEXT PRIMARY KEY,
  content_fingerprint TEXT NOT NULL,
  fingerprint_calculated_at TEXT NOT NULL,
  fingerprint_source_file_id TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  archive_notes TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_archive_state_archived ON master_asset_archive_state(is_archived, archived_at);
CREATE INDEX IF NOT EXISTS idx_archive_state_fingerprint ON master_asset_archive_state(content_fingerprint);
