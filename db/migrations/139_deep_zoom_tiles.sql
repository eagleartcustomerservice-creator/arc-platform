-- Migration 139: Deep-Zoom Tiles v1
--
-- Adds tile pyramid rendering as a first-class derivative family.
-- Enables brushstroke-level zoom via DZI-like tile pyramids.
--
-- Changes:
-- 1. Rebuild derivative_spec_catalog — add 'tiles' to family CHECK
-- 2. Rebuild derivative_job_queue — add 'tile.v1' to job_type CHECK
-- 3. New table: derivative_tiles — per-tile metadata
-- 4. Seed tiles_v1 spec, tile quota, tile worker config

-- =============================================================================
-- 1. REBUILD derivative_spec_catalog — add 'tiles' family
-- =============================================================================

-- SQLite cannot ALTER CHECK constraints, so we recreate the table.

ALTER TABLE derivative_spec_catalog RENAME TO _dsc_old_139;

CREATE TABLE derivative_spec_catalog (
  spec_key              TEXT PRIMARY KEY,
  spec_version          INTEGER NOT NULL DEFAULT 1,
  display_name          TEXT NOT NULL,
  description           TEXT,
  family                TEXT NOT NULL CHECK(family IN (
    'marketplace', 'proofing', 'secure_preview', 'tokenization', 'tiles'
  )),
  render_params_json    TEXT NOT NULL CHECK(json_valid(render_params_json)),
  min_source_px         INTEGER NOT NULL DEFAULT 0,
  requires_format_class TEXT NOT NULL DEFAULT 'derivative_eligible',
  is_active             INTEGER NOT NULL DEFAULT 1,
  sort_order            INTEGER NOT NULL DEFAULT 0,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT NOT NULL DEFAULT (datetime('now')),
  watermark_template_hash TEXT,
  last_changed_at       TEXT,
  changed_by            TEXT
);

INSERT INTO derivative_spec_catalog
SELECT * FROM _dsc_old_139;

DROP TABLE _dsc_old_139;

-- Recreate indexes (spec_key is PK, no extra indexes needed beyond what existed)

-- =============================================================================
-- 2. REBUILD derivative_job_queue — add 'tile.v1' job type
-- =============================================================================

ALTER TABLE derivative_job_queue RENAME TO _djq_old_139;

