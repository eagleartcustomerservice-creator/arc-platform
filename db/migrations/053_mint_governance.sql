-- ================================================================
-- 053 Mint Governance
-- Rate limiting, cost tracking, and monitoring for mint operations.
-- Prevents uncontrolled gas spend on the blockchain.
-- ================================================================

-- Mint operation audit log
CREATE TABLE IF NOT EXISTS mint_operations (
  mint_id TEXT PRIMARY KEY,
  token_id TEXT,
  master_id TEXT,
  requested_by TEXT NOT NULL,
  tx_hash TEXT,
  gas_used_wei TEXT,
  gas_price_gwei TEXT,
  estimated_cost_usd REAL,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending','submitted','confirmed','failed')),
  error_message TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  confirmed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_mint_operations_status ON mint_operations(status);
CREATE INDEX IF NOT EXISTS idx_mint_operations_requested_by ON mint_operations(requested_by);
CREATE INDEX IF NOT EXISTS idx_mint_operations_created_at ON mint_operations(created_at);

-- Per-user daily mint rate limits
CREATE TABLE IF NOT EXISTS mint_rate_limits (
  person_id TEXT PRIMARY KEY,
  daily_mint_count INTEGER DEFAULT 0,
  daily_reset_at TEXT,
  lifetime_mint_count INTEGER DEFAULT 0
);
