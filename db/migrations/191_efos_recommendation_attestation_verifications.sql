-- EFOS Recommendation Attestation Verifications
--
-- Immutable audit trail: every verify call writes a row recording
-- stored vs expected hashes.  On mismatch, the verify endpoint
-- auto-raises an efos_incidents row (dedupe via incident_key).

CREATE TABLE IF NOT EXISTS efos_recommendation_attestation_verifications (
  verification_id           TEXT PRIMARY KEY,            -- rcv_<uuid>
  recommendation_id         TEXT NOT NULL,
  attestation_id            TEXT NOT NULL,

  -- Stored hashes (from the attestation row at verify time)
  stored_payload_sha256     TEXT NOT NULL,
  stored_rec_sha256         TEXT NOT NULL,
  stored_evidence_sha256    TEXT NOT NULL,

  -- Expected hashes (recomputed from live recommendation_json + evidence_json)
  expected_payload_sha256   TEXT NOT NULL,
  expected_rec_sha256       TEXT NOT NULL,
  expected_evidence_sha256  TEXT NOT NULL,

  matches                   INTEGER NOT NULL,            -- 1 = pass, 0 = mismatch
  verifier                  TEXT NOT NULL,                -- "api" | "api:bulk" | "system"
  incident_id               TEXT,                        -- set when mismatch triggers incident
  verified_at               TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rcv_recid_verified_at
ON efos_recommendation_attestation_verifications(recommendation_id, verified_at DESC);

CREATE INDEX IF NOT EXISTS idx_rcv_attid_verified_at
ON efos_recommendation_attestation_verifications(attestation_id, verified_at DESC);
