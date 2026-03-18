-- Migration 149: EFOS Derivative Verify Attestations
--
-- Stores tamper-evident attestation records for readback verify runs.
-- One attestation per verify_run (unique constraint).
-- Linkage columns (ops_ledger_event_id, tail_batch_id, anchor_job_id, tx_hash)
-- are back-filled asynchronously as each phase completes.

CREATE TABLE IF NOT EXISTS efos_derivative_verify_attestations (
  id                    TEXT PRIMARY KEY,               -- dva_<uuid>
  derivative_job_id     TEXT NOT NULL,
  verify_run_id         TEXT NOT NULL,

  -- Canonical attestation payload
  attestation_sha256    TEXT NOT NULL,                  -- sha256(canonical_json without sig)
  attestation_json      TEXT NOT NULL,                  -- full canonical JSON incl. signature
  signature_b64         TEXT NOT NULL,                  -- Ed25519 over attestation_sha256 bytes
  key_id                TEXT NOT NULL,                  -- signing pubkey id

  -- Failure evidence digest
  failures_sha256       TEXT NOT NULL,                  -- sha256(canonical failures array JSON)
  evidence_json         TEXT NOT NULL,                  -- full failure rows stored here

  created_at            TEXT NOT NULL,

  -- Anchoring linkage (back-filled later)
  ops_ledger_event_id   TEXT DEFAULT NULL,              -- ole_<uuid>
  tail_batch_id         TEXT DEFAULT NULL,              -- olb_<uuid>
  anchor_job_id         TEXT DEFAULT NULL,              -- aj_<uuid>
  tx_hash               TEXT DEFAULT NULL               -- on-chain tx hash
);

-- One attestation per verify run
CREATE UNIQUE INDEX IF NOT EXISTS uq_dva_run
  ON efos_derivative_verify_attestations(verify_run_id);

CREATE INDEX IF NOT EXISTS idx_dva_job
  ON efos_derivative_verify_attestations(derivative_job_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dva_ole
  ON efos_derivative_verify_attestations(ops_ledger_event_id)
  WHERE ops_ledger_event_id IS NOT NULL;
