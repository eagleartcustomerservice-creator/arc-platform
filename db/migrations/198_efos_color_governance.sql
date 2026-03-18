-- ─────────────────────────────────────────────────────────────────────────────
-- 198  EFOS Color Governance System
--
--      Implements the full governed, auditable, locked color pipeline:
--
--        efos_color_policies      — governance lockbox (allowed spaces, intents,
--                                   BPC rules, drift thresholds)
--        efos_icc_profiles        — approved ICC profile registry (hash + metadata)
--        efos_icc_bundles         — signed profile packs for printer/media combos
--        efos_transform_specs     — versioned + hashed TransformSpec v1
--                                   (single source of truth for every color job)
--        efos_qa_runs             — spectrophotometer measurement evidence
--        efos_drift_state         — per-device/media rolling drift monitoring
--
--      Extends:
--        efos_print_jobs          — transform_spec_id, color_manifest_sha256,
--                                   color_policy_id
--
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Color Policy ─────────────────────────────────────────────────────────────
-- Governance lockbox: defines what source spaces, intents, and BPC rules are
-- permitted. Activated policies are immutable (policy_hash locks all fields).
CREATE TABLE IF NOT EXISTS efos_color_policies (
  policy_id                    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  version                      INTEGER NOT NULL DEFAULT 1,
  label                        TEXT NOT NULL,
  description                  TEXT,

  -- Allowed source color spaces (JSON array of strings)
  -- Valid values: "sRGB", "AdobeRGB1998", "ProPhotoRGB"
  allowed_source_spaces_json   TEXT NOT NULL DEFAULT '["sRGB","AdobeRGB1998","ProPhotoRGB"]',

  -- Default rendering intent
  default_intent               TEXT NOT NULL DEFAULT 'relative_colorimetric'
    CHECK(default_intent IN ('perceptual','relative_colorimetric','absolute_colorimetric','saturation')),

  -- Default Black Point Compensation
  default_bpc                  INTEGER NOT NULL DEFAULT 1 CHECK(default_bpc IN (0,1)),

  -- Allowed intents (JSON array) — limits operator choices
  allowed_intents_json         TEXT NOT NULL DEFAULT '["relative_colorimetric","absolute_colorimetric"]',

  -- Whether saturation intent is allowed (fine art: usually no)
  allow_saturation_intent      INTEGER NOT NULL DEFAULT 0 CHECK(allow_saturation_intent IN (0,1)),

  -- Whether untagged input files are accepted (default: deny)
  allow_untagged_source        INTEGER NOT NULL DEFAULT 0 CHECK(allow_untagged_source IN (0,1)),
  default_untagged_source_space TEXT CHECK(default_untagged_source_space IN ('sRGB','AdobeRGB1998','ProPhotoRGB')),

  -- Profile recalibration triggers
  max_prints_per_profile       INTEGER,    -- NULL = no print-count limit
  max_profile_age_days         INTEGER,    -- NULL = no calendar expiry

  -- QA / drift thresholds (ΔE00)
  drift_warning_delta_e        REAL NOT NULL DEFAULT 2.0,
  drift_critical_delta_e       REAL NOT NULL DEFAULT 4.0,
  auto_block_on_drift_critical INTEGER NOT NULL DEFAULT 1 CHECK(auto_block_on_drift_critical IN (0,1)),

  -- Chromatic adaptation method (Bradford is standard)
  adaptation                   TEXT NOT NULL DEFAULT 'Bradford',

  -- Preferred CMM engine identifier
  cmm_engine                   TEXT NOT NULL DEFAULT 'littlecms_v2',

  -- Lifecycle
  status                       TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','active','retired')),
  policy_hash                  TEXT,       -- SHA-256 of canonical JSON (set on activation)
  activated_at                 TEXT,
  retired_at                   TEXT,
  created_by                   TEXT,
  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_cp_status
  ON efos_color_policies(status);

-- ── ICC Profile Registry ─────────────────────────────────────────────────────
-- Registry of approved ICC profiles. Each row is an approved, immutable
-- profile. profile_sha256 is the fingerprint; only approved profiles may
-- be referenced in TransformSpecs.
CREATE TABLE IF NOT EXISTS efos_icc_profiles (
  profile_id                   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  label                        TEXT NOT NULL,

  -- Profile fingerprint (SHA-256 of raw ICC bytes)
  profile_sha256               TEXT NOT NULL UNIQUE,

  -- ICC profile metadata (extracted at registration time)
  profile_class                TEXT NOT NULL
    CHECK(profile_class IN ('input','display','output','devicelink','colorspace','abstract','named')),
  color_space                  TEXT NOT NULL,  -- 'RGB', 'CMYK', 'Lab', etc.
  pcs                          TEXT,           -- Profile Connection Space: 'Lab' or 'XYZ'
  icc_version                  TEXT,           -- e.g. '4.3.0'
  description                  TEXT,           -- from ICC profile 'desc' tag

  -- Device binding (for output profiles)
  printer_family               TEXT,
  media_sku                    TEXT,
  ink_set                      TEXT,
  resolution_dpi               INTEGER,
  print_mode                   TEXT,

  -- Provenance
  source_type                  TEXT NOT NULL DEFAULT 'uploaded'
    CHECK(source_type IN ('uploaded','generated','vendor','measurement')),
  measurement_device           TEXT,
  measurement_conditions       TEXT,

  -- Recalibration policy overrides (NULL = use governing color policy)
  max_prints_before_recal      INTEGER,
  expires_at                   TEXT,           -- calendar expiry (ISO-8601)
  valid_until_recal            INTEGER NOT NULL DEFAULT 1 CHECK(valid_until_recal IN (0,1)),

  -- Profile binary (base64-encoded ICC bytes; optional — may be stored externally)
  profile_data_b64             TEXT,

  -- Approval lifecycle
  status                       TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','approved','revoked')),
  approved_by                  TEXT,
  approved_at                  TEXT,
  revoked_at                   TEXT,
  revoke_reason                TEXT,

  created_by                   TEXT,
  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_icc_status     ON efos_icc_profiles(status);
CREATE INDEX IF NOT EXISTS idx_efos_icc_class      ON efos_icc_profiles(profile_class);
-- idx_efos_icc_printer deferred to 199_efos_icc_profile_governance.sql
-- (printer_family is added via ADD COLUMN in that migration)

-- ── ICC Bundles ───────────────────────────────────────────────────────────────
-- Signed packs of related profiles (e.g., all profiles for one printer+media
-- combination). Bundles are the unit of deployment — a job references a bundle,
-- not individual profiles, for atomic version control.
CREATE TABLE IF NOT EXISTS efos_icc_bundles (
  bundle_id                    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  label                        TEXT NOT NULL,
  description                  TEXT,

  -- Profiles in this bundle (JSON array of profile_ids)
  profile_ids_json             TEXT NOT NULL DEFAULT '[]',

  -- Bundle integrity
  bundle_hash                  TEXT,  -- SHA-256 of canonical JSON of sorted profile_sha256s
  signature                    TEXT,  -- operator signature (opaque string)

  -- Lifecycle
  status                       TEXT NOT NULL DEFAULT 'draft'
    CHECK(status IN ('draft','signed','revoked')),
  signed_at                    TEXT,
  signed_by                    TEXT,
  revoked_at                   TEXT,
  revoke_reason                TEXT,

  created_by                   TEXT,
  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_bundle_status ON efos_icc_bundles(status);

-- ── Transform Specs ───────────────────────────────────────────────────────────
-- TransformSpec v1: the single immutable, versioned, hashed source of truth for
-- a color transform plan. A print job doesn't "print" — it executes a
-- TransformSpec. spec_hash locks every parameter.
CREATE TABLE IF NOT EXISTS efos_transform_specs (
  spec_id                      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  label                        TEXT NOT NULL,
  version                      INTEGER NOT NULL DEFAULT 1,

  -- Source profile
  source_profile_id            TEXT REFERENCES efos_icc_profiles(profile_id),
  source_profile_sha256        TEXT NOT NULL,

  -- Destination profile
  dest_profile_id              TEXT NOT NULL REFERENCES efos_icc_profiles(profile_id),
  dest_profile_sha256          TEXT NOT NULL,

  -- Rendering intent + BPC
  intent                       TEXT NOT NULL
    CHECK(intent IN ('perceptual','relative_colorimetric','absolute_colorimetric','saturation')),
  bpc                          INTEGER NOT NULL DEFAULT 1 CHECK(bpc IN (0,1)),

  -- Chromatic adaptation
  adaptation                   TEXT NOT NULL DEFAULT 'Bradford',

  -- CMM engine
  cmm_engine                   TEXT NOT NULL DEFAULT 'littlecms_v2',
  cmm_engine_version           TEXT NOT NULL,

  -- Screening / dithering
  dither_mode                  TEXT NOT NULL DEFAULT 'error_diffusion'
    CHECK(dither_mode IN ('none','ordered','error_diffusion','stochastic')),
  dither_seed                  INTEGER,     -- stored for reproducibility; NULL = dither_mode=none

  -- Ink limiting
  ink_limit_mode               TEXT NOT NULL DEFAULT 'standard'
    CHECK(ink_limit_mode IN ('none','standard','aggressive','custom')),
  ink_limit_params_json        TEXT,        -- only for ink_limit_mode='custom'

  -- Output resolution + halftone
  render_resolution_dpi        INTEGER NOT NULL DEFAULT 600,
  dot_pattern                  TEXT NOT NULL DEFAULT 'round',

  -- Policy binding
  policy_id                    TEXT REFERENCES efos_color_policies(policy_id),

  -- Integrity: SHA-256 of canonical JSON of all deterministic fields above
  spec_hash                    TEXT NOT NULL,

  -- Lifecycle
  status                       TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','archived','superseded')),
  superseded_by                TEXT REFERENCES efos_transform_specs(spec_id),

  created_by                   TEXT,
  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_ts_hash   ON efos_transform_specs(spec_hash);
CREATE INDEX        IF NOT EXISTS idx_efos_ts_status ON efos_transform_specs(status);
CREATE INDEX        IF NOT EXISTS idx_efos_ts_dest   ON efos_transform_specs(dest_profile_id);

-- ── QA Runs ──────────────────────────────────────────────────────────────────
-- Immutable measurement evidence from spectrophotometer runs. Stores summary
-- statistics (ΔE00 mean/P95/max) plus optional full patch data. Linked to
-- device + profile + transform spec for drift correlation.
CREATE TABLE IF NOT EXISTS efos_qa_runs (
  qa_run_id                    TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),

  -- Device + media context
  printer_device_id            TEXT NOT NULL,
  profile_id                   TEXT REFERENCES efos_icc_profiles(profile_id),
  transform_spec_id            TEXT REFERENCES efos_transform_specs(spec_id),
  media_sku                    TEXT,

  -- Measurement target
  target_type                  TEXT NOT NULL DEFAULT 'IT8'
    CHECK(target_type IN ('IT8','custom','ISO12642','TC9.18')),
  target_patch_count           INTEGER,

  -- Measurement instrument
  measurement_device           TEXT,
  measurement_conditions       TEXT,
  illuminant                   TEXT NOT NULL DEFAULT 'D50',
  observer                     TEXT NOT NULL DEFAULT '2deg',

  -- Summary results
  delta_e_formula              TEXT NOT NULL DEFAULT 'CIEDE2000'
    CHECK(delta_e_formula IN ('CIE76','CMC','CIEDE2000')),
  delta_e_mean                 REAL,
  delta_e_p95                  REAL,
  delta_e_max                  REAL,
  patches_measured             INTEGER,
  patches_pass                 INTEGER,
  patches_fail                 INTEGER,
  pass_threshold               REAL NOT NULL DEFAULT 3.0,

  -- Full patch data (JSON array; each element: {patch_id, L, a, b, dE})
  measurement_data_json        TEXT,
  measurement_sha256           TEXT,   -- SHA-256 of measurement_data_json for integrity

  -- Policy evaluation
  policy_id                    TEXT REFERENCES efos_color_policies(policy_id),
  passed_policy                INTEGER NOT NULL DEFAULT 0 CHECK(passed_policy IN (0,1)),
  policy_eval_json             TEXT,   -- detailed evaluation breakdown

  -- Lifecycle
  status                       TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','measuring','complete','failed')),
  completed_at                 TEXT,
  created_by                   TEXT,
  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_efos_qa_device  ON efos_qa_runs(printer_device_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_efos_qa_profile ON efos_qa_runs(profile_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_efos_qa_status  ON efos_qa_runs(status);

-- ── Drift State ──────────────────────────────────────────────────────────────
-- Per-device/media rolling drift monitor. One row per (printer_device_id,
-- media_sku) combination. Updated after every QA run. When drift_status
-- reaches 'blocked', print jobs for that device+media are refused until
-- recalibration clears the block.
CREATE TABLE IF NOT EXISTS efos_drift_state (
  drift_state_id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),

  -- Key: one row per device+media combination
  printer_device_id            TEXT NOT NULL,
  media_sku                    TEXT NOT NULL,
  profile_id                   TEXT REFERENCES efos_icc_profiles(profile_id),

  -- Rolling window configuration
  window_size                  INTEGER NOT NULL DEFAULT 10,
  recent_qa_run_ids_json       TEXT NOT NULL DEFAULT '[]',   -- ordered oldest→newest

  -- Computed rolling stats
  trend_slope                  REAL,       -- linear regression slope over window
  rolling_mean_delta_e         REAL,
  rolling_max_delta_e          REAL,
  last_delta_e_mean            REAL,
  last_qa_run_id               TEXT REFERENCES efos_qa_runs(qa_run_id),
  last_qa_at                   TEXT,

  -- Drift alert state
  drift_status                 TEXT NOT NULL DEFAULT 'ok'
    CHECK(drift_status IN ('ok','warning','critical','blocked')),
  last_warning_at              TEXT,
  last_critical_at             TEXT,
  blocked_at                   TEXT,
  blocked_reason               TEXT,

  -- Recalibration tracking
  cleared_at                   TEXT,
  cleared_by                   TEXT,
  prints_since_recal           INTEGER NOT NULL DEFAULT 0,
  last_recal_at                TEXT,

  created_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),

  UNIQUE(printer_device_id, media_sku)
);

CREATE INDEX IF NOT EXISTS idx_efos_drift_status  ON efos_drift_state(drift_status);
CREATE INDEX IF NOT EXISTS idx_efos_drift_device  ON efos_drift_state(printer_device_id);

-- ── Extend efos_print_jobs ───────────────────────────────────────────────────
-- Bind every print job to the exact TransformSpec that was executed, plus
-- its color manifest hash and governing policy.
ALTER TABLE efos_print_jobs ADD COLUMN transform_spec_id      TEXT REFERENCES efos_transform_specs(spec_id);
ALTER TABLE efos_print_jobs ADD COLUMN color_manifest_sha256  TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN color_policy_id        TEXT REFERENCES efos_color_policies(policy_id);

CREATE INDEX IF NOT EXISTS idx_efos_pj_transform_spec
  ON efos_print_jobs(transform_spec_id)
  WHERE transform_spec_id IS NOT NULL;
