-- Migration 179: Tail Anchor — On-chain Verification Support
--
-- Extends tail anchor batches with anchor_mode configuration and
-- verification result columns. Creates an append-only audit table
-- for all on-chain verification attempts.
--
-- anchor_mode: "evm.event" (parse logs) | "evm.calldata" (parse tx input)
-- onchain_verified_ok: latest verification result (0/1/NULL=never checked)
-- efos_chain_tx_verifications: immutable audit trail of every check

-- ── Batch-level anchor config + verification columns ──────────

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN anchor_mode TEXT;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN anchor_contract_address TEXT;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN anchor_event_sig TEXT;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN onchain_verified_ok INTEGER;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN onchain_verified_at TEXT;

ALTER TABLE efos_tail_anchor_batches
  ADD COLUMN onchain_verified_error TEXT;

-- ── Append-only verification audit table ──────────────────────

CREATE TABLE IF NOT EXISTS efos_chain_tx_verifications (
  verification_id TEXT PRIMARY KEY,

  batch_id        TEXT NOT NULL,
  chain_id        TEXT NOT NULL,
  network         TEXT NOT NULL,
  tx_hash         TEXT NOT NULL,

  anchor_mode              TEXT NOT NULL,
  anchor_contract_address  TEXT,
  anchor_event_sig         TEXT,

  expected_merkle_root     TEXT NOT NULL,
  expected_payload_sha256  TEXT NOT NULL,

  extracted_merkle_root    TEXT,
  extracted_payload_sha256 TEXT,

  ok            INTEGER NOT NULL,
  error_code    TEXT,
  error_message TEXT,

  checked_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chain_tx_verify_batch
  ON efos_chain_tx_verifications(batch_id, checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_chain_tx_verify_tx
  ON efos_chain_tx_verifications(tx_hash);
