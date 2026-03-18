-- Media files storage
CREATE TABLE IF NOT EXISTS media_files (
  file_id TEXT PRIMARY KEY,
  original_filename TEXT NOT NULL,
  stored_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  file_path TEXT NOT NULL,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Master asset media attachments (many-to-many)
CREATE TABLE IF NOT EXISTS master_asset_media (
  attachment_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  media_role TEXT NOT NULL CHECK(media_role IN ('primary', 'thumbnail', 'derivative', 'proof')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(file_id) REFERENCES media_files(file_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_master_asset_media_master ON master_asset_media(master_id);
CREATE INDEX IF NOT EXISTS idx_master_asset_media_file ON master_asset_media(file_id);

-- Add archive fields to master_assets if they don't exist
-- (These may already exist from earlier migrations, so we check first)

-- Check if column exists before adding (SQLite doesn't have ALTER TABLE IF NOT EXISTS)
-- We'll use a more cautious approach

-- Add content_fingerprint column (SHA-256 hash of media)
-- ALTER TABLE master_assets ADD COLUMN content_fingerprint TEXT;

-- Add fingerprint_calculated_at
-- ALTER TABLE master_assets ADD COLUMN fingerprint_calculated_at TEXT;

-- Add is_archived flag
-- ALTER TABLE master_assets ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;

-- Add archived_at timestamp
-- ALTER TABLE master_assets ADD COLUMN archived_at TEXT;

-- Note: If these columns already exist, this migration will fail
-- In that case, comment out the ALTER TABLE statements above

-- Safer approach: Try to add, ignore if exists
-- SQLite doesn't support IF NOT EXISTS for ALTER TABLE, so we'll document this

-- For now, we'll assume these columns MAY already exist from master_assets creation
-- and only add them if needed via a check in the migration runner
