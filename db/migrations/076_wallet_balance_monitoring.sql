-- Wallet Balance Monitoring Migration
-- Creates table for tracking operator wallet balance history

-- ============================================================================
-- Wallet Balance History Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS wallet_balance_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wallet_address TEXT NOT NULL,  -- Operator wallet address
  balance_matic TEXT NOT NULL,   -- Balance in MATIC (stored as string to preserve precision)
  network TEXT NOT NULL,         -- Network (e.g., 'polygon', 'polygon-amoy')
  checked_at TEXT NOT NULL       -- Timestamp when balance was checked
);

-- Index for wallet lookups
CREATE INDEX IF NOT EXISTS idx_wallet_balance_history_wallet
  ON wallet_balance_history(wallet_address, checked_at DESC);

-- Index for time-based queries
CREATE INDEX IF NOT EXISTS idx_wallet_balance_history_time
  ON wallet_balance_history(checked_at DESC);
