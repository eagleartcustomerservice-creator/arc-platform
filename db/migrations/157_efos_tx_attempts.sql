-- Migration 157: EFOS Tx Attempts — immutable audit log of every broadcast attempt
-- One row per broadcast; multiple rows allowed if a job is resubmitted with bumped fees.
-- raw_tx_hex: full signed serialised transaction (0x-prefixed)
-- simulation_json: stored eth_call + estimateGas details for forensic review

CREATE TABLE IF NOT EXISTS efos_tx_attempts (
  id           TEXT PRIMARY KEY,          -- txa_<uuid>
  anchor_job_id TEXT NOT NULL,

  chain_key    TEXT NOT NULL,
  signer_id    TEXT NOT NULL,             -- FK efos_signers.id
  from_address TEXT NOT NULL,

  nonce        INTEGER NOT NULL,
  to_address   TEXT NOT NULL,
  value_wei    TEXT NOT NULL,             -- bigint as decimal string

  -- EIP-1559 fee fields
  gas_limit    INTEGER NOT NULL,
  max_fee_per_gas_wei          TEXT NOT NULL,
  max_priority_fee_per_gas_wei TEXT NOT NULL,

  data_hex     TEXT NOT NULL,             -- calldata submitted
  raw_tx_hex   TEXT NOT NULL,             -- full signed tx
  tx_hash      TEXT NOT NULL,             -- 0x-prefixed keccak256 of raw_tx_hex

  simulation_json TEXT DEFAULT NULL,      -- eth_call + estimateGas evidence

  created_at   TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tx_attempts_anchor
  ON efos_tx_attempts(anchor_job_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tx_attempts_hash
  ON efos_tx_attempts(tx_hash);
