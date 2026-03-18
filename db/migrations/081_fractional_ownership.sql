-- Migration: Fractional Ownership System
-- Purpose: Enable fractional ownership of artworks with blockchain integration
-- Created: 2026-02-16
-- Dependencies: Requires master_assets, tokens, blockchain_mint_queue tables

-- ============================================================================
-- Fractional Listings Table
-- ============================================================================

-- Tracks fractional ownership listings (artwork split into shares)
CREATE TABLE IF NOT EXISTS fractional_listings (
  listing_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL UNIQUE, -- One listing per artwork

  -- Blockchain integration
  share_token_id INTEGER, -- Token ID for fungible shares (1-999,999) on FractionalMasterwork contract
  masterwork_token_id INTEGER, -- Token ID for original NFT (1,000,000+) on FractionalMasterwork contract
  blockchain_tx_hash TEXT, -- Transaction hash from FractionalMasterwork.createFractionalListing()

  -- Share configuration
  total_shares INTEGER NOT NULL CHECK(total_shares > 0 AND total_shares <= 1000000),
  sold_shares INTEGER NOT NULL DEFAULT 0 CHECK(sold_shares >= 0 AND sold_shares <= total_shares),
  price_per_share_usd REAL NOT NULL CHECK(price_per_share_usd > 0),

  -- Artist compensation
  artist_person_id TEXT NOT NULL, -- Artist who receives initial proceeds + original NFT
  artist_royalty_bps INTEGER NOT NULL DEFAULT 1000 CHECK(artist_royalty_bps >= 0 AND artist_royalty_bps <= 5000), -- 10% default, max 50%
  platform_fee_bps INTEGER NOT NULL DEFAULT 250 CHECK(platform_fee_bps >= 0 AND platform_fee_bps <= 1000), -- 2.5% default, max 10%

  -- Listing status
  status TEXT NOT NULL CHECK(status IN ('draft', 'active', 'fully_funded', 'closed', 'cancelled')) DEFAULT 'draft',
  funding_goal_usd REAL GENERATED ALWAYS AS (total_shares * price_per_share_usd) STORED,
  funding_raised_usd REAL GENERATED ALWAYS AS (sold_shares * price_per_share_usd) STORED,
  funding_progress_pct REAL GENERATED ALWAYS AS (CAST(sold_shares AS REAL) / total_shares * 100) STORED,

  -- Metadata
  listing_title TEXT NOT NULL,
  listing_description TEXT,
  prospectus_url TEXT, -- Link to detailed investment prospectus PDF
  risk_disclosure TEXT, -- Required legal disclaimer

  -- Timeline
  launch_date TEXT,
  target_close_date TEXT,
  fully_funded_at TEXT, -- When all shares sold
  closed_at TEXT,

  -- Governance configuration
  voting_enabled BOOLEAN NOT NULL DEFAULT 1, -- Enable DAO governance
  voting_quorum_pct REAL NOT NULL DEFAULT 50 CHECK(voting_quorum_pct >= 0 AND voting_quorum_pct <= 100), -- 50% quorum default
  voting_period_days INTEGER NOT NULL DEFAULT 7 CHECK(voting_period_days >= 1 AND voting_period_days <= 30),

  -- Timestamps
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (artist_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_fractional_listings_master
  ON fractional_listings(master_id);

CREATE INDEX IF NOT EXISTS idx_fractional_listings_status
  ON fractional_listings(status, launch_date DESC)
  WHERE status IN ('active', 'fully_funded');

CREATE INDEX IF NOT EXISTS idx_fractional_listings_artist
  ON fractional_listings(artist_person_id, status);

CREATE INDEX IF NOT EXISTS idx_fractional_listings_blockchain
  ON fractional_listings(share_token_id, masterwork_token_id)
  WHERE share_token_id IS NOT NULL;

-- ============================================================================
-- Fractional Shareholders Table
-- ============================================================================

-- Tracks individual shareholders and their holdings
CREATE TABLE IF NOT EXISTS fractional_shareholders (
  shareholder_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  master_id TEXT NOT NULL,
  person_id TEXT NOT NULL,

  -- Share ownership
  shares_owned INTEGER NOT NULL CHECK(shares_owned > 0),
  ownership_pct REAL, -- Percentage of total shares owned
  purchase_price_usd REAL NOT NULL, -- Total amount paid for shares
  average_price_per_share_usd REAL GENERATED ALWAYS AS (purchase_price_usd / shares_owned) STORED,

  -- Blockchain verification
  wallet_address TEXT NOT NULL, -- Ethereum address holding shares
  verified_on_chain BOOLEAN NOT NULL DEFAULT 0, -- True if ownership verified via balanceOf()
  last_verified_at TEXT,

  -- Investment tracking
  total_dividends_received_usd REAL NOT NULL DEFAULT 0, -- Cumulative royalties/dividends withdrawn
  unrealized_gain_usd REAL, -- Current market value - purchase price

  -- Timeline
  first_purchase_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_transaction_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (person_id) REFERENCES people(person_id),
  UNIQUE(listing_id, person_id) -- One record per person per listing
);

CREATE INDEX IF NOT EXISTS idx_fractional_shareholders_listing
  ON fractional_shareholders(listing_id, shares_owned DESC);

CREATE INDEX IF NOT EXISTS idx_fractional_shareholders_person
  ON fractional_shareholders(person_id, listing_id);

CREATE INDEX IF NOT EXISTS idx_fractional_shareholders_wallet
  ON fractional_shareholders(wallet_address);

-- ============================================================================
-- Share Transactions Table
-- ============================================================================

-- Detailed ledger of all share purchases, sales, transfers
CREATE TABLE IF NOT EXISTS share_transactions (
  transaction_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  master_id TEXT NOT NULL,

  -- Transaction type
  transaction_type TEXT NOT NULL CHECK(transaction_type IN ('purchase', 'sale', 'transfer', 'dividend')),

  -- Parties involved
  from_person_id TEXT, -- NULL for initial purchases from platform
  to_person_id TEXT, -- NULL for sales back to platform

  -- Transaction details
  shares_quantity INTEGER NOT NULL CHECK(shares_quantity > 0),
  price_per_share_usd REAL,
  total_amount_usd REAL NOT NULL,

  -- Blockchain integration
  blockchain_tx_hash TEXT, -- On-chain transaction hash
  blockchain_confirmed BOOLEAN NOT NULL DEFAULT 0,
  blockchain_confirmed_at TEXT,

  -- Payment
  payment_method TEXT CHECK(payment_method IN ('stripe', 'wire', 'crypto', 'platform_credit')),
  payment_status TEXT NOT NULL CHECK(payment_status IN ('pending', 'processing', 'completed', 'failed', 'refunded')) DEFAULT 'pending',
  payment_reference TEXT,

  -- Metadata
  transaction_notes TEXT,
  transaction_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (from_person_id) REFERENCES people(person_id),
  FOREIGN KEY (to_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_share_transactions_listing
  ON share_transactions(listing_id, transaction_at DESC);

CREATE INDEX IF NOT EXISTS idx_share_transactions_person
  ON share_transactions(to_person_id, transaction_at DESC)
  WHERE to_person_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_share_transactions_type
  ON share_transactions(transaction_type, transaction_at DESC);

CREATE INDEX IF NOT EXISTS idx_share_transactions_blockchain
  ON share_transactions(blockchain_tx_hash)
  WHERE blockchain_tx_hash IS NOT NULL;

-- ============================================================================
-- Shareholder Proposals Table (DAO Governance)
-- ============================================================================

-- Tracks governance proposals submitted by shareholders
CREATE TABLE IF NOT EXISTS shareholder_proposals (
  proposal_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  master_id TEXT NOT NULL,

  -- Proposal details
  proposal_type TEXT NOT NULL CHECK(proposal_type IN (
    'exhibition_loan', -- Approve museum/gallery loan
    'licensing_deal', -- Approve commercial licensing
    'derivative_creation', -- Allow derivative works
    'forced_buyout', -- Accept buyout offer for entire artwork
    'governance_change' -- Modify voting rules, quorum, etc.
  )),
  proposal_title TEXT NOT NULL,
  proposal_description TEXT NOT NULL,
  proposal_data JSON, -- Structured data (e.g., { museum: "MOMA", fee_usd: 50000 })

  -- Proposer
  proposed_by_person_id TEXT NOT NULL,
  proposer_shares_owned INTEGER NOT NULL, -- Snapshot at proposal creation

  -- Voting configuration
  voting_start TEXT NOT NULL DEFAULT (datetime('now')),
  voting_end TEXT NOT NULL, -- Calculated as start + voting_period_days
  quorum_required INTEGER NOT NULL, -- Minimum shares that must vote

  -- Voting results
  votes_for INTEGER NOT NULL DEFAULT 0, -- Total shares voted in favor
  votes_against INTEGER NOT NULL DEFAULT 0, -- Total shares voted against
  votes_abstain INTEGER NOT NULL DEFAULT 0, -- Total shares abstained
  total_votes_cast INTEGER GENERATED ALWAYS AS (votes_for + votes_against + votes_abstain) STORED,
  participation_pct REAL, -- (total_votes_cast / total_shares) * 100

  -- Proposal outcome
  status TEXT NOT NULL CHECK(status IN ('active', 'passed', 'failed', 'executed', 'cancelled')) DEFAULT 'active',
  passed BOOLEAN, -- True if passed, false if failed, NULL if still active
  executed BOOLEAN NOT NULL DEFAULT 0, -- True when proposal executed (e.g., loan approved)
  executed_at TEXT,
  executed_by_person_id TEXT,

  -- Blockchain integration
  blockchain_proposal_id INTEGER, -- Proposal ID on FractionalMasterwork contract
  blockchain_tx_hash TEXT, -- Transaction hash from createProposal()

  -- Timestamps
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  finalized_at TEXT, -- When voting ended and result determined

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (proposed_by_person_id) REFERENCES people(person_id),
  FOREIGN KEY (executed_by_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_shareholder_proposals_listing
  ON shareholder_proposals(listing_id, status, voting_end);

CREATE INDEX IF NOT EXISTS idx_shareholder_proposals_active
  ON shareholder_proposals(status, voting_end)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_shareholder_proposals_blockchain
  ON shareholder_proposals(blockchain_proposal_id)
  WHERE blockchain_proposal_id IS NOT NULL;

-- ============================================================================
-- Shareholder Votes Table
-- ============================================================================

-- Individual votes cast by shareholders on proposals
CREATE TABLE IF NOT EXISTS shareholder_votes (
  vote_id TEXT PRIMARY KEY,
  proposal_id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  person_id TEXT NOT NULL,

  -- Vote details
  vote_decision TEXT NOT NULL CHECK(vote_decision IN ('approve', 'reject', 'abstain')),
  shares_voted INTEGER NOT NULL CHECK(shares_voted > 0), -- Snapshot at vote time
  vote_weight REAL NOT NULL, -- Weighted vote (shares_voted / total_shares)
  vote_notes TEXT, -- Optional explanation from voter

  -- Blockchain verification
  blockchain_tx_hash TEXT, -- Transaction hash from castVote()
  blockchain_confirmed BOOLEAN NOT NULL DEFAULT 0,

  -- Timestamp
  voted_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (proposal_id) REFERENCES shareholder_proposals(proposal_id),
  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id),
  FOREIGN KEY (person_id) REFERENCES people(person_id),
  UNIQUE(proposal_id, person_id) -- One vote per person per proposal
);

CREATE INDEX IF NOT EXISTS idx_shareholder_votes_proposal
  ON shareholder_votes(proposal_id, vote_decision);

CREATE INDEX IF NOT EXISTS idx_shareholder_votes_person
  ON shareholder_votes(person_id, voted_at DESC);

-- ============================================================================
-- Dividend Distributions Table
-- ============================================================================

-- Tracks royalty/dividend payments to shareholders
CREATE TABLE IF NOT EXISTS dividend_distributions (
  distribution_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  master_id TEXT NOT NULL,

  -- Distribution details
  distribution_type TEXT NOT NULL CHECK(distribution_type IN (
    'initial_proceeds', -- Artist receives proceeds after fully funded
    'secondary_royalty', -- Royalties from secondary NFT sales
    'licensing_revenue', -- Revenue from licensing deals
    'exhibition_fee', -- Exhibition fees from museums
    'print_revenue', -- Revenue from print sales
    'other' -- Miscellaneous income
  )),
  total_amount_usd REAL NOT NULL CHECK(total_amount_usd > 0),
  amount_per_share_usd REAL NOT NULL,

  -- Distribution status
  status TEXT NOT NULL CHECK(status IN ('pending', 'processing', 'completed', 'failed')) DEFAULT 'pending',
  shareholders_paid INTEGER NOT NULL DEFAULT 0, -- Count of shareholders who received payment

  -- Blockchain integration
  blockchain_tx_hash TEXT, -- Transaction hash from distributeRoyalties()

  -- Metadata
  distribution_notes TEXT,
  distributed_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id),
  FOREIGN KEY (master_id) REFERENCES master_assets(master_id)
);

CREATE INDEX IF NOT EXISTS idx_dividend_distributions_listing
  ON dividend_distributions(listing_id, distributed_at DESC);

CREATE INDEX IF NOT EXISTS idx_dividend_distributions_status
  ON dividend_distributions(status, distributed_at DESC)
  WHERE status IN ('pending', 'processing');

-- ============================================================================
-- Shareholder Dividends Table
-- ============================================================================

-- Individual dividend payments to shareholders
CREATE TABLE IF NOT EXISTS shareholder_dividends (
  dividend_id TEXT PRIMARY KEY,
  distribution_id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  person_id TEXT NOT NULL,

  -- Payment details
  shares_owned_at_distribution INTEGER NOT NULL, -- Snapshot at distribution time
  dividend_amount_usd REAL NOT NULL CHECK(dividend_amount_usd > 0),

  -- Payment status
  payment_status TEXT NOT NULL CHECK(payment_status IN ('pending', 'processing', 'completed', 'failed', 'withdrawn')) DEFAULT 'pending',
  payment_method TEXT CHECK(payment_method IN ('stripe', 'wire', 'crypto', 'platform_credit')),
  payment_reference TEXT,

  -- Blockchain withdrawal
  blockchain_withdrawn BOOLEAN NOT NULL DEFAULT 0, -- True if shareholder called withdrawRoyalties()
  blockchain_tx_hash TEXT,

  -- Timestamps
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  paid_at TEXT,
  withdrawn_at TEXT,

  FOREIGN KEY (distribution_id) REFERENCES dividend_distributions(distribution_id),
  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id),
  FOREIGN KEY (person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_shareholder_dividends_distribution
  ON shareholder_dividends(distribution_id);

CREATE INDEX IF NOT EXISTS idx_shareholder_dividends_person
  ON shareholder_dividends(person_id, payment_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_shareholder_dividends_pending
  ON shareholder_dividends(payment_status, created_at)
  WHERE payment_status IN ('pending', 'processing');

-- ============================================================================
-- Master Assets Fractional Ownership Columns
-- ============================================================================

-- Add denormalized columns to master_assets for fast queries
ALTER TABLE master_assets ADD COLUMN is_fractionalized BOOLEAN NOT NULL DEFAULT 0;
ALTER TABLE master_assets ADD COLUMN fractional_listing_id TEXT;
ALTER TABLE master_assets ADD COLUMN fractional_shares_sold INTEGER DEFAULT 0;
ALTER TABLE master_assets ADD COLUMN fractional_funding_progress_pct REAL DEFAULT 0;

-- Index for filtering fractionalized artworks
CREATE INDEX IF NOT EXISTS idx_master_assets_fractionalized
  ON master_assets(is_fractionalized, fractional_funding_progress_pct DESC)
  WHERE is_fractionalized = 1;

-- ============================================================================
-- Integration with Exhibition Loans
-- ============================================================================

-- Add foreign key to exhibition_loans table to link proposals
ALTER TABLE exhibition_loans ADD COLUMN proposal_id TEXT;

CREATE INDEX IF NOT EXISTS idx_exhibition_loans_proposal
  ON exhibition_loans(proposal_id);

-- ============================================================================
-- Default Configuration
-- ============================================================================

-- Platform fractional ownership settings
INSERT OR IGNORE INTO platform_config (config_key, config_value, value_type, description, updated_at) VALUES
  ('fractional_min_shares', '100', 'number', 'Minimum shares per listing', datetime('now')),
  ('fractional_max_shares', '1000000', 'number', 'Maximum shares per listing', datetime('now')),
  ('fractional_min_price_per_share', '1.00', 'number', 'Minimum price per share in USD', datetime('now')),
  ('fractional_platform_fee_bps', '250', 'number', 'Platform fee in basis points (2.5%)', datetime('now')),
  ('fractional_voting_quorum_default', '50', 'number', 'Default voting quorum percentage', datetime('now')),
  ('fractional_voting_period_days', '7', 'number', 'Default voting period in days', datetime('now')),
  ('fractional_blockchain_enabled', 'true', 'boolean', 'Enable blockchain integration for fractional shares', datetime('now'));
