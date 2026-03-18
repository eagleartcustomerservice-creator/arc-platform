PRAGMA foreign_keys = ON;

-- =============================================================================
-- 112 — EFOS Pipeline State + Artifacts
--
-- Adds explicit worker-stage tracking with retries/idempotency and
-- stage-produced artifacts for deterministic auditability.
-- =============================================================================

CREATE TABLE IF NOT EXISTS eagle_job_stage_runs (
  stage_run_id       TEXT PRIMARY KEY,
  job_id             TEXT NOT NULL,
  job_version        INTEGER NOT NULL CHECK(job_version >= 1),
  stage_name         TEXT NOT NULL CHECK(stage_name IN (
    'JOB_100_PACKAGE_PULL',
    'JOB_110_VALIDATE_AND_LOCK',
    'JOB_120_RENDER_DERIVATIVE',
    'JOB_130_RIP_SPOOL',
    'JOB_140_PRINT_DISPATCH',
    'JOB_150_TELEMETRY_CORRELATE',
    'JOB_160_QC_GATE',
    'JOB_170_SHIP_CLOSEOUT'
  )),
  attempt_no         INTEGER NOT NULL CHECK(attempt_no >= 1),
  idempotency_key    TEXT NOT NULL,
  worker_id          TEXT,
  status             TEXT NOT NULL CHECK(status IN ('started', 'succeeded', 'failed', 'skipped')),
  input_json         TEXT,
  output_json        TEXT,
  error_code         TEXT,
  error_message      TEXT,
  started_at         TEXT NOT NULL,
  finished_at        TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(job_id, job_version) REFERENCES eagle_job_packages(job_id, job_version) ON DELETE CASCADE,
  UNIQUE(job_id, job_version, stage_name, attempt_no),
  UNIQUE(idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_eagle_job_stage_runs_job
ON eagle_job_stage_runs(job_id, job_version, stage_name, attempt_no);

CREATE INDEX IF NOT EXISTS idx_eagle_job_stage_runs_status
ON eagle_job_stage_runs(status, started_at);

CREATE TABLE IF NOT EXISTS eagle_job_artifacts (
  artifact_id        TEXT PRIMARY KEY,
  job_id             TEXT NOT NULL,
  job_version        INTEGER NOT NULL CHECK(job_version >= 1),
  artifact_type      TEXT NOT NULL CHECK(artifact_type IN (
    'manifest',
    'derivative',
    'spool',
    'rip_log',
    'telemetry_link',
    'shipping_label',
    'qc_evidence',
    'other'
  )),
  artifact_uri       TEXT NOT NULL,
  artifact_hash      TEXT,
  metadata_json      TEXT,
  created_by_stage   TEXT,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(job_id, job_version) REFERENCES eagle_job_packages(job_id, job_version) ON DELETE CASCADE,
  UNIQUE(job_id, job_version, artifact_type, artifact_uri)
);

CREATE INDEX IF NOT EXISTS idx_eagle_job_artifacts_job
ON eagle_job_artifacts(job_id, job_version, artifact_type, created_at);

