-- Blockchain Event Monitoring Migration
-- Creates tables for storing blockchain contract events and monitoring metadata
-- Note: This creates blockchain_contract_events (different from blockchain_events in migration 016)

-- ============================================================================
-- Blockchain Contract Events Table (event listener data)
-- ============================================================================

CREATE TABLE IF NOT EXISTS blockchain_contract_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_name TEXT NOT NULL,              -- Event name (e.g., 'MasterworkMinted', 'CertificateAnchored')
  contract_address TEXT NOT NULL,        -- Contract that emitted the event
  transaction_hash TEXT NOT NULL UNIQUE, -- Transaction hash (unique per event)
  block_number INTEGER NOT NULL,         -- Block number where event occurred
  block_timestamp INTEGER NOT NULL,      -- Block timestamp (Unix epoch)
  event_args TEXT NOT NULL,              -- JSON-encoded event arguments
  created_at TEXT NOT NULL               -- When event was recorded in database
);

-- Indexes for event queries
CREATE INDEX IF NOT EXISTS idx_blockchain_contract_events_block_number
  ON blockchain_contract_events(block_number DESC);

CREATE INDEX IF NOT EXISTS idx_blockchain_contract_events_event_name
  ON blockchain_contract_events(event_name, block_number DESC);

CREATE INDEX IF NOT EXISTS idx_blockchain_contract_events_contract
  ON blockchain_contract_events(contract_address, block_number DESC);

CREATE INDEX IF NOT EXISTS idx_blockchain_contract_events_tx_hash
  ON blockchain_contract_events(transaction_hash);

-- ============================================================================
-- Blockchain Metadata Table
-- ============================================================================

CREATE TABLE IF NOT EXISTS blockchain_metadata (
  key TEXT PRIMARY KEY,    -- Metadata key (e.g., 'last_processed_block')
  value TEXT NOT NULL,     -- Metadata value
  updated_at TEXT NOT NULL -- Last update timestamp
);

-- Insert initial last_processed_block if not exists
INSERT OR IGNORE INTO blockchain_metadata (key, value, updated_at)
VALUES ('last_processed_block', '0', datetime('now'));
