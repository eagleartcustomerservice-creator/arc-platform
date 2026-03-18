-- Migration 138: Derivative Governance + Lifecycle Controls
--
-- Adds version stamping, active-pointer semantics, replan infrastructure,
-- priority classes, dead-letter queue support, and quota controls.
--
-- Changes:
-- 1. Rebuild asset_derivatives with identity hash + versioned keys + active pointer
-- 2. Rebuild derivative_job_queue with replan.v1 type, dead_letter state, priority_class
-- 3. Extend derivative_spec_catalog with watermark_template_hash + change tracking
-- 4. New table: derivative_replan_log
-- 5. New table: derivative_quota_config
-- 6. New table: derivative_global_config (with seeded defaults)

-- =============================================================================
-- 1. REBUILD asset_derivatives — add governance columns
-- =============================================================================

-- SQLite cannot ALTER table to add CHECK constraints or change UNIQUE,
-- so we recreate the table.

ALTER TABLE asset_derivatives RENAME TO _asset_derivatives_old;

CREATE TABLE asset_derivatives (
  derivative_id         TEXT PRIMARY KEY,
  master_id             TEXT NOT NULL,
  spec_key              TEXT NOT NULL,
  spec_version          INTEGER NOT NULL DEFAULT 1,

  -- Lifecycle status
  status                TEXT NOT NULL DEFAULT 'queued' CHECK(status IN (
    'queued', 'rendering', 'validating', 'ready', 'failed'
  )),

  -- Source reference
  source_file_id        TEXT,
  source_sha256         TEXT,

  -- Output (populated by renderer)
  output_file_id        TEXT,
  object_key            TEXT,
  output_sha256         TEXT,
  width_px              INTEGER,
  height_px             INTEGER,
  file_size_bytes       INTEGER,
  format                TEXT,
  colorspace            TEXT,

  -- Failure tracking
  error_code            TEXT,
  error_detail          TEXT,

  -- Render determinism envelope (existing)
  render_params_hash    TEXT,
  renderer_version      TEXT NOT NULL DEFAULT 'sharp-v1',

  -- ── NEW: Governance version stamps ──
  renderer_commit       TEXT,            -- git commit or build ID of renderer
  watermark_template_hash TEXT,          -- hash of watermark SVG template
  policy_hash           TEXT,            -- hash of access/distribution policy

  -- ── NEW: Derivative identity ──
  -- H(master_sha256 + spec_key:spec_version + renderer_version + watermark_hash + policy_hash)
  derivative_identity_hash TEXT,

  -- ── NEW: Versioned object storage ──
  versioned_object_key  TEXT,            -- e.g. derivatives/v2/{sha256}/{spec_key}.jpg

  -- ── NEW: Active pointer semantics ──
  is_active             INTEGER NOT NULL DEFAULT 1,  -- 1 = current, 0 = superseded
  supersedes_derivative_id TEXT,         -- previous derivative_id this replaced

  -- Correlation
  plan_job_id           TEXT,
  render_job_id         TEXT,

  -- Timestamps
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT NOT NULL DEFAULT (datetime('now')),
  rendered_at           TEXT,
  validated_at          TEXT,

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY (source_file_id) REFERENCES media_files(file_id),
  FOREIGN KEY (output_file_id) REFERENCES media_files(file_id),
  FOREIGN KEY (supersedes_derivative_id) REFERENCES asset_derivatives(derivative_id)
);

-- Migrate existing data
INSERT INTO asset_derivatives (
  derivative_id, master_id, spec_key, spec_version, status,
  source_file_id, source_sha256, output_file_id, object_key, output_sha256,
  width_px, height_px, file_size_bytes, format, colorspace,
  error_code, error_detail, render_params_hash, renderer_version,
  plan_job_id, render_job_id, created_at, updated_at, rendered_at, validated_at
)
SELECT
  derivative_id, master_id, spec_key, spec_version, status,
  source_file_id, source_sha256, output_file_id, object_key, output_sha256,
  width_px, height_px, file_size_bytes, format, colorspace,
  error_code, error_detail, render_params_hash, renderer_version,
  plan_job_id, render_job_id, created_at, updated_at, rendered_at, validated_at
FROM _asset_derivatives_old;

DROP TABLE _asset_derivatives_old;

-- Partial unique: only one ACTIVE derivative per (master, spec)
CREATE UNIQUE INDEX IF NOT EXISTS idx_ad_active_unique
  ON asset_derivatives(master_id, spec_key) WHERE is_active = 1;
CREATE INDEX IF NOT EXISTS idx_ad_master ON asset_derivatives(master_id);
CREATE INDEX IF NOT EXISTS idx_ad_status ON asset_derivatives(status);
CREATE INDEX IF NOT EXISTS idx_ad_master_status ON asset_derivatives(master_id, status);
CREATE INDEX IF NOT EXISTS idx_ad_spec ON asset_derivatives(spec_key);
CREATE INDEX IF NOT EXISTS idx_ad_identity ON asset_derivatives(derivative_identity_hash);
CREATE INDEX IF NOT EXISTS idx_ad_supersedes ON asset_derivatives(supersedes_derivative_id);

-- =============================================================================
-- 2. REBUILD derivative_job_queue — add replan.v1, dead_letter, priority_class
-- =============================================================================

ALTER TABLE derivative_job_queue RENAME TO _derivative_job_queue_old;

