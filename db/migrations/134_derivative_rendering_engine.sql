-- Migration 134: Derivative Rendering Engine
-- Tables: asset_master_facts, derivative_spec_catalog, derivative_job_queue
-- Also relaxes image_derivative CHECK constraint to support spec-catalog-driven derivative types

-- =============================================================================
-- ASSET MASTER FACTS — metadata extracted from master files post-ingest
-- =============================================================================

CREATE TABLE IF NOT EXISTS asset_master_facts (
  fact_id             TEXT PRIMARY KEY,
  master_id           TEXT NOT NULL,
  file_id             TEXT NOT NULL,

  -- Sniffed from magic bytes (file-type library)
  sniffed_mime        TEXT NOT NULL,
  sniffed_ext         TEXT NOT NULL,

  -- Decoded metadata from Sharp
  width_px            INTEGER NOT NULL,
  height_px           INTEGER NOT NULL,
  bit_depth           INTEGER,
  channels            INTEGER,
  color_space         TEXT,
  icc_profile_name    TEXT,
  has_alpha           INTEGER NOT NULL DEFAULT 0,
  is_animated         INTEGER NOT NULL DEFAULT 0,
  pixel_density_dpi   INTEGER,

  -- Computed
  total_pixels        INTEGER NOT NULL,
  estimated_decode_mb REAL,

  -- Format policy classification
  format_class        TEXT NOT NULL CHECK(format_class IN (
    'derivative_eligible',
    'archive_only',
    'unsupported'
  )),

  -- Safety checks
  decode_safe         INTEGER NOT NULL DEFAULT 1,
  decode_error        TEXT,

  -- EXIF summary (JSON blob, nullable)
  exif_json           TEXT,

  -- Status
  analyze_status      TEXT NOT NULL DEFAULT 'pending' CHECK(analyze_status IN (
    'pending', 'complete', 'failed', 'skipped'
  )),
  analyzed_at         TEXT,
  analyze_error       TEXT,

  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY (file_id) REFERENCES media_files(file_id),
  UNIQUE(master_id)
);

CREATE INDEX IF NOT EXISTS idx_amf_master ON asset_master_facts(master_id);
CREATE INDEX IF NOT EXISTS idx_amf_format_class ON asset_master_facts(format_class);
CREATE INDEX IF NOT EXISTS idx_amf_analyze_status ON asset_master_facts(analyze_status);

-- =============================================================================
-- DERIVATIVE SPEC CATALOG — policy-driven derivative specifications
-- =============================================================================

