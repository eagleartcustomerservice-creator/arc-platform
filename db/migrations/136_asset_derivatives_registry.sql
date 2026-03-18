-- Migration 136: asset_derivatives — canonical lifecycle registry
--
-- This replaces ad-hoc image_derivative as the single source of truth for
-- derivative lifecycle status. The planner creates rows at plan time (status=queued),
-- the renderer transitions queued→rendering→ready, and the delivery API reads from here.
--
-- Monotonic status transitions: queued → rendering → validating → ready | failed

CREATE TABLE IF NOT EXISTS asset_derivatives (
  derivative_id     TEXT PRIMARY KEY,
  master_id         TEXT NOT NULL,
  spec_key          TEXT NOT NULL,
  spec_version      INTEGER NOT NULL DEFAULT 1,

  -- Lifecycle status
  status            TEXT NOT NULL DEFAULT 'queued' CHECK(status IN (
    'queued', 'rendering', 'validating', 'ready', 'failed'
  )),

  -- Source reference
  source_file_id    TEXT,             -- FK to media_files (master file)
  source_sha256     TEXT,             -- master content hash at plan time

  -- Output (populated by renderer when status=ready)
  output_file_id    TEXT,             -- FK to media_files (rendered derivative)
  object_key        TEXT,             -- storage key for direct access
  output_sha256     TEXT,
  width_px          INTEGER,
  height_px         INTEGER,
  file_size_bytes   INTEGER,
  format            TEXT,             -- jpeg, png, webp
  colorspace        TEXT,             -- srgb, etc.

  -- Failure tracking
  error_code        TEXT,
  error_detail      TEXT,

  -- Render determinism envelope
  render_params_hash TEXT,            -- hash of render_params_json (for cache-bust)
  renderer_version  TEXT NOT NULL DEFAULT 'sharp-v1',

  -- Correlation
  plan_job_id       TEXT,             -- job that created this row
  render_job_id     TEXT,             -- job that rendered this derivative

  -- Timestamps
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now')),
  rendered_at       TEXT,
  validated_at      TEXT,

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY (source_file_id) REFERENCES media_files(file_id),
  FOREIGN KEY (output_file_id) REFERENCES media_files(file_id),
  UNIQUE(master_id, spec_key)  -- one derivative per spec per asset
);

CREATE INDEX IF NOT EXISTS idx_ad_master ON asset_derivatives(master_id);
CREATE INDEX IF NOT EXISTS idx_ad_status ON asset_derivatives(status);
CREATE INDEX IF NOT EXISTS idx_ad_master_status ON asset_derivatives(master_id, status);
CREATE INDEX IF NOT EXISTS idx_ad_spec ON asset_derivatives(spec_key);
