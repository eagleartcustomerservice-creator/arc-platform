PRAGMA foreign_keys = ON;

-- Bind certifications to immutable digest, capture session context, and calibration context.
ALTER TABLE optical_certifications ADD COLUMN asset_digest_sha256 TEXT;
ALTER TABLE optical_certifications ADD COLUMN digest_source TEXT;
ALTER TABLE optical_certifications ADD COLUMN capture_session_id TEXT;
ALTER TABLE optical_certifications ADD COLUMN capture_session_snapshot_json TEXT;
ALTER TABLE optical_certifications ADD COLUMN calibration_context_json TEXT;
ALTER TABLE optical_certifications ADD COLUMN certificate_payload_hash TEXT;
ALTER TABLE optical_certifications ADD COLUMN verification_url TEXT;
ALTER TABLE optical_certifications ADD COLUMN qr_payload TEXT;
ALTER TABLE optical_certifications ADD COLUMN pdf_generated_at TEXT;

CREATE INDEX IF NOT EXISTS idx_cert_digest_sha256 ON optical_certifications(asset_digest_sha256);
CREATE INDEX IF NOT EXISTS idx_cert_capture_session ON optical_certifications(capture_session_id);
CREATE INDEX IF NOT EXISTS idx_cert_payload_hash ON optical_certifications(certificate_payload_hash);
