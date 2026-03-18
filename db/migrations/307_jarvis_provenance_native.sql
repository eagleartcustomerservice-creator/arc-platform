-- Cortex Provenance-Native AI: recommendation links, risk assessments, case files, PoQ certificates

CREATE TABLE IF NOT EXISTS cortex_recommendation_links (
  link_id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES cortex_runs(run_id),
  recommendation_id TEXT NOT NULL,
  attestation_hash TEXT,
  ops_ledger_seq INTEGER,
  evidence_refs_json TEXT DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cortex_rec_links_run ON cortex_recommendation_links(run_id);
CREATE INDEX IF NOT EXISTS idx_cortex_rec_links_rec ON cortex_recommendation_links(recommendation_id);

CREATE TABLE IF NOT EXISTS cortex_risk_assessments (
  assessment_id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES cortex_runs(run_id),
  printer_id TEXT NOT NULL,
  overall_score REAL NOT NULL,
  calibration_age_days REAL DEFAULT 0,
  incident_recurrence INTEGER DEFAULT 0,
  drift_severity REAL DEFAULT 0,
  nozzle_health REAL DEFAULT 1.0,
  profile_mismatch REAL DEFAULT 0,
  factors_json TEXT DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cortex_risk_printer ON cortex_risk_assessments(printer_id);

CREATE TABLE IF NOT EXISTS cortex_case_files (
  case_file_id TEXT PRIMARY KEY,
  run_id TEXT REFERENCES cortex_runs(run_id),
  incident_id TEXT,
  printer_id TEXT,
  evidence_hash TEXT NOT NULL,
  evidence_bundle_json TEXT NOT NULL DEFAULT '{}',
  root_cause_hypothesis TEXT,
  suggested_actions_json TEXT DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','investigating','resolved','escalated')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_cortex_case_incident ON cortex_case_files(incident_id);
CREATE INDEX IF NOT EXISTS idx_cortex_case_printer ON cortex_case_files(printer_id);

CREATE TABLE IF NOT EXISTS cortex_poq_certificates (
  certificate_id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  cms_session_id TEXT,
  render_fingerprint TEXT,
  manifest_hash TEXT,
  calibration_snapshot_json TEXT DEFAULT '{}',
  drift_state_json TEXT DEFAULT '{}',
  stage_checksums_json TEXT DEFAULT '{}',
  attestation_hash TEXT,
  merkle_root TEXT,
  chain_tx_hash TEXT,
  certificate_hash TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked','expired')),
  revoked_at TEXT,
  revocation_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cortex_poq_job ON cortex_poq_certificates(job_id);
CREATE INDEX IF NOT EXISTS idx_cortex_poq_status ON cortex_poq_certificates(status);
