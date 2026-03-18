-- Migration 141: EFOS Derivative Resize Contract v1
--
-- Adds the efos_derivative_jobs table for tracking deterministic resize
-- operations. plan_hash uniqueness enforces idempotency (same plan = same job).
--
-- Status lifecycle: queued → running → done | failed

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS efos_derivative_jobs (
  job_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  plan_hash    TEXT NOT NULL,
  plan_json    TEXT NOT NULL CHECK(json_valid(plan_json)),
  status       TEXT NOT NULL DEFAULT 'queued'
               CHECK(status IN ('queued', 'running', 'done', 'failed')),
  tiles_total  INTEGER NOT NULL DEFAULT 0,
  tiles_done   INTEGER NOT NULL DEFAULT 0,
  merkle_root  TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_derivative_jobs_plan_hash
  ON efos_derivative_jobs(plan_hash);

CREATE INDEX IF NOT EXISTS idx_efos_derivative_jobs_status
  ON efos_derivative_jobs(status);
