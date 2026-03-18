-- Migration 140: Order-Driven Print Derivatives v1
--
-- Adds order-specific print derivative generation as a production lane.
-- Print derivatives are order-specific (not asset-generic like web derivatives).
--
-- Changes:
-- 1. Rebuild derivative_job_queue — add 'print.v1' to job_type CHECK
-- 2. New table: order_print_derivatives — order-keyed print tracking (PK = order_id)
-- 3. New table: print_qa_reports — QA gate results
-- 4. New table: rip_jobs — downstream RIP ticket lifecycle
-- 5. Seed print quota, config

-- =============================================================================
-- 1. REBUILD derivative_job_queue — add 'print.v1' job type
-- =============================================================================

-- SQLite cannot ALTER CHECK constraints, so we recreate the table.

ALTER TABLE derivative_job_queue RENAME TO _djq_old_140;

CREATE TABLE derivative_job_queue (
  job_id              TEXT PRIMARY KEY,
  job_type            TEXT NOT NULL CHECK(job_type IN (
    'analyze.v1', 'plan.v1', 'render.v1', 'validate.v1', 'replan.v1', 'tile.v1', 'print.v1'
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
FROM _djq_old_140;

DROP TABLE _djq_old_140;

-- Recreate all indexes from migrations 138/139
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

-- Tile poll index (from migration 139)
CREATE INDEX IF NOT EXISTS idx_djq_tile_poll
  ON derivative_job_queue(state, priority, created_at)
  WHERE job_type = 'tile.v1';

-- Print-specific poll index (print worker only polls print.v1)
CREATE INDEX IF NOT EXISTS idx_djq_print_poll
  ON derivative_job_queue(state, priority, created_at)
  WHERE job_type = 'print.v1';

-- =============================================================================
-- 2. NEW TABLE: order_print_derivatives — order-keyed print tracking
-- =============================================================================
--
-- PK = order_id (one print derivative per order).
-- The authoritative record of the print artifact lifecycle.

CREATE TABLE IF NOT EXISTS order_print_derivatives (
  order_id              TEXT PRIMARY KEY,
  asset_id              TEXT NOT NULL,
  master_sha256         TEXT NOT NULL,
  print_spec_json       TEXT NOT NULL CHECK(json_valid(print_spec_json)),
  print_spec_hash       TEXT NOT NULL,
  renderer_version      TEXT NOT NULL DEFAULT 'print-v1.0',
  status                TEXT NOT NULL DEFAULT 'queued' CHECK(status IN (
    'queued', 'rendering', 'qa', 'ready', 'failed'
  )),
  object_key            TEXT,
  manifest_key          TEXT,
  artifact_sha256       TEXT,
  width_px              INTEGER,
  height_px             INTEGER,
  bytes                 INTEGER,
  profile_name          TEXT,
  profile_hash          TEXT,
  error_code            TEXT,
  error_detail          TEXT,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES print_orders(order_id) ON DELETE CASCADE,
  FOREIGN KEY (asset_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_opd_status ON order_print_derivatives(status);
CREATE INDEX IF NOT EXISTS idx_opd_asset ON order_print_derivatives(asset_id);
CREATE INDEX IF NOT EXISTS idx_order_print_derivatives_spec_hash ON order_print_derivatives(print_spec_hash);

-- =============================================================================
-- 3. NEW TABLE: print_qa_reports — QA gate results
-- =============================================================================

CREATE TABLE IF NOT EXISTS print_qa_reports (
  qa_report_id          TEXT PRIMARY KEY,
  order_id              TEXT NOT NULL,
  passed                INTEGER NOT NULL CHECK(passed IN (0, 1)),
  checks_json           TEXT NOT NULL CHECK(json_valid(checks_json)),
  geometry_ok           INTEGER NOT NULL CHECK(geometry_ok IN (0, 1)),
  profile_ok            INTEGER NOT NULL CHECK(profile_ok IN (0, 1)),
  border_ok             INTEGER NOT NULL CHECK(border_ok IN (0, 1)),
  hash_recorded         INTEGER NOT NULL CHECK(hash_recorded IN (0, 1)),
  failure_reason        TEXT,
  operator_notes        TEXT,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id)
    REFERENCES order_print_derivatives(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pqa_order ON print_qa_reports(order_id);

-- =============================================================================
-- 4. NEW TABLE: rip_jobs — downstream RIP ticket lifecycle
-- =============================================================================

CREATE TABLE IF NOT EXISTS rip_jobs (
  rip_job_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  order_id              TEXT NOT NULL,
  vendor                TEXT,
  status                TEXT NOT NULL DEFAULT 'queued' CHECK(status IN (
    'queued', 'sent', 'printing', 'done', 'failed'
  )),
  error_code            TEXT,
  error_detail          TEXT,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id)
    REFERENCES order_print_derivatives(order_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rj_order ON rip_jobs(order_id);
CREATE INDEX IF NOT EXISTS idx_rj_status ON rip_jobs(status);

-- =============================================================================
-- 5. SEED: print quota, config
-- =============================================================================

-- Quota: print.v1 — 3 concurrent, 30/hr, 300/day
INSERT OR IGNORE INTO derivative_quota_config (
  quota_id, scope, scope_value, max_concurrent, max_per_hour, max_per_day
) VALUES (
  'q_print_v1', 'job_type', 'print.v1', 3, 30, 300
);

-- Config: print worker defaults
INSERT OR IGNORE INTO derivative_global_config (config_key, config_value, description) VALUES
  ('print_worker_enabled', 'false', 'Master switch for print derivative worker (PRINT_WORKER_ENABLED)'),
  ('print_default_ppi', '300', 'Default PPI for print derivatives'),
  ('print_default_format', 'tiff16', 'Default output format for print derivatives'),
  ('print_max_source_pixels', '400000000', 'Safety cap for print generation in pixels (400MP)'),
  ('print_color_policy', 'engine_managed', 'Color policy: engine_managed or rip_managed');
