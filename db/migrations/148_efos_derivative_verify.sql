-- Migration 148: EFOS Derivative — Readback Verification + Forensic Incidents
--
-- Adds two tables for the forensic compliance tier:
--   1. efos_derivative_verify_runs   — one row per verify pass (spot or full)
--   2. efos_derivative_verify_failures — per-tile mismatch evidence
--   3. efos_derivative_verify_incidents — locked incident record on mismatch
--
-- All three are append-only audit tables (no UPDATE semantics).
-- The verify runner reads efos_derivative_resize_tiles.tile_sha256
-- and compares it against bytes read directly from the output BigTIFF.

-- ── Verify runs ────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_derivative_verify_runs (
  id              TEXT PRIMARY KEY,               -- dvr_<uuid>
  job_id          TEXT NOT NULL,                  -- → efos_derivative_jobs.job_id
  mode            TEXT NOT NULL                   -- 'spot' | 'full'
                  CHECK(mode IN ('spot', 'full')),
  seed_sha256     TEXT NOT NULL,                  -- deterministic sample seed
  started_at      TEXT NOT NULL,
  completed_at    TEXT DEFAULT NULL,
  tiles_total     INTEGER NOT NULL,               -- committed tiles at run time
  tiles_checked   INTEGER NOT NULL DEFAULT 0,
  tiles_failed    INTEGER NOT NULL DEFAULT 0,
  status          TEXT NOT NULL
                  CHECK(status IN ('running', 'passed', 'failed', 'error')),
  error_code      TEXT DEFAULT NULL,
  error_detail    TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_dvr_job
  ON efos_derivative_verify_runs(job_id, started_at DESC);

-- ── Per-tile failure evidence ──────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_derivative_verify_failures (
  id                    TEXT PRIMARY KEY,         -- dvf_<uuid>
  verify_run_id         TEXT NOT NULL REFERENCES efos_derivative_verify_runs(id),
  job_id                TEXT NOT NULL,
  tx                    INTEGER NOT NULL,
  ty                    INTEGER NOT NULL,
  file_offset           INTEGER NOT NULL,
  byte_length           INTEGER NOT NULL,         -- actual bytes read (size_bytes)
  expected_tile_sha256  TEXT NOT NULL,
  actual_tile_sha256    TEXT NOT NULL,            -- 'read_truncated' sentinel on short read
  created_at            TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dvf_run
  ON efos_derivative_verify_failures(verify_run_id);

CREATE INDEX IF NOT EXISTS idx_dvf_job
  ON efos_derivative_verify_failures(job_id);

-- ── Forensic incidents (immutability breach record) ────────────────────────

CREATE TABLE IF NOT EXISTS efos_derivative_verify_incidents (
  id              TEXT PRIMARY KEY,               -- dvi_<uuid>
  job_id          TEXT NOT NULL,
  verify_run_id   TEXT NOT NULL,
  tiles_failed    INTEGER NOT NULL,
  severity        TEXT NOT NULL DEFAULT 'critical',
  message         TEXT NOT NULL,
  created_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dvi_job
  ON efos_derivative_verify_incidents(job_id, created_at DESC);
