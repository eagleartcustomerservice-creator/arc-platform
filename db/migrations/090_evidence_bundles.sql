-- Migration 090: Evidence Bundles
-- Sprint 2 — passport-scoped evidence tables.
-- These are distinct from capture_sessions_v2 (operational) and print_qc_reports (print floor).
-- These tables store the cryptographic evidence that travels with a Provenance Passport.

-- ── Capture Sessions (Evidence) ────────────────────────────────────────────
-- Passport-scoped capture session record. Linked to master_assets.
-- Separate from capture_sessions_v2 (operational Chroma workflow table).
CREATE TABLE IF NOT EXISTS evidence_capture_sessions (
  session_id                TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_asset_id           TEXT NOT NULL REFERENCES master_assets(master_id),
  operator_id               TEXT,                      -- person who ran the capture
  capture_device_fingerprint TEXT,                     -- e.g. camera serial + lens model
  lighting_profile          TEXT CHECK(lighting_profile IS NULL OR json_valid(lighting_profile)),
  polarization_profile      TEXT CHECK(polarization_profile IS NULL OR json_valid(polarization_profile)),
  notes                     TEXT,
  started_at                TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at              TEXT,
  created_at                TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ev_capture_master ON evidence_capture_sessions(master_asset_id);

-- ── Calibration Bundles ────────────────────────────────────────────────────
-- Color calibration data tied to a capture session.
CREATE TABLE IF NOT EXISTS calibration_bundles (
  bundle_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  session_id       TEXT NOT NULL REFERENCES evidence_capture_sessions(session_id),
  icc_profile_name TEXT,
  target_chart_id  TEXT,
  delta_e_stats    TEXT CHECK(delta_e_stats IS NULL OR json_valid(delta_e_stats)),
  calibrated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  calibration_hash TEXT NOT NULL               -- sha256(JCS(bundle metadata)) hex
);
CREATE INDEX IF NOT EXISTS idx_cal_bundle_session ON calibration_bundles(session_id);

-- ── QC Reports (Evidence) ─────────────────────────────────────────────────
-- Passport-scoped quality check report. Separate from print_qc_reports (print floor).
CREATE TABLE IF NOT EXISTS evidence_qc_reports (
  report_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  session_id             TEXT NOT NULL REFERENCES evidence_capture_sessions(session_id),
  checklist_json         TEXT NOT NULL CHECK(json_valid(checklist_json)),
  qc_photos_manifest_hash TEXT,                -- sha256 of photo evidence manifest
  qc_result              TEXT NOT NULL CHECK(qc_result IN ('pass','fail','conditional')),
  qc_signed_at           TEXT NOT NULL DEFAULT (datetime('now')),
  qc_signer_key_id       TEXT REFERENCES signer_keys(key_id),
  created_at             TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ev_qc_session ON evidence_qc_reports(session_id);
CREATE INDEX IF NOT EXISTS idx_ev_qc_result  ON evidence_qc_reports(qc_result);
