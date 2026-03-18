-- Migration 145: EFOS Derivative Jobs v2 — Enhanced Job Tracking
--
-- Extends efos_derivative_jobs with:
--   - Source file provenance (src_path, src_sha256)
--   - Raw input spec snapshot (resize_spec_json)
--   - Kernel column (denormalized from plan for fast filtering)
--   - Output geometry columns (out_px_w, out_px_h, grid_w, grid_h)
--   - Finalization timestamp (finalized_at)
--   - Failure capture (failure_code, failure_detail)
--
-- All new columns are nullable (legacy rows have NULL values).

PRAGMA foreign_keys = ON;

ALTER TABLE efos_derivative_jobs ADD COLUMN src_path       TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN src_sha256     TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN resize_spec_json TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN kernel         TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN out_px_w       INTEGER;
ALTER TABLE efos_derivative_jobs ADD COLUMN out_px_h       INTEGER;
ALTER TABLE efos_derivative_jobs ADD COLUMN grid_w         INTEGER;
ALTER TABLE efos_derivative_jobs ADD COLUMN grid_h         INTEGER;
ALTER TABLE efos_derivative_jobs ADD COLUMN finalized_at   TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN failure_code   TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN failure_detail TEXT;

-- Index for fast listing by kernel type
CREATE INDEX IF NOT EXISTS idx_efos_derivative_jobs_kernel
  ON efos_derivative_jobs(kernel);
