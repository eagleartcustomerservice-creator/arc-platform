-- PDF Digital Signature Keys Migration
-- Creates table for storing RSA key pairs used for PDF signing

-- ============================================================================
-- PDF Signing Keys Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS pdf_signing_keys (
  key_id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,    -- PEM-encoded RSA-2048 public key
  private_key TEXT NOT NULL,   -- PEM-encoded RSA-2048 private key (encrypted at rest in production)
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,    -- Key rotation support (1-year expiry)
  rotated_at TEXT              -- Timestamp when key was rotated out
);

-- Index for finding active keys (sorted by expiry date)
CREATE INDEX IF NOT EXISTS idx_pdf_signing_keys_active
  ON pdf_signing_keys(expires_at DESC);

-- Index for key lookup
CREATE INDEX IF NOT EXISTS idx_pdf_signing_keys_key_id
  ON pdf_signing_keys(key_id);

-- ============================================================================
-- Update optical_certifications for signature metadata
-- ============================================================================

ALTER TABLE optical_certifications ADD COLUMN pdf_signature_key_id TEXT;
-- Key ID used to sign the PDF

ALTER TABLE optical_certifications ADD COLUMN pdf_signature TEXT;
-- Base64-encoded signature (stored for audit trail)

ALTER TABLE optical_certifications ADD COLUMN pdf_signed_at TEXT;
-- Timestamp when PDF was signed

-- Index for signature lookups
CREATE INDEX IF NOT EXISTS idx_optical_certifications_signature
  ON optical_certifications(pdf_signature_key_id) WHERE pdf_signature_key_id IS NOT NULL;
