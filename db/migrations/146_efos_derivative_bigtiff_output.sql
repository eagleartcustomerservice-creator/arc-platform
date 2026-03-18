-- Migration 146: EFOS Derivative BigTIFF Output Columns
--
-- Adds output tracking columns for BigTIFF derivative rendering:
--   - out_path:          filesystem path to the output BigTIFF
--   - out_sha256:        SHA-256 of the final TIFF file (post-IFD patch)
--   - tiles_finalized_at: timestamp when all tiles were written to file
--   - manifest_sha256:    SHA-256 of the .manifest.json sidecar file
--
-- All columns are nullable (not all jobs produce BigTIFF output).

ALTER TABLE efos_derivative_jobs ADD COLUMN out_path          TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN out_sha256        TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN tiles_finalized_at TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN manifest_sha256   TEXT;
