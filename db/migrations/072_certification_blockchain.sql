-- Certification Blockchain Integration Migration
-- Adds blockchain anchoring columns to optical_certifications table

-- ============================================================================
-- Blockchain Anchoring Columns
-- ============================================================================

ALTER TABLE optical_certifications ADD COLUMN blockchain_tx_hash TEXT;
-- Transaction hash from blockchain certificate anchoring

ALTER TABLE optical_certifications ADD COLUMN blockchain_anchored_at TEXT;
-- Timestamp when certificate was anchored on-chain

ALTER TABLE optical_certifications ADD COLUMN blockchain_network TEXT;
-- Network where certificate is anchored (e.g., 'polygon', 'polygon-amoy')

ALTER TABLE optical_certifications ADD COLUMN blockchain_confirmed INTEGER NOT NULL DEFAULT 0;
-- 1 if transaction confirmed, 0 if pending

-- Index for blockchain lookups
CREATE INDEX IF NOT EXISTS idx_optical_certifications_blockchain_tx
  ON optical_certifications(blockchain_tx_hash);

CREATE INDEX IF NOT EXISTS idx_optical_certifications_blockchain_confirmed
  ON optical_certifications(blockchain_confirmed, blockchain_anchored_at DESC);
