-- Migration 127: Anchor Attestation — chain-agnostic attestation layer
--
-- Creates efos_anchor_attestations table for portable signed commitments
-- and adds attestation_id FK column on efos_print_jobs.

CREATE TABLE IF NOT EXISTS efos_anchor_attestations (
  attestation_id TEXT PRIMARY KEY,
  attestation_version TEXT NOT NULL,  -- 'efos.anchor_attestation.v1'

  job_id TEXT NOT NULL,
  manifest_id TEXT NOT NULL,

  -- Commitments (copied from manifest for portability)
  merkle_root_sha256 TEXT NOT NULL,
  manifest_hash TEXT NOT NULL,
  transport_options_hash TEXT NOT NULL,

  -- Engine provenance
  engine_build_id TEXT,
  engine_git_sha TEXT,

  -- Manifest signature (copied for portability)
  manifest_sig_alg TEXT,
  manifest_signature_b64 TEXT,
  manifest_pubkey_id TEXT,

  -- Attestation document + signature
  attestation_json TEXT NOT NULL,
  attestation_hash TEXT NOT NULL,
  attestation_sig_alg TEXT NOT NULL,
  attestation_signature_b64 TEXT NOT NULL,
  attestation_pubkey_id TEXT NOT NULL,
  attested_at TEXT NOT NULL,

  -- Chain binding (optional, filled later via POST anchor)
  chain TEXT,
  chain_network TEXT,
  chain_tx_hash TEXT,
  chain_anchor_type TEXT,
  anchored_at TEXT,

  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attestations_job_id ON efos_anchor_attestations(job_id);
CREATE INDEX IF NOT EXISTS idx_attestations_manifest_id ON efos_anchor_attestations(manifest_id);
CREATE INDEX IF NOT EXISTS idx_attestations_chain_tx ON efos_anchor_attestations(chain_tx_hash);

-- Add attestation_id reference column to jobs
ALTER TABLE efos_print_jobs ADD COLUMN attestation_id TEXT;
CREATE INDEX IF NOT EXISTS idx_jobs_attestation_id ON efos_print_jobs(attestation_id);
