-- Certification Revocation Migration
-- Adds revocation columns to optical_certifications table

-- ============================================================================
-- Revocation Columns
-- ============================================================================

ALTER TABLE optical_certifications ADD COLUMN revoked_at TEXT;
-- Timestamp when certificate was revoked

ALTER TABLE optical_certifications ADD COLUMN revoked_by TEXT;
-- Person ID who revoked the certificate

ALTER TABLE optical_certifications ADD COLUMN revocation_reason TEXT;
-- Reason for revocation

-- Index for revocation lookups
CREATE INDEX IF NOT EXISTS idx_optical_certifications_revoked
  ON optical_certifications(revoked_at) WHERE revoked_at IS NOT NULL;

-- Foreign key for revoked_by
CREATE INDEX IF NOT EXISTS idx_optical_certifications_revoked_by
  ON optical_certifications(revoked_by) WHERE revoked_by IS NOT NULL;
