-- Migration 150: EFOS Ops Ledger Events
--
-- Append-only stream of signed attestation leaves for the Merkle tail anchor.
-- Each leaf_sha256 = attestation_sha256 from efos_derivative_verify_attestations.
-- The tail batch builder reads unbatched events and computes a Merkle root.

CREATE TABLE IF NOT EXISTS efos_ops_ledger_events (
  id            TEXT PRIMARY KEY,              -- ole_<uuid>
  kind          TEXT NOT NULL,                 -- 'derivative.verify.attestation.v1'
  subject_type  TEXT NOT NULL,                 -- 'derivative_job'
  subject_id    TEXT NOT NULL,                 -- dj_... / job_id
  leaf_sha256   TEXT NOT NULL,                 -- attestation_sha256 (the leaf hash)
  evidence_ref  TEXT DEFAULT NULL,             -- attestation id (dva_...)
  created_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ole_time
  ON efos_ops_ledger_events(created_at ASC);

CREATE INDEX IF NOT EXISTS idx_ole_subject
  ON efos_ops_ledger_events(subject_type, subject_id);
