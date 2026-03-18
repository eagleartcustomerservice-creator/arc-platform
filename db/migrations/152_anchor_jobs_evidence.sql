-- Migration 152: Anchor Jobs — evidence columns + status index
-- Adds failure_code, failure_detail, verified_commitment_sha256, verify_checked_at

ALTER TABLE efos_anchor_jobs ADD COLUMN failure_code TEXT DEFAULT NULL;
ALTER TABLE efos_anchor_jobs ADD COLUMN failure_detail TEXT DEFAULT NULL;
ALTER TABLE efos_anchor_jobs ADD COLUMN verified_commitment_sha256 TEXT DEFAULT NULL;
ALTER TABLE efos_anchor_jobs ADD COLUMN verify_checked_at TEXT DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_anchor_jobs_status
  ON efos_anchor_jobs(status, created_at DESC);
