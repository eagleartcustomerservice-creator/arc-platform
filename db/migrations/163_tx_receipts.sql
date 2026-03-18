-- Migration 163: EFOS Tx Receipts — authoritative receipt persistence
--
-- One row per mined transaction. Source of truth for gas cost analytics.
-- The receipt worker polls unmined tx_attempts, fetches receipts from the RPC,
-- and upserts here. cost_wei is derived: gasUsed * effectiveGasPrice.

CREATE TABLE IF NOT EXISTS efos_tx_receipts (
  tx_hash                TEXT PRIMARY KEY,          -- 0x...
  chain_key              TEXT NOT NULL,

  status                 INTEGER NOT NULL,          -- 1 success, 0 fail
  block_number           INTEGER NOT NULL,
  transaction_index      INTEGER NOT NULL,

  gas_used               TEXT NOT NULL,             -- bigint decimal string
  effective_gas_price    TEXT NOT NULL,             -- bigint decimal string (wei)
  cumulative_gas_used    TEXT DEFAULT NULL,         -- optional bigint string

  cost_wei               TEXT NOT NULL,             -- gasUsed * effectiveGasPrice (bigint string)

  contract_address       TEXT DEFAULT NULL,
  logs_bloom             TEXT DEFAULT NULL,

  fetched_at             TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tx_receipts_chain_block
  ON efos_tx_receipts(chain_key, block_number DESC);
