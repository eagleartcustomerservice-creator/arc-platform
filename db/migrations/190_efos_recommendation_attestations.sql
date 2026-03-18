-- EFOS Recommendation Attestations
--
-- Forensic immutability layer: each attestation captures a deterministic
-- snapshot of a recommendation's payload at a point in time.
--
-- The envelope pattern:
--   1. Hash recommendation_json → rec_sha256
--   2. Hash evidence_json       → evidence_sha256
--   3. Build envelope { schema_version, recommendation_id, rec_sha256, evidence_sha256 }
--   4. canonicalStringify(envelope) → payload_json
--   5. sha256(payload_json)         → payload_sha256
--
-- UNIQUE(recommendation_id, payload_sha256) ensures idempotent attestation:
-- attesting the same snapshot twice is a no-op.

CREATE TABLE IF NOT EXISTS efos_recommendation_attestations (
  attestation_id      TEXT  PRIMARY KEY,             -- att_<uuid>
  recommendation_id   TEXT  NOT NULL,                -- FK → efos_recommendations
  schema_version      INTEGER NOT NULL DEFAULT 1,    -- envelope schema version
  rec_sha256          TEXT  NOT NULL,                -- sha256(recommendation_json)
  evidence_sha256     TEXT  NOT NULL,                -- sha256(evidence_json)
  payload_json        TEXT  NOT NULL,                -- canonical envelope JSON
  payload_sha256      TEXT  NOT NULL,                -- sha256(payload_json) — the attestation hash
  created_by          TEXT  NOT NULL,                -- "system"|"operator"|"ai" — who triggered
  created_at          TEXT  NOT NULL,

  UNIQUE(recommendation_id, payload_sha256)
);

CREATE INDEX IF NOT EXISTS idx_rec_attestations_rec_id
ON efos_recommendation_attestations(recommendation_id, created_at DESC);
