-- Migration 013: Blockchain Integration Layer (Optional NFT Attestation)
-- Sprint 5: Polygon NFT minting with IPFS metadata
-- Status: Blockchain is OPTIONAL - system works perfectly without it

-- Add blockchain attestation fields to tokens table
ALTER TABLE tokens ADD COLUMN nft_contract_address TEXT;
ALTER TABLE tokens ADD COLUMN nft_token_id TEXT; -- On-chain token ID (may differ from our token_id)
ALTER TABLE tokens ADD COLUMN nft_chain TEXT CHECK(nft_chain IN ('polygon','polygon-mumbai','ethereum','base'));
ALTER TABLE tokens ADD COLUMN ipfs_metadata_uri TEXT; -- ipfs://QmXXX or https://ipfs.io/ipfs/QmXXX
ALTER TABLE tokens ADD COLUMN blockchain_minted_at TEXT;
ALTER TABLE tokens ADD COLUMN blockchain_tx_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_tokens_nft_contract ON tokens(nft_contract_address);
CREATE INDEX IF NOT EXISTS idx_tokens_nft_chain ON tokens(nft_chain);
CREATE INDEX IF NOT EXISTS idx_tokens_blockchain_minted ON tokens(blockchain_minted_at);

-- Blockchain mint queue (async job tracking)
CREATE TABLE IF NOT EXISTS blockchain_mint_queue (
  queue_id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL,
  priority INTEGER DEFAULT 5, -- 1 (highest) to 10 (lowest)
  state TEXT NOT NULL CHECK(state IN ('pending','processing','completed','failed','abandoned')),

  -- Metadata snapshot
  metadata_json TEXT, -- IPFS metadata to upload
  ipfs_uri TEXT, -- Result after pinning

  -- Blockchain tx tracking
  tx_hash TEXT,
  block_number INTEGER,
  nft_token_id TEXT, -- On-chain token ID assigned

  -- Retry logic
  attempts INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 5,
  last_error TEXT,
  last_attempt_at TEXT,
  next_retry_at TEXT, -- Exponential backoff timestamp

  -- Timestamps
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,

  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mint_queue_state ON blockchain_mint_queue(state);
CREATE INDEX IF NOT EXISTS idx_mint_queue_priority ON blockchain_mint_queue(priority, created_at);
CREATE INDEX IF NOT EXISTS idx_mint_queue_next_retry ON blockchain_mint_queue(next_retry_at);
CREATE INDEX IF NOT EXISTS idx_mint_queue_token ON blockchain_mint_queue(token_id);

-- Blockchain event log (audit trail for sync jobs)
CREATE TABLE IF NOT EXISTS blockchain_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK(event_type IN ('mint','transfer','burn','metadata_update')),
  token_id TEXT NOT NULL,
  tx_hash TEXT,
  block_number INTEGER,
  chain TEXT NOT NULL,
  event_data TEXT, -- JSON blob
  detected_at TEXT NOT NULL DEFAULT (datetime('now')),
  synced BOOLEAN DEFAULT 0,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_blockchain_events_type ON blockchain_events(event_type);
CREATE INDEX IF NOT EXISTS idx_blockchain_events_token ON blockchain_events(token_id);
CREATE INDEX IF NOT EXISTS idx_blockchain_events_synced ON blockchain_events(synced);
CREATE INDEX IF NOT EXISTS idx_blockchain_events_tx ON blockchain_events(tx_hash);

-- Platform blockchain configuration
INSERT OR IGNORE INTO platform_config (config_key, config_value, value_type, description, updated_at)
VALUES
  ('blockchain_enabled', 'false', 'boolean', 'Enable blockchain NFT minting', datetime('now')),
  ('blockchain_network', 'polygon-mumbai', 'string', 'Target blockchain network', datetime('now')),
  ('nft_contract_address', '', 'string', 'Deployed NFT contract address', datetime('now')),
  ('ipfs_provider', 'pinata', 'string', 'IPFS pinning service (pinata or ipfs-node)', datetime('now')),
  ('blockchain_mint_batch_size', '10', 'number', 'Max mints to process per job run', datetime('now')),
  ('blockchain_retry_backoff_minutes', '5', 'number', 'Initial retry delay in minutes', datetime('now'));