CREATE TABLE IF NOT EXISTS derivative_spec_catalog (
  spec_key            TEXT PRIMARY KEY,
  spec_version        INTEGER NOT NULL DEFAULT 1,
  display_name        TEXT NOT NULL,
  description         TEXT,
  family              TEXT NOT NULL CHECK(family IN (
    'marketplace', 'proofing', 'secure_preview', 'tokenization'
  )),
  render_params_json  TEXT NOT NULL CHECK(json_valid(render_params_json)),
  min_source_px       INTEGER NOT NULL DEFAULT 0,
  requires_format_class TEXT NOT NULL DEFAULT 'derivative_eligible',
  is_active           INTEGER NOT NULL DEFAULT 1,
  sort_order          INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_dsc_family ON derivative_spec_catalog(family);
CREATE INDEX IF NOT EXISTS idx_dsc_active ON derivative_spec_catalog(is_active) WHERE is_active = 1;

-- =============================================================================
-- DERIVATIVE JOB QUEUE — unified queue for all derivative job types
-- =============================================================================

CREATE TABLE IF NOT EXISTS derivative_job_queue (
  job_id              TEXT PRIMARY KEY,
  job_type            TEXT NOT NULL CHECK(job_type IN (
    'analyze.v1', 'plan.v1', 'render.v1', 'validate.v1'
  )),
  master_id           TEXT NOT NULL,
  priority            INTEGER NOT NULL DEFAULT 5,
  state               TEXT NOT NULL CHECK(state IN (
    'pending', 'processing', 'completed', 'failed', 'abandoned'
  )),
  idempotency_key     TEXT NOT NULL,
  payload_json        TEXT NOT NULL CHECK(json_valid(payload_json)),

  -- Retry logic
  attempts            INTEGER NOT NULL DEFAULT 0,
  max_attempts        INTEGER NOT NULL DEFAULT 3,
  last_error          TEXT,
  last_attempt_at     TEXT,
  next_retry_at       TEXT,

  -- Result (JSON, populated on completion)
  result_json         TEXT,

  -- Correlation
  triggered_by        TEXT,
  correlation_id      TEXT,

  -- Timestamps
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  started_at          TEXT,
  completed_at        TEXT,

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_djq_idempotency
  ON derivative_job_queue(idempotency_key) WHERE state NOT IN ('failed', 'abandoned');
CREATE INDEX IF NOT EXISTS idx_djq_state_priority
  ON derivative_job_queue(state, priority, created_at);
CREATE INDEX IF NOT EXISTS idx_djq_master
  ON derivative_job_queue(master_id);
CREATE INDEX IF NOT EXISTS idx_djq_type_state
  ON derivative_job_queue(job_type, state);
CREATE INDEX IF NOT EXISTS idx_djq_correlation
  ON derivative_job_queue(correlation_id);

-- =============================================================================
-- RELAX image_derivative CHECK CONSTRAINT
-- SQLite cannot ALTER CHECK constraints — recreate table without the CHECK
-- =============================================================================

CREATE TABLE IF NOT EXISTS _image_derivative_new (
  derivative_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,
  source_file_id TEXT NOT NULL,
  derivative_type TEXT NOT NULL,
  file_id TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  file_size_bytes INTEGER NOT NULL,
  generated_at TEXT NOT NULL DEFAULT (datetime('now')),
  generator TEXT NOT NULL,
  generation_params TEXT,
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(source_file_id) REFERENCES media_files(file_id),
  FOREIGN KEY(file_id) REFERENCES media_files(file_id),
  UNIQUE(master_id, derivative_type)
);

INSERT OR IGNORE INTO _image_derivative_new
  SELECT * FROM image_derivative;

DROP TABLE IF EXISTS image_derivative;
ALTER TABLE _image_derivative_new RENAME TO image_derivative;

CREATE INDEX IF NOT EXISTS idx_image_derivative_master ON image_derivative(master_id);
CREATE INDEX IF NOT EXISTS idx_image_derivative_type ON image_derivative(derivative_type);

-- =============================================================================
-- SEED: MVP Derivative Spec Catalog
-- =============================================================================

INSERT OR IGNORE INTO derivative_spec_catalog
  (spec_key, spec_version, display_name, description, family, render_params_json, min_source_px, sort_order)
VALUES
  ('thumb_512', 1, 'Thumbnail 512', 'Gallery thumbnail, 512px longest edge, sRGB JPEG',
   'marketplace',
   '{"max_width":512,"max_height":512,"quality":85,"format":"jpeg","fit":"inside","sharpen":null,"watermark":null,"icc_profile":"srgb","strip_metadata":true}',
   64, 10),

  ('card_1200', 1, 'Card 1200', 'Marketplace card image, 1200px longest edge, sRGB JPEG',
   'marketplace',
   '{"max_width":1200,"max_height":1200,"quality":88,"format":"jpeg","fit":"inside","sharpen":null,"watermark":null,"icc_profile":"srgb","strip_metadata":true}',
   256, 20),

  ('hero_2400', 1, 'Hero 2400', 'Detail hero image, 2400px longest edge, light sharpen, sRGB JPEG',
   'marketplace',
   '{"max_width":2400,"max_height":2400,"quality":90,"format":"jpeg","fit":"inside","sharpen":{"sigma":0.5,"m1":1.0,"m2":2.0},"watermark":null,"icc_profile":"srgb","strip_metadata":true}',
   512, 30),

  ('preview_watermarked_2000', 1, 'Watermarked Preview 2000', 'Secure preview with PREVIEW watermark overlay, 2000px, sRGB JPEG',
   'secure_preview',
   '{"max_width":2000,"max_height":2000,"quality":82,"format":"jpeg","fit":"inside","sharpen":null,"watermark":{"text":"PREVIEW","opacity":0.15,"position":"center"},"icc_profile":"srgb","strip_metadata":true}',
   512, 40);
