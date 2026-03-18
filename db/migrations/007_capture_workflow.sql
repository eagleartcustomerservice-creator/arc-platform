-- Migration 007: Capture workflow and content-addressed file storage
-- Sprint 1: Optical capture workflow with immutable lineage

-- Capture sessions with detailed tracking
CREATE TABLE IF NOT EXISTS capture_sessions_v2 (
  session_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  photographer_person_id TEXT NOT NULL,
  session_type TEXT NOT NULL CHECK(session_type IN ('museum_grade','standard','quick_scan')),
  equipment_manifest TEXT, -- JSON: Camera, lens, lighting setup
  color_calibration_id TEXT,
  raw_file_count INTEGER DEFAULT 0,
  processed_file_count INTEGER DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('setup','capturing','processing','qc','approved','rejected')),
  started_at TEXT NOT NULL,
  completed_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(photographer_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_capture_sessions_master ON capture_sessions_v2(master_id);
CREATE INDEX IF NOT EXISTS idx_capture_sessions_status ON capture_sessions_v2(status);
CREATE INDEX IF NOT EXISTS idx_capture_sessions_photographer ON capture_sessions_v2(photographer_person_id);

-- File attachments with content-addressed storage and immutable lineage
CREATE TABLE IF NOT EXISTS asset_files (
  file_id TEXT PRIMARY KEY,
  parent_file_id TEXT, -- Lineage: raw → master → derivatives
  master_id TEXT NOT NULL,
  session_id TEXT, -- Link to capture session
  file_role TEXT NOT NULL CHECK(file_role IN ('raw_source','tiff_master','jpeg_preview','thumbnail','proof','metadata_sidecar')),
  file_path TEXT NOT NULL,
  file_size_bytes INTEGER,
  resolution TEXT, -- e.g., "6000x4000"
  color_profile TEXT, -- e.g., "Adobe RGB (1998)"
  content_hash_sha256 TEXT NOT NULL,
  content_hash_sha512 TEXT,
  is_deprecated BOOLEAN DEFAULT 0,
  deprecated_by_file_id TEXT,
  deprecated_at TEXT,
  uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(session_id) REFERENCES capture_sessions_v2(session_id) ON DELETE SET NULL,
  FOREIGN KEY(parent_file_id) REFERENCES asset_files(file_id),
  FOREIGN KEY(deprecated_by_file_id) REFERENCES asset_files(file_id)
);

CREATE INDEX IF NOT EXISTS idx_asset_files_master ON asset_files(master_id);
CREATE INDEX IF NOT EXISTS idx_asset_files_session ON asset_files(session_id);
CREATE INDEX IF NOT EXISTS idx_asset_files_role ON asset_files(file_role);
CREATE INDEX IF NOT EXISTS idx_asset_files_hash ON asset_files(content_hash_sha256);
CREATE INDEX IF NOT EXISTS idx_asset_files_parent ON asset_files(parent_file_id);
CREATE INDEX IF NOT EXISTS idx_asset_files_deprecated ON asset_files(is_deprecated) WHERE is_deprecated = 0;

-- Quality control checkpoints
CREATE TABLE IF NOT EXISTS qc_checkpoints (
  checkpoint_id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  inspector_person_id TEXT NOT NULL,
  checkpoint_type TEXT NOT NULL CHECK(checkpoint_type IN ('color_accuracy','sharpness','exposure','alignment','resolution','grain')),
  passed BOOLEAN NOT NULL,
  score REAL, -- 0-100
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(session_id) REFERENCES capture_sessions_v2(session_id) ON DELETE CASCADE,
  FOREIGN KEY(inspector_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_qc_checkpoints_session ON qc_checkpoints(session_id);
CREATE INDEX IF NOT EXISTS idx_qc_checkpoints_type ON qc_checkpoints(checkpoint_type);
CREATE INDEX IF NOT EXISTS idx_qc_checkpoints_passed ON qc_checkpoints(passed);
