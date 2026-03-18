-- Migration 128: Attestation events table + chain anchor hash columns
--
-- 1. efos_attestation_events — dedicated governance event log for attestations
-- 2. chain_anchor_json + chain_anchor_hash on efos_anchor_attestations
--    for deterministic immutability comparison

CREATE TABLE IF NOT EXISTS efos_attestation_events (
  event_id TEXT PRIMARY KEY,
  attestation_id TEXT NOT NULL,
  job_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  at TEXT NOT NULL,
  by TEXT,
  details_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_att_events_attestation_id ON efos_attestation_events(attestation_id);
CREATE INDEX IF NOT EXISTS idx_att_events_job_id ON efos_attestation_events(job_id);
CREATE INDEX IF NOT EXISTS idx_att_events_event_type ON efos_attestation_events(event_type);

ALTER TABLE efos_anchor_attestations ADD COLUMN chain_anchor_json TEXT;
ALTER TABLE efos_anchor_attestations ADD COLUMN chain_anchor_hash TEXT;