CREATE TABLE derivative_job_queue (
  job_id              TEXT PRIMARY KEY,
  job_type            TEXT NOT NULL CHECK(job_type IN (
    'analyze.v1', 'plan.v1', 'render.v1', 'validate.v1', 'replan.v1', 'tile.v1'
  )),
  master_id           TEXT NOT NULL,
  priority            INTEGER NOT NULL DEFAULT 5,
  state               TEXT NOT NULL CHECK(state IN (
    'pending', 'processing', 'completed', 'failed', 'abandoned', 'dead_letter'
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

  -- Priority class
  priority_class      TEXT NOT NULL DEFAULT 'standard' CHECK(priority_class IN (
    'interactive', 'standard', 'backfill'
  )),

  -- DLQ fields
  dlq_at              TEXT,
  dlq_reason          TEXT,
  dlq_resolved_at     TEXT,
  dlq_resolved_by     TEXT,
  dlq_resolution      TEXT CHECK(dlq_resolution IS NULL OR dlq_resolution IN (
    'retried', 'skipped', 'manual_fix'
  )),
  error_category      TEXT CHECK(error_category IS NULL OR error_category IN (
    'deterministic', 'transient', 'quota_exceeded', 'integrity_failure', 'unknown'
  )),

  -- Timestamps
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  started_at          TEXT,
  completed_at        TEXT,

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

-- Migrate existing data
INSERT INTO derivative_job_queue (
  job_id, job_type, master_id, priority, state,
  idempotency_key, payload_json,
  attempts, max_attempts, last_error, last_attempt_at, next_retry_at,
  result_json, triggered_by, correlation_id,
  priority_class,
  dlq_at, dlq_reason, dlq_resolved_at, dlq_resolved_by, dlq_resolution,
  error_category,
  created_at, updated_at, started_at, completed_at
)
SELECT
  job_id, job_type, master_id, priority, state,
  idempotency_key, payload_json,
  attempts, max_attempts, last_error, last_attempt_at, next_retry_at,
  result_json, triggered_by, correlation_id,
  priority_class,
  dlq_at, dlq_reason, dlq_resolved_at, dlq_resolved_by, dlq_resolution,
  error_category,
  created_at, updated_at, started_at, completed_at
FROM _djq_old_139;

DROP TABLE _djq_old_139;

-- Recreate all indexes from migration 138
CREATE UNIQUE INDEX IF NOT EXISTS idx_djq_idempotency
  ON derivative_job_queue(idempotency_key) WHERE state NOT IN ('failed', 'abandoned', 'dead_letter');
CREATE INDEX IF NOT EXISTS idx_djq_state_priority
  ON derivative_job_queue(state, priority_class, priority, created_at);
CREATE INDEX IF NOT EXISTS idx_djq_master
  ON derivative_job_queue(master_id);
CREATE INDEX IF NOT EXISTS idx_djq_type_state
  ON derivative_job_queue(job_type, state);
CREATE INDEX IF NOT EXISTS idx_djq_correlation
  ON derivative_job_queue(correlation_id);
CREATE INDEX IF NOT EXISTS idx_djq_dlq
  ON derivative_job_queue(state, dlq_at) WHERE state = 'dead_letter';

-- New: tile-specific poll index (tile worker only polls tile.v1)
CREATE INDEX IF NOT EXISTS idx_djq_tile_poll
  ON derivative_job_queue(state, priority, created_at)
  WHERE job_type = 'tile.v1';

-- =============================================================================
-- 3. NEW TABLE: derivative_tiles — per-tile metadata
-- =============================================================================

CREATE TABLE IF NOT EXISTS derivative_tiles (
  tile_id           TEXT PRIMARY KEY,
  derivative_id     TEXT NOT NULL,
  master_id         TEXT NOT NULL,
  spec_key          TEXT NOT NULL,
  zoom_level        INTEGER NOT NULL,
  tile_x            INTEGER NOT NULL,
  tile_y            INTEGER NOT NULL,
  object_key        TEXT NOT NULL,
  sha256            TEXT NOT NULL,
  size_bytes        INTEGER NOT NULL,
  width_px          INTEGER NOT NULL,
  height_px         INTEGER NOT NULL,
  format            TEXT NOT NULL DEFAULT 'webp',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (derivative_id) REFERENCES asset_derivatives(derivative_id) ON DELETE CASCADE,
  UNIQUE(derivative_id, zoom_level, tile_x, tile_y)
);

CREATE INDEX IF NOT EXISTS idx_dt_derivative ON derivative_tiles(derivative_id);
CREATE INDEX IF NOT EXISTS idx_dt_master ON derivative_tiles(master_id);
CREATE INDEX IF NOT EXISTS idx_dt_level ON derivative_tiles(derivative_id, zoom_level);

-- =============================================================================
-- 4. SEED: tiles_v1 spec, quota, config
-- =============================================================================

-- Spec: tiles_v1 — DZI-like tile pyramid
INSERT OR IGNORE INTO derivative_spec_catalog (
  spec_key, spec_version, display_name, description, family,
  render_params_json, min_source_px, requires_format_class, is_active, sort_order
) VALUES (
  'tiles_v1', 1, 'Deep Zoom Tiles',
  'DZI-like tile pyramid for brushstroke-level zoom',
  'tiles',
  '{"tile_size":512,"format":"webp","quality":85,"max_zoom":"auto","source":"master","icc_profile":"srgb","strip_metadata":true}',
  2400,
  'derivative_eligible',
  1,
  50
);

-- Quota: tile.v1 — 2 concurrent, 20/hr, 200/day (heavy ops)
INSERT OR IGNORE INTO derivative_quota_config (
  quota_id, scope, scope_value, max_concurrent, max_per_hour, max_per_day
) VALUES (
  'q_tile_v1', 'job_type', 'tile.v1', 2, 20, 200
);

-- Config: tile worker defaults
INSERT OR IGNORE INTO derivative_global_config (config_key, config_value, description) VALUES
  ('tile_worker_enabled', 'false', 'Master switch for tile worker (TILE_WORKER_ENABLED)'),
  ('tile_max_source_pixels', '400000000', 'Safety cap for tile generation in pixels (400MP)');
