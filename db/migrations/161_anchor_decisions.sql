-- Migration 161: EFOS Anchor Decisions
--
-- Immutable decision audit log for AnchorSupervisorV2.
-- Every automation step (wait / rebroadcast / replace / raise_incident / confirm / fail)
-- is hashed, persisted, and optionally linked to the Ops Ledger for chain-anchorability.
--
-- Determinism: decision_json is canonical (sorted keys, integer numerics).
-- Uniqueness: decision_sha256 is UNIQUE — identical decisions are rejected (idempotent).

CREATE TABLE IF NOT EXISTS efos_anchor_decisions (
  id                    TEXT PRIMARY KEY,            -- ad_<hex16>
  anchor_job_id         TEXT NOT NULL,

  chain_key             TEXT NOT NULL,               -- e.g. "ethereum:mainnet"
  decision_kind         TEXT NOT NULL,               -- wait|rebroadcast|replace|raise_incident|confirm|fail
  decision_reason       TEXT NOT NULL,               -- tx_dropped|stuck|policy_gate|receipt_found|...

  decision_json         TEXT NOT NULL,               -- canonical JSON (deterministic)
  decision_sha256       TEXT NOT NULL,               -- sha256(decision_json bytes)

  created_at            TEXT NOT NULL,

  -- Optional forensic-tier linkage
  ops_ledger_event_id   TEXT DEFAULT NULL,
  attestation_id        TEXT DEFAULT NULL
);

CREATE INDEX IF NOT EXISTS idx_anchor_decisions_job
  ON efos_anchor_decisions(anchor_job_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_anchor_decisions_kind
  ON efos_anchor_decisions(decision_kind, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_anchor_decisions_hash
  ON efos_anchor_decisions(decision_sha256);
