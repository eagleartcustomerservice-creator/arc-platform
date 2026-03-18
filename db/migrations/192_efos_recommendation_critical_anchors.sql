-- EFOS Recommendation Critical Anchors — Mismatch → Anchor Job linkage
--
-- When an attestation verification detects a mismatch, EFOS immediately:
--   1. Raises an efos_incidents row (immutability_breach)
--   2. Appends an ops-ledger event (the breach becomes part of the hash chain)
--   3. Creates a critical anchor job (efos_anchor_jobs, kind='critical_mismatch_anchor')
--      committing the ops-ledger head at breach time to an on-chain anchor.
--
-- This table is the join record that links a mismatch event to its anchor job,
-- storing the exact ops-ledger head snapshot and Merkle root that was anchored.
-- The UI uses it to show "Anchor Ready / Submitted / Confirmed" badges.

CREATE TABLE IF NOT EXISTS efos_recommendation_critical_anchors (
  id                    TEXT    PRIMARY KEY,               -- rca_<uuid>

  -- What triggered this anchor
  recommendation_id     TEXT    NOT NULL,
  attestation_id        TEXT    NOT NULL,
  incident_id           TEXT    NOT NULL,                  -- efos_incidents.id

  -- The prepared anchor job
  anchor_job_id         TEXT    NOT NULL,                  -- efos_anchor_jobs.id
  chain_key             TEXT    NOT NULL,                  -- e.g. "polygon:mainnet"

  -- Ops-ledger head snapshot at the time of anchoring
  ops_ledger_seq        INTEGER NOT NULL,
  ops_ledger_head_hash  TEXT    NOT NULL,                  -- leaf = head hash

  -- Commitment
  merkle_root           TEXT    NOT NULL,                  -- sha256 hex (single leaf → = head_hash)
  commitment_hash       TEXT    NOT NULL,                  -- sha256 of canonical commitment payload

  created_at            TEXT    NOT NULL
);

-- Fast lookup by recommendation_id for the list query JOIN
CREATE INDEX IF NOT EXISTS idx_rca_recommendation_id
ON efos_recommendation_critical_anchors(recommendation_id, created_at DESC);

-- Fast lookup by anchor_job_id for the verify-onchain callback
CREATE INDEX IF NOT EXISTS idx_rca_anchor_job_id
ON efos_recommendation_critical_anchors(anchor_job_id);

-- Fast lookup by incident_id for incident drilldown
CREATE INDEX IF NOT EXISTS idx_rca_incident_id
ON efos_recommendation_critical_anchors(incident_id);