CREATE TABLE derivative_job_queue (
  job_id              TEXT PRIMARY KEY,
  job_type            TEXT NOT NULL CHECK(job_type IN (
    'analyze.v1', 'plan.v1', 'render.v1', 'validate.v1', 'replan.v1'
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

  -- ── NEW: Priority class ──
  priority_class      TEXT NOT NULL DEFAULT 'standard' CHECK(priority_class IN (
    'interactive', 'standard', 'backfill'
  )),

  -- ── NEW: DLQ fields ──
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
  created_at, updated_at, started_at, completed_at
)
SELECT
  job_id, job_type, master_id, priority, state,
  idempotency_key, payload_json,
  attempts, max_attempts, last_error, last_attempt_at, next_retry_at,
  result_json, triggered_by, correlation_id,
  created_at, updated_at, started_at, completed_at
FROM _derivative_job_queue_old;

DROP TABLE _derivative_job_queue_old;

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

-- =============================================================================
-- 3. EXTEND derivative_spec_catalog — watermark hash + change tracking
-- =============================================================================

ALTER TABLE derivative_spec_catalog ADD COLUMN watermark_template_hash TEXT;
ALTER TABLE derivative_spec_catalog ADD COLUMN last_changed_at TEXT;
ALTER TABLE derivative_spec_catalog ADD COLUMN changed_by TEXT;

-- =============================================================================
-- 4. NEW TABLE: derivative_replan_log
-- =============================================================================

CREATE TABLE IF NOT EXISTS derivative_replan_log (
  replan_id           TEXT PRIMARY KEY,
  trigger_type        TEXT NOT NULL CHECK(trigger_type IN (
    'spec_change', 'watermark_change', 'policy_change', 'renderer_upgrade', 'manual'
  )),
  trigger_detail      TEXT,             -- JSON: what changed

  -- Scope
  scope_type          TEXT NOT NULL CHECK(scope_type IN (
    'all', 'spec', 'master', 'spec_and_master'
  )),
  scope_spec_key      TEXT,             -- NULL for 'all' or 'master' scope
  scope_master_id     TEXT,             -- NULL for 'all' or 'spec' scope

  -- Impact analysis results
  impact_total_derivatives  INTEGER NOT NULL DEFAULT 0,
  impact_stale_count        INTEGER NOT NULL DEFAULT 0,
  impact_estimated_cost_usd REAL,

  -- Execution
  status              TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending', 'analyzing', 'approved', 'executing', 'completed', 'cancelled'
  )),
  approved_by         TEXT,
  approved_at         TEXT,

  -- Results
  jobs_enqueued       INTEGER NOT NULL DEFAULT 0,
  jobs_completed      INTEGER NOT NULL DEFAULT 0,
  jobs_failed         INTEGER NOT NULL DEFAULT 0,
  error_message       TEXT,

  -- Metadata
  initiated_by        TEXT NOT NULL DEFAULT 'system',
  correlation_id      TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at        TEXT
);

CREATE INDEX IF NOT EXISTS idx_drl_status ON derivative_replan_log(status);
CREATE INDEX IF NOT EXISTS idx_drl_trigger ON derivative_replan_log(trigger_type);

-- =============================================================================
-- 5. NEW TABLE: derivative_quota_config
-- =============================================================================

CREATE TABLE IF NOT EXISTS derivative_quota_config (
  quota_id            TEXT PRIMARY KEY,
  scope               TEXT NOT NULL CHECK(scope IN (
    'global', 'priority_class', 'job_type', 'master'
  )),
  scope_value         TEXT,             -- e.g. 'backfill', 'render.v1', master_id
  max_concurrent      INTEGER NOT NULL DEFAULT 10,
  max_per_hour        INTEGER NOT NULL DEFAULT 500,
  max_per_day         INTEGER NOT NULL DEFAULT 5000,
  is_active           INTEGER NOT NULL DEFAULT 1,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(scope, scope_value)
);

-- =============================================================================
-- 6. NEW TABLE: derivative_global_config
-- =============================================================================

CREATE TABLE IF NOT EXISTS derivative_global_config (
  config_key          TEXT PRIMARY KEY,
  config_value        TEXT NOT NULL,
  description         TEXT,
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by          TEXT
);

-- Seed defaults
INSERT OR IGNORE INTO derivative_global_config (config_key, config_value, description) VALUES
  ('worker_enabled', 'true', 'Master switch for derivative worker'),
  ('max_concurrent_renders', '5', 'Max concurrent render.v1 jobs'),
  ('backfill_throttle_pct', '30', 'Percentage of worker capacity reserved for backfill'),
  ('dlq_auto_threshold', '3', 'Number of failures before auto-DLQ'),
  ('replan_requires_approval', 'false', 'Whether replan operations require admin approval'),
  ('renderer_commit', '', 'Current renderer build/commit identifier'),
  ('default_policy_hash', '', 'Default policy hash for new derivatives');

-- Seed default quotas
INSERT OR IGNORE INTO derivative_quota_config (quota_id, scope, scope_value, max_concurrent, max_per_hour, max_per_day) VALUES
  ('q_global', 'global', NULL, 10, 500, 5000),
  ('q_interactive', 'priority_class', 'interactive', 5, 200, 2000),
  ('q_standard', 'priority_class', 'standard', 5, 300, 3000),
  ('q_backfill', 'priority_class', 'backfill', 2, 100, 1000);
