-- Ops Ledger Anchor Batches — On-chain commitment of the global ops hash chain head.
--
-- Each batch captures a snapshot of the ops ledger head (seq + hash),
-- computes a single-leaf Merkle root, and anchors it on-chain using
-- the same EVM contract as tail anchor batches.
--
-- Separate table from tail anchors because the semantics differ:
-- single global leaf vs multi-attestation leaves.

CREATE TABLE IF NOT EXISTS efos_ops_ledger_anchor_batches (
  batch_id            TEXT    PRIMARY KEY,

  -- Ops ledger head snapshot
  head_seq            INTEGER NOT NULL,
  head_event_hash     TEXT    NOT NULL,

  -- Merkle commitment (single leaf → root = leaf_hash)
  leaf_hash           TEXT    NOT NULL,
  merkle_root         TEXT    NOT NULL,

  -- Payload
  payload_json        TEXT    NOT NULL,
  payload_sha256      TEXT    NOT NULL,

  -- Lifecycle
  status              TEXT    NOT NULL CHECK (status IN ('created','submitted','confirmed','failed')),
  tx_hash             TEXT,
  submitted_at        TEXT,
  confirmed_at        TEXT,

  -- Chain context
  chain_id            TEXT    NOT NULL,
  network             TEXT    NOT NULL,
  cadence             TEXT    NOT NULL,
  window_end_at       TEXT    NOT NULL,
  created_at          TEXT    NOT NULL,

  -- Anchor config snapshot (immutable once written)
  anchor_mode              TEXT,
  anchor_contract_address  TEXT,
  anchor_event_sig         TEXT,
  anchor_fn_sig            TEXT,
  chain_registry_version   INTEGER,
  rpc_provider_key         TEXT,
  anchor_config_json       TEXT,
  anchor_config_hash       TEXT,

  -- On-chain verification state
  onchain_verified_ok      INTEGER,
  onchain_verified_at      TEXT,
  onchain_verified_error   TEXT
);

CREATE INDEX IF NOT EXISTS idx_ops_ledger_anchor_batches_created
ON efos_ops_ledger_anchor_batches(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_ledger_anchor_batches_status
ON efos_ops_ledger_anchor_batches(status, window_end_at DESC);

CREATE INDEX IF NOT EXISTS idx_ops_ledger_anchor_batches_head
ON efos_ops_ledger_anchor_batches(head_event_hash, chain_id, network, cadence);
