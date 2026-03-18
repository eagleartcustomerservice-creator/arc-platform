-- Migration 018: Allow Polygon Amoy chain value
-- Purpose: Align with docs/SPRINT5-VALIDATION-REPORT.md using BLOCKCHAIN_NETWORK=polygon-amoy
-- Note: SQLite requires table rebuild to modify CHECK constraints.
-- Temporarily disable FK checks for table rebuild (standard SQLite pattern).

PRAGMA foreign_keys = OFF;

CREATE TABLE tokens_new (
  token_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  edition_type TEXT NOT NULL CHECK(edition_type IN ('open','limited','master')),
  edition_size INTEGER,
  edition_number INTEGER,
  scarcity_multiplier REAL DEFAULT 1.0,
  rights_tier TEXT CHECK(rights_tier IN ('personal','commercial','institutional','full_transfer')),
  status TEXT NOT NULL DEFAULT 'minted' CHECK(status IN ('minted','reserved','sold','burned','locked')),
  price_usd REAL,
  royalty_percentage REAL DEFAULT 10.0,
  owner_person_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,

  -- Tier economics fields
  tier TEXT CHECK(tier IN ('OE-D','LE-D','ME-D')),
  base_price_usd REAL,
  demand_multiplier REAL DEFAULT 1.0,
  time_held_days INTEGER DEFAULT 0,
  holder_since TEXT,
  utility_level TEXT CHECK(utility_level IN ('viewer','member','steward')),

  -- Blockchain fields
  nft_contract_address TEXT,
  nft_token_id TEXT,
  nft_chain TEXT CHECK(nft_chain IN ('polygon','polygon-mumbai','polygon-amoy','ethereum','base')),
  ipfs_metadata_uri TEXT,
  blockchain_minted_at TEXT,
  blockchain_tx_hash TEXT,

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(owner_person_id) REFERENCES people(person_id) ON DELETE SET NULL
);

INSERT INTO tokens_new (
  token_id, master_id, edition_type, edition_size, edition_number,
  scarcity_multiplier, rights_tier, status, price_usd, royalty_percentage,
  owner_person_id, created_at, updated_at,
  tier, base_price_usd, demand_multiplier, time_held_days, holder_since, utility_level,
  nft_contract_address, nft_token_id, nft_chain, ipfs_metadata_uri, blockchain_minted_at, blockchain_tx_hash
)
SELECT
  token_id, master_id, edition_type, edition_size, edition_number,
  scarcity_multiplier, rights_tier, status, price_usd, royalty_percentage,
  owner_person_id, created_at, updated_at,
  tier, base_price_usd, demand_multiplier, time_held_days, holder_since, utility_level,
  nft_contract_address, nft_token_id, nft_chain, ipfs_metadata_uri, blockchain_minted_at, blockchain_tx_hash
FROM tokens;

DROP TABLE tokens;
ALTER TABLE tokens_new RENAME TO tokens;

CREATE INDEX IF NOT EXISTS idx_tokens_master ON tokens(master_id);
CREATE INDEX IF NOT EXISTS idx_tokens_owner ON tokens(owner_person_id);
CREATE INDEX IF NOT EXISTS idx_tokens_status ON tokens(status);
CREATE INDEX IF NOT EXISTS idx_tokens_edition_type ON tokens(edition_type);
CREATE INDEX IF NOT EXISTS idx_tokens_nft_contract ON tokens(nft_contract_address);
CREATE INDEX IF NOT EXISTS idx_tokens_nft_chain ON tokens(nft_chain);
CREATE INDEX IF NOT EXISTS idx_tokens_blockchain_minted ON tokens(blockchain_minted_at);

PRAGMA foreign_keys = ON;

