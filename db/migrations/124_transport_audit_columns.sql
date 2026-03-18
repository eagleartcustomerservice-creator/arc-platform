-- =============================================================================
-- Migration 124: Transport Audit Columns
-- =============================================================================
-- Adds governance-level transport audit columns for immutability gates:
--   1. lp_args_json on both tables — canonical JSON of lp args for audit trail
--   2. transport_plan_json on jobs (already exists on manifests via 121)
--   3. transport_plan_hash on both tables — sha256 of transport plan intent
--   4. Indexes for governance audit queries
-- =============================================================================

PRAGMA foreign_keys = ON;

-- lp_args_json on both tables
ALTER TABLE efos_print_jobs ADD COLUMN lp_args_json TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN lp_args_json TEXT;

-- transport_plan_json on jobs (already exists on manifests from migration 121)
ALTER TABLE efos_print_jobs ADD COLUMN transport_plan_json TEXT;

-- transport_plan_hash on both tables
ALTER TABLE efos_print_jobs ADD COLUMN transport_plan_hash TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN transport_plan_hash TEXT;

-- Indexes for governance audit queries
CREATE INDEX IF NOT EXISTS idx_epj_transport_hash ON efos_print_jobs(transport_options_hash);
CREATE INDEX IF NOT EXISTS idx_epj_plan_hash ON efos_print_jobs(transport_plan_hash);
CREATE INDEX IF NOT EXISTS idx_epm_plan_hash ON efos_print_manifests(transport_plan_hash);
