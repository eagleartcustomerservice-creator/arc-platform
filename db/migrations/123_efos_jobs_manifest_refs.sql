-- Migration 123: EFOS Print Jobs — Manifest reference columns
--
-- Links print jobs to their finalized manifests and stores
-- key commitment hashes for quick lookup without joining.

ALTER TABLE efos_print_jobs ADD COLUMN manifest_id TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN merkle_root_sha256 TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN pdf_sha256 TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN transport_options_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_epj_manifest
  ON efos_print_jobs(manifest_id);
