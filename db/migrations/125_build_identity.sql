-- =============================================================================
-- Migration 125: Build Identity Columns
-- =============================================================================
-- Adds engine build identity columns for immutability attestation:
--   - engine_build_id already exists on jobs as NOT NULL (migration 117)
--   - New: engine_git_sha, engine_build_time, rip_version,
--          color_pipeline_version, transport_pipeline_version
--   - Added to both efos_print_jobs and efos_print_manifests
--   - engine_git_sha IS NOT NULL is the "locked" indicator
-- =============================================================================

PRAGMA foreign_keys = ON;

-- Build identity on jobs (engine_build_id already exists as NOT NULL from 117)
ALTER TABLE efos_print_jobs ADD COLUMN engine_git_sha TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN engine_build_time TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN rip_version TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN color_pipeline_version TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN transport_pipeline_version TEXT;

-- Build identity on manifests (all new including engine_build_id)
ALTER TABLE efos_print_manifests ADD COLUMN engine_build_id TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN engine_git_sha TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN engine_build_time TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN rip_version TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN color_pipeline_version TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN transport_pipeline_version TEXT;

CREATE INDEX IF NOT EXISTS idx_epj_engine ON efos_print_jobs(engine_build_id);
