-- Migration 084: Master asset locking, versioning, and color transform audit
-- Implements the Chroma Print Spec governance anchor:
--   Once locked: no edits, only new versions. Every version is hash-addressed.

PRAGMA foreign_keys = ON;

-- ── 1. Add lock fields to master_assets ──────────────────────────────────
ALTER TABLE master_assets ADD COLUMN is_locked INTEGER NOT NULL DEFAULT 0;
ALTER TABLE master_assets ADD COLUMN locked_at TEXT;
ALTER TABLE master_assets ADD COLUMN locked_by TEXT;             -- person_id of operator
ALTER TABLE master_assets ADD COLUMN lock_reason TEXT;
ALTER TABLE master_assets ADD COLUMN current_master_version TEXT; -- e.g. "v001"
ALTER TABLE master_assets ADD COLUMN policy_snapshot_hash TEXT;  -- SHA-256 of policy at lock time
ALTER TABLE master_assets ADD COLUMN icc_profile_name TEXT;
ALTER TABLE master_assets ADD COLUMN pixel_width INTEGER;
ALTER TABLE master_assets ADD COLUMN pixel_height INTEGER;
ALTER TABLE master_assets ADD COLUMN bit_depth INTEGER;
ALTER TABLE master_assets ADD COLUMN file_format TEXT;           -- 'tiff', 'psd', etc.
ALTER TABLE master_assets ADD COLUMN spec_validation_status TEXT CHECK(
  spec_validation_status IN ('pending', 'pass', 'conditional_pass', 'fail', 'remediation_queued')
);
ALTER TABLE master_assets ADD COLUMN spec_validated_at TEXT;

-- ── 2. Master asset versions (immutable version history) ──────────────────
CREATE TABLE IF NOT EXISTS master_asset_versions (
  version_id        TEXT PRIMARY KEY,
  master_id         TEXT NOT NULL,
  version_number    TEXT NOT NULL,          -- "v001", "v002", …
  sha256_hash       TEXT NOT NULL,          -- binary content hash of locked master TIFF
  icc_profile_name  TEXT NOT NULL,          -- e.g. "Adobe RGB (1998)"
  icc_profile_hash  TEXT,                   -- SHA-256 of embedded ICC bytes
  pixel_width       INTEGER NOT NULL,
  pixel_height      INTEGER NOT NULL,
  bit_depth         INTEGER NOT NULL,       -- 8 or 16
  file_size_bytes   INTEGER,
  file_path         TEXT NOT NULL,          -- storage path of locked master file
  policy_snapshot_hash TEXT NOT NULL,       -- SHA-256 hash of policy_id + policy contents at lock time
  policy_id         TEXT NOT NULL DEFAULT 'print_policy_v1',
  operator_id       TEXT NOT NULL,          -- person who approved the lock
  locked_at         TEXT NOT NULL DEFAULT (datetime('now')),
  notes             TEXT,

  UNIQUE(master_id, version_number),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mav_master ON master_asset_versions(master_id);
CREATE INDEX IF NOT EXISTS idx_mav_hash ON master_asset_versions(sha256_hash);

-- ── 3. Spec validation results (per-file validation gate) ─────────────────
CREATE TABLE IF NOT EXISTS spec_validation_results (
  validation_id     TEXT PRIMARY KEY,
  file_id           TEXT,                   -- asset_files.file_id (nullable: pre-upload validation)
  master_id         TEXT,
  session_id        TEXT,
  overall_status    TEXT NOT NULL CHECK(overall_status IN ('PASS', 'CONDITIONAL_PASS', 'FAIL')),

  -- Profile
  icc_profile_name  TEXT,
  profile_status    TEXT,                   -- 'adobe_rgb_1998', 'srgb', 'prophoto_rgb', etc.
  profile_validation_status TEXT,

  -- Resolution
  pixel_width       INTEGER,
  pixel_height      INTEGER,
  effective_ppi     INTEGER,
  ppi_status        TEXT,
  print_width_in    REAL,
  print_height_in   REAL,

  -- Bit depth
  bit_depth         INTEGER,
  bit_depth_status  TEXT,

  -- Geometry
  border_preset     TEXT,
  geometry_status   TEXT,

  -- Issues (JSON array of ValidationIssue objects)
  issues_json       TEXT NOT NULL DEFAULT '[]',

  -- Flags
  can_be_locked     INTEGER NOT NULL DEFAULT 0,
  requires_operator_approval INTEGER NOT NULL DEFAULT 0,
  must_remediate    INTEGER NOT NULL DEFAULT 0,

  -- Meta
  validator_version TEXT NOT NULL DEFAULT '1.0.0',
  validated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  validated_by      TEXT,                   -- person_id or 'system'

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_svr_master ON spec_validation_results(master_id);
CREATE INDEX IF NOT EXISTS idx_svr_file ON spec_validation_results(file_id);
CREATE INDEX IF NOT EXISTS idx_svr_status ON spec_validation_results(overall_status);

-- ── 4. Remediation queue ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS remediation_queue (
  remediation_id    TEXT PRIMARY KEY,
  validation_id     TEXT NOT NULL,
  master_id         TEXT,
  file_id           TEXT,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK(
    status IN ('pending', 'in_review', 'resolved', 'operator_override', 'rejected')
  ),
  failure_classes   TEXT NOT NULL DEFAULT '[]',  -- JSON array of FailureClass
  proposed_fix      TEXT,                         -- system-suggested action
  operator_notes    TEXT,
  assigned_to       TEXT,                         -- person_id
  resolved_at       TEXT,
  resolved_by       TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(validation_id) REFERENCES spec_validation_results(validation_id) ON DELETE CASCADE,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_remediation_status ON remediation_queue(status);
CREATE INDEX IF NOT EXISTS idx_remediation_master ON remediation_queue(master_id);

-- ── 5. Color transform events (audit trail for ICC conversions) ───────────
CREATE TABLE IF NOT EXISTS color_transform_events (
  transform_id      TEXT PRIMARY KEY,
  master_id         TEXT NOT NULL,
  file_id           TEXT,
  from_profile      TEXT NOT NULL,          -- e.g. "sRGB IEC61966-2.1"
  to_profile        TEXT NOT NULL,          -- e.g. "Adobe RGB (1998)"
  rendering_intent  TEXT NOT NULL DEFAULT 'relative_colorimetric' CHECK(
    rendering_intent IN ('relative_colorimetric', 'perceptual', 'saturation', 'absolute_colorimetric')
  ),
  black_point_compensation INTEGER NOT NULL DEFAULT 1,
  transform_tool    TEXT,                   -- e.g. "ImageMagick 7.1", "sharp 0.33"
  operator_id       TEXT,                   -- person_id (null = automated)
  transform_reason  TEXT,
  policy_id         TEXT NOT NULL DEFAULT 'print_policy_v1',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cte_master ON color_transform_events(master_id);

-- ── 6. Policy snapshots table ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS policy_snapshots (
  snapshot_id       TEXT PRIMARY KEY,
  policy_id         TEXT NOT NULL,
  policy_version    INTEGER NOT NULL,
  snapshot_hash     TEXT NOT NULL UNIQUE,   -- SHA-256 of YAML content
  yaml_content      TEXT NOT NULL,
  is_active         INTEGER NOT NULL DEFAULT 1,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  created_by        TEXT                    -- person_id
);

CREATE INDEX IF NOT EXISTS idx_policy_snapshots_id ON policy_snapshots(policy_id, policy_version);
