-- ─────────────────────────────────────────────────────────────────────────────
-- Migration 093: ETL Control Plane
--
-- Canonical job tracking for all ETL pipelines across Chroma / ARC / Eagle.
-- Implements:
--   • job_runs         — governed ETL job lifecycle with idempotency + retry
--   • asset_readiness  — fan-in gate: tracks per-asset upstream completion flags
--
-- Design principles:
--   • idempotency_key is a pure function of (job_name, entity, input_hash, version)
--   • UNIQUE on idempotency_key → safe replay, no double-run
--   • status enum: queued → running → succeeded | failed | deadletter | canceled
--   • deadletter after max attempts; manual replay via force_replay flag
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS job_runs (
  run_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),

  -- Job identity
  job_name          TEXT NOT NULL,          -- e.g. etl.arc.passport.issue.v1
  entity_type       TEXT NOT NULL,          -- e.g. master_asset, passport, order
  entity_id         TEXT NOT NULL,          -- the primary entity being processed
  idempotency_key   TEXT NOT NULL UNIQUE,   -- pure fn of job+entity+inputs+version

  -- Lifecycle
  status            TEXT NOT NULL DEFAULT 'queued'
                    CHECK (status IN ('queued','running','succeeded','failed','deadletter','canceled')),
  attempts          INTEGER NOT NULL DEFAULT 0,
  max_attempts      INTEGER NOT NULL DEFAULT 6,

  -- Failure tracking
  last_error_code   TEXT,    -- E_INPUT_INVALID | E_DEP_NOT_READY | E_IO_TRANSIENT |
                             -- E_DB_TRANSIENT | E_RATE_LIMIT | E_TIMEOUT |
                             -- E_BUG | E_POLICY_VIOLATION | E_CORRUPT_ARTIFACT | E_CONFLICT
  last_error_message TEXT,   -- truncated to 1000 chars

  -- Deadletter
  deadletter_reason TEXT,
  force_replay      INTEGER NOT NULL DEFAULT 0 CHECK (force_replay IN (0,1)),

  -- Timing
  scheduled_at      TEXT NOT NULL DEFAULT (datetime('now')),
  started_at        TEXT,
  finished_at       TEXT,
  next_retry_at     TEXT,

  -- Correlation (ties to event / request)
  correlation_id    TEXT,
  causation_id      TEXT,

  -- Result (optional JSON blob for downstream consumption)
  result_summary    TEXT,  -- JSON

  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes for queue polling and monitoring
CREATE INDEX IF NOT EXISTS idx_job_runs_status_retry
  ON job_runs (status, next_retry_at)
  WHERE status IN ('queued', 'failed');

CREATE INDEX IF NOT EXISTS idx_job_runs_job_entity
  ON job_runs (job_name, entity_type, entity_id);

CREATE INDEX IF NOT EXISTS idx_job_runs_deadletter
  ON job_runs (status, job_name)
  WHERE status = 'deadletter';

CREATE INDEX IF NOT EXISTS idx_job_runs_correlation
  ON job_runs (correlation_id)
  WHERE correlation_id IS NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- asset_readiness: fan-in gate for evidence_packet.build
--
-- Each upstream job sets its flag to 1 and updates the timestamp.
-- etl.chroma.evidence_packet.build.v1 queries:
--   WHERE has_master_hash=1 AND has_fingerprint=1
--         AND has_calibration=1 AND has_qc=1
--         AND evidence_ready_at IS NULL
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS asset_readiness (
  master_asset_id     TEXT PRIMARY KEY REFERENCES master_assets(master_id) ON DELETE CASCADE,

  -- Upstream completion flags (set by each ETL job as it completes)
  has_master_hash     INTEGER NOT NULL DEFAULT 0 CHECK (has_master_hash IN (0,1)),
  has_fingerprint     INTEGER NOT NULL DEFAULT 0 CHECK (has_fingerprint IN (0,1)),
  has_calibration     INTEGER NOT NULL DEFAULT 0 CHECK (has_calibration IN (0,1)),
  has_qc              INTEGER NOT NULL DEFAULT 0 CHECK (has_qc IN (0,1)),

  -- Timestamps of when each flag was set
  master_hash_at      TEXT,
  fingerprint_at      TEXT,
  calibration_at      TEXT,
  qc_at               TEXT,

  -- Set when evidence_packet.build runs successfully
  evidence_ready_at   TEXT,
  evidence_packet_id  TEXT,

  -- Set when passport.issue runs successfully
  passport_issued_at  TEXT,
  passport_id         TEXT,

  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_asset_readiness_pending
  ON asset_readiness (evidence_ready_at)
  WHERE evidence_ready_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_asset_readiness_all_flags
  ON asset_readiness (has_master_hash, has_fingerprint, has_calibration, has_qc)
  WHERE evidence_ready_at IS NULL;
