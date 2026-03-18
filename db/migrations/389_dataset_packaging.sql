-- 389_dataset_packaging.sql
-- Dataset packaging engine: curate verified assets into licensable datasets
-- for AI training, research, and enterprise consumption.

-- ── Dataset catalog ──
CREATE TABLE IF NOT EXISTS datasets (
  dataset_id          TEXT PRIMARY KEY,
  creator_person_id   TEXT NOT NULL,
  name                TEXT NOT NULL,
  description         TEXT,
  classification      TEXT NOT NULL DEFAULT 'general' CHECK (classification IN (
    'general', 'fine_art', 'photography', 'illustration', 'mixed_media', 'archival'
  )),
  privacy_level       TEXT NOT NULL DEFAULT 'internal' CHECK (privacy_level IN (
    'public', 'licensed', 'internal', 'restricted'
  )),
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN (
    'draft', 'curating', 'verified', 'published', 'archived', 'revoked'
  )),
  asset_count         INTEGER NOT NULL DEFAULT 0,
  total_size_bytes    INTEGER NOT NULL DEFAULT 0,
  version             INTEGER NOT NULL DEFAULT 1,
  metadata_json       TEXT NOT NULL DEFAULT '{}',
  integrity_hash      TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_datasets_creator ON datasets(creator_person_id);
CREATE INDEX IF NOT EXISTS idx_datasets_status ON datasets(status);
CREATE INDEX IF NOT EXISTS idx_datasets_classification ON datasets(classification);

-- ── Dataset contents: which assets belong to which dataset ──
CREATE TABLE IF NOT EXISTS dataset_contents (
  entry_id            TEXT PRIMARY KEY,
  dataset_id          TEXT NOT NULL,
  master_asset_id     TEXT NOT NULL,
  derivative_id       TEXT,
  include_metadata    INTEGER NOT NULL DEFAULT 1,
  include_fingerprint INTEGER NOT NULL DEFAULT 1,
  license_tier        TEXT NOT NULL DEFAULT 'standard' CHECK (license_tier IN (
    'preview', 'standard', 'commercial', 'exclusive'
  )),
  added_at            TEXT NOT NULL DEFAULT (datetime('now')),
  added_by            TEXT,
  FOREIGN KEY(dataset_id) REFERENCES datasets(dataset_id) ON DELETE CASCADE,
  UNIQUE(dataset_id, master_asset_id)
);

CREATE INDEX IF NOT EXISTS idx_dataset_contents_dataset ON dataset_contents(dataset_id);
CREATE INDEX IF NOT EXISTS idx_dataset_contents_asset ON dataset_contents(master_asset_id);

-- ── Dataset access grants: who can access which dataset ──
CREATE TABLE IF NOT EXISTS dataset_access_grants (
  grant_id            TEXT PRIMARY KEY,
  dataset_id          TEXT NOT NULL,
  grantee_person_id   TEXT NOT NULL,
  access_level        TEXT NOT NULL DEFAULT 'read' CHECK (access_level IN (
    'read', 'download', 'train', 'commercial'
  )),
  granted_by          TEXT NOT NULL,
  license_ref         TEXT,
  expires_at          TEXT,
  granted_at          TEXT NOT NULL DEFAULT (datetime('now')),
  revoked_at          TEXT,
  FOREIGN KEY(dataset_id) REFERENCES datasets(dataset_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_dataset_grants_dataset ON dataset_access_grants(dataset_id);
CREATE INDEX IF NOT EXISTS idx_dataset_grants_grantee ON dataset_access_grants(grantee_person_id);

-- ── Dataset access log: audit trail of all access ──
CREATE TABLE IF NOT EXISTS dataset_access_log (
  log_id              TEXT PRIMARY KEY,
  dataset_id          TEXT NOT NULL,
  accessor_person_id  TEXT NOT NULL,
  access_type         TEXT NOT NULL CHECK (access_type IN (
    'view', 'download', 'train', 'export', 'api_query'
  )),
  asset_count         INTEGER,
  ip_hash             TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(dataset_id) REFERENCES datasets(dataset_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_dataset_access_log_dataset ON dataset_access_log(dataset_id, created_at);
