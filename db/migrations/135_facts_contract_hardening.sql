-- Migration 135: Facts Contract Hardening
--
-- Adds columns required by the Facts Contract spec:
-- - format_family: concrete format identity (jpeg|png|tiff|webp|psd|raw|unknown)
-- - declared_mime: what the uploader claimed (for spoof detection audit)
-- - spoof_detected: flag raised when sniffed_mime != declared_mime
-- - icc_profile_hash: SHA-256 of the raw ICC profile bytes
-- - error_code: structured failure code (spoof_detected|decode_failed|too_large|timeout|io_error)
-- - analyzer_version: version tag for idempotency / reanalysis

ALTER TABLE asset_master_facts ADD COLUMN format_family TEXT NOT NULL DEFAULT 'unknown'
  CHECK(format_family IN ('jpeg','png','tiff','webp','avif','psd','raw','unknown'));

ALTER TABLE asset_master_facts ADD COLUMN declared_mime TEXT;

ALTER TABLE asset_master_facts ADD COLUMN spoof_detected INTEGER NOT NULL DEFAULT 0;

ALTER TABLE asset_master_facts ADD COLUMN icc_profile_hash TEXT;

ALTER TABLE asset_master_facts ADD COLUMN error_code TEXT;

ALTER TABLE asset_master_facts ADD COLUMN analyzer_version TEXT NOT NULL DEFAULT 'v1';

-- Index for querying by format_family (future: derivative planner uses this)
CREATE INDEX IF NOT EXISTS idx_amf_format_family ON asset_master_facts(format_family);

-- Index for spoof audit queries
CREATE INDEX IF NOT EXISTS idx_amf_spoof ON asset_master_facts(spoof_detected) WHERE spoof_detected = 1;
