-- Migration 008c: EFA Optical Precision Certification System
-- Sprint 2.75: Museum-grade certification with physical + digital certificates

-- Optical Precision Certifications
CREATE TABLE IF NOT EXISTS optical_certifications (
  certificate_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL UNIQUE,
  certificate_number TEXT NOT NULL UNIQUE, -- e.g., "EFA-OPC-2024-00001"
  fidelity_score INTEGER NOT NULL CHECK(fidelity_score BETWEEN 1 AND 100),
  precision_level INTEGER NOT NULL CHECK(precision_level BETWEEN 1 AND 5), -- 1=basic, 5=museum

  -- Capture conditions
  light_temperature_k INTEGER, -- 5200K
  color_profile TEXT,
  camera_system TEXT,
  lens_spec TEXT,
  polarization_applied BOOLEAN DEFAULT 0,
  dynamic_range_stops REAL,

  -- Quality metrics
  color_accuracy_delta_e REAL, -- Delta-E < 2 is excellent
  resolution_ppi INTEGER,
  sharpness_score REAL,
  grain_preservation_score REAL,

  -- Certification metadata
  certifying_technician_person_id TEXT,
  certification_date TEXT NOT NULL,
  expires_at TEXT, -- Optional: certificates can expire

  -- Physical certificate info
  physical_certificate_issued BOOLEAN DEFAULT 0,
  physical_certificate_number TEXT,
  qr_code_hash TEXT,
  nfc_tag_id TEXT,

  -- Reproduction authorization
  print_authorized BOOLEAN DEFAULT 1,
  max_edition_size INTEGER, -- NULL = unlimited
  commercial_license_eligible BOOLEAN DEFAULT 0,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(certifying_technician_person_id) REFERENCES people(person_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cert_number ON optical_certifications(certificate_number);
CREATE INDEX IF NOT EXISTS idx_cert_master ON optical_certifications(master_id);
CREATE INDEX IF NOT EXISTS idx_cert_precision ON optical_certifications(precision_level);
CREATE INDEX IF NOT EXISTS idx_cert_qr ON optical_certifications(qr_code_hash);

-- Certification verification log (for QR/NFC scans)
CREATE TABLE IF NOT EXISTS certification_verifications (
  verification_id TEXT PRIMARY KEY,
  certificate_id TEXT NOT NULL,
  verification_method TEXT NOT NULL CHECK(verification_method IN ('qr_scan','nfc_tap','web_lookup','api')),
  verifier_ip TEXT,
  verified_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(certificate_id) REFERENCES optical_certifications(certificate_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_verifications_cert ON certification_verifications(certificate_id);
CREATE INDEX IF NOT EXISTS idx_verifications_date ON certification_verifications(verified_at);
