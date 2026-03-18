-- Migration 035: Digital Token Pricing Architecture
-- Purpose: Create parallel digital token pricing system mirroring physical print network
-- Dependencies: 033_gallery_pricing_architecture.sql, 034_token_utility_entitlements.sql
-- Author: EFA-ARC Platform Team
-- Date: 2024

-- =============================================================================
-- DIGITAL TOKEN TIERS
-- Parallel to printer tiers (E1/E2/E3), defines minting cost structure
-- =============================================================================

CREATE TABLE IF NOT EXISTS digital_token_tiers (
  tier_id TEXT PRIMARY KEY DEFAULT ('dt_' || lower(hex(randomblob(16)))),
  tier_code TEXT NOT NULL UNIQUE, -- D1, D2, D3
  tier_name TEXT NOT NULL,
  tier_description TEXT,

  -- Cost multipliers for digital COGS
  cost_multiplier REAL NOT NULL DEFAULT 1.0,

  -- Base costs in cents
  base_mint_cost_cents INTEGER NOT NULL, -- blockchain gas + transaction
  metadata_storage_cents INTEGER NOT NULL, -- IPFS/Arweave initial storage
  archive_redundancy_cents INTEGER NOT NULL, -- 3+ copy redundancy
  overhead_rate REAL NOT NULL DEFAULT 0.20, -- platform overhead %

  -- Network markup (same as physical: 2.5×)
  network_markup REAL NOT NULL DEFAULT 2.5,

  -- Features and capabilities
  blockchain_network TEXT, -- ethereum, polygon, solana, etc.
  metadata_standard TEXT, -- ERC-721, ERC-1155, etc.
  storage_provider TEXT, -- IPFS, Arweave, etc.

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_digital_token_tiers_code ON digital_token_tiers(tier_code);

-- =============================================================================
-- DIGITAL TOKEN PRICING
-- Parallel to artwork_pricing table, stores digital token pricing configs
-- =============================================================================

CREATE TABLE IF NOT EXISTS digital_token_pricing (
  pricing_id TEXT PRIMARY KEY DEFAULT ('dtp_' || lower(hex(randomblob(16)))),

  -- References
  master_id TEXT NOT NULL,
  edition_class_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,

  -- Digital COGS breakdown (parallel to print COGS)
  mint_cost_cents INTEGER NOT NULL,
  storage_cost_cents INTEGER NOT NULL,
  archive_cost_cents INTEGER NOT NULL,
  overhead_cost_cents INTEGER NOT NULL,
  total_digital_cogs_cents INTEGER NOT NULL,

  -- Six-layer pricing model (parallel to physical)
  -- Layer 1: Digital COGS
  -- Layer 2: Network Price (2.5× COGS)
  network_price_cents INTEGER NOT NULL,

  -- Layer 3: Gallery Base Price (edition multiplier)
  gallery_multiplier REAL NOT NULL,
  base_gallery_price_cents INTEGER NOT NULL,

  -- Layer 4: Scarcity-Adjusted Price
  scarcity_multiplier REAL NOT NULL DEFAULT 1.0,
  scarcity_adjusted_price_cents INTEGER NOT NULL,

  -- Layer 5: Utility-Adjusted Price
  utility_multiplier REAL NOT NULL DEFAULT 1.0,
  utility_depth_score INTEGER DEFAULT 0,
  utility_adjusted_price_cents INTEGER NOT NULL,

  -- Layer 6: Current Market Price (with demand escalation)
  current_price_cents INTEGER NOT NULL,
  demand_index REAL DEFAULT 0.0,

  -- Edition tracking
  edition_cap INTEGER, -- NULL for open editions
  tokens_minted INTEGER DEFAULT 0,
  tokens_sold INTEGER DEFAULT 0,

  -- Revenue tracking
  total_revenue_cents INTEGER DEFAULT 0,
  artist_payout_cents INTEGER DEFAULT 0,
  platform_fee_cents INTEGER DEFAULT 0,

  -- Margins
  gross_margin_cents INTEGER,
  gross_margin_pct REAL,

  -- Status
  is_active BOOLEAN DEFAULT TRUE,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (edition_class_id) REFERENCES edition_classes(edition_class_id),
  FOREIGN KEY (tier_id) REFERENCES digital_token_tiers(tier_id)
);

CREATE INDEX idx_digital_token_pricing_master ON digital_token_pricing(master_id);
CREATE INDEX idx_digital_token_pricing_edition ON digital_token_pricing(edition_class_id);
CREATE INDEX idx_digital_token_pricing_tier ON digital_token_pricing(tier_id);
CREATE INDEX idx_digital_token_pricing_active ON digital_token_pricing(is_active) WHERE is_active = TRUE;

-- =============================================================================
-- DIGITAL TOKEN SALES HISTORY
-- Tracks individual token minting and sales events
-- =============================================================================

CREATE TABLE IF NOT EXISTS digital_token_sales (
  sale_id TEXT PRIMARY KEY DEFAULT ('dts_' || lower(hex(randomblob(16)))),
  pricing_id TEXT NOT NULL,

  -- Token details
  token_id TEXT NOT NULL, -- blockchain token ID
  token_number INTEGER, -- edition number (1 of 100, etc.)

  -- Sale details
  sale_price_cents INTEGER NOT NULL,
  digital_cogs_cents INTEGER NOT NULL,
  network_price_cents INTEGER NOT NULL,

  -- Revenue breakdown
  gross_revenue_cents INTEGER NOT NULL,
  artist_payout_cents INTEGER NOT NULL,
  platform_fee_cents INTEGER NOT NULL,

  -- Blockchain details
  transaction_hash TEXT,
  blockchain_network TEXT,
  wallet_address TEXT,

  -- Timestamps
  minted_at TEXT,
  sold_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (pricing_id) REFERENCES digital_token_pricing(pricing_id)
);

CREATE INDEX idx_digital_token_sales_pricing ON digital_token_sales(pricing_id);
CREATE INDEX idx_digital_token_sales_token ON digital_token_sales(token_id);
CREATE INDEX idx_digital_token_sales_date ON digital_token_sales(sold_at);

-- =============================================================================
-- DIGITAL TOKEN PRICE HISTORY
-- Tracks price changes over time
-- =============================================================================

CREATE TABLE IF NOT EXISTS digital_token_price_history (
  history_id TEXT PRIMARY KEY DEFAULT ('dtph_' || lower(hex(randomblob(16)))),
  pricing_id TEXT NOT NULL,

  -- Price snapshot
  price_cents INTEGER NOT NULL,
  demand_index REAL NOT NULL,
  tokens_sold INTEGER NOT NULL,

  -- Context
  change_reason TEXT, -- 'demand_escalation', 'scarcity_adjustment', 'manual_override'
  changed_by TEXT,

  -- Audit
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (pricing_id) REFERENCES digital_token_pricing(pricing_id)
);

CREATE INDEX idx_digital_token_price_history_pricing ON digital_token_price_history(pricing_id);
CREATE INDEX idx_digital_token_price_history_date ON digital_token_price_history(recorded_at);

-- =============================================================================
-- UNIFIED MARKETPLACE CATALOG
-- View combining physical prints and digital tokens
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_unified_marketplace_catalog AS
SELECT
  m.master_id,
  m.title,
  m.artist_name,

  -- Physical print availability
  ap.pricing_id as physical_pricing_id,
  ap.current_price_cents as physical_price_cents,
  ap.units_sold as physical_units_sold,
  ap.is_active as physical_available,

  -- Digital token availability
  dtp.pricing_id as digital_pricing_id,
  dtp.current_price_cents as digital_price_cents,
  dtp.tokens_sold as digital_tokens_sold,
  dtp.is_active as digital_available,

  -- Edition details
  ec.edition_code,
  ec.edition_name,
  ec.edition_cap,

  -- Utility entitlements (shared across physical and digital)
  ec.access_tier,
  ec.viewing_tier,
  ec.licensing_eligible,
  ec.utility_multiplier,

  -- Value comparison
  CASE
    WHEN ap.current_price_cents IS NOT NULL AND dtp.current_price_cents IS NOT NULL
    THEN ROUND(CAST(dtp.current_price_cents AS REAL) / ap.current_price_cents * 100, 1)
    ELSE NULL
  END as digital_to_physical_ratio_pct,

  -- Scarcity indicators
  CASE
    WHEN ec.edition_cap IS NOT NULL
    THEN ec.edition_cap - COALESCE(ap.units_sold, 0) - COALESCE(dtp.tokens_sold, 0)
    ELSE NULL
  END as total_remaining_editions

FROM masters m
LEFT JOIN artwork_pricing ap ON m.master_id = ap.master_id
LEFT JOIN digital_token_pricing dtp ON m.master_id = dtp.master_id
LEFT JOIN edition_classes ec ON ap.edition_class_id = ec.edition_class_id
WHERE ap.is_active = TRUE OR dtp.is_active = TRUE;

-- =============================================================================
-- DIGITAL TOKEN PRICING VIEW
-- Detailed pricing breakdown for digital tokens
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_digital_token_pricing AS
SELECT
  dtp.pricing_id,
  dtp.master_id,
  m.title,
  m.artist_name,

  -- Edition class
  ec.edition_code,
  ec.edition_name,
  ec.edition_cap,

  -- Digital tier
  dtt.tier_code,
  dtt.tier_name,
  dtt.blockchain_network,
  dtt.cost_multiplier,

  -- COGS breakdown
  dtp.mint_cost_cents,
  dtp.storage_cost_cents,
  dtp.archive_cost_cents,
  dtp.overhead_cost_cents,
  dtp.total_digital_cogs_cents,
  ROUND(dtp.total_digital_cogs_cents / 100.0, 2) as total_digital_cogs_usd,

  -- Six-layer pricing
  dtp.network_price_cents,
  ROUND(dtp.network_price_cents / 100.0, 2) as network_price_usd,
  dtp.gallery_multiplier,
  dtp.base_gallery_price_cents,
  ROUND(dtp.base_gallery_price_cents / 100.0, 2) as base_gallery_price_usd,
  dtp.scarcity_multiplier,
  dtp.scarcity_adjusted_price_cents,
  ROUND(dtp.scarcity_adjusted_price_cents / 100.0, 2) as scarcity_adjusted_price_usd,
  dtp.utility_multiplier,
  dtp.utility_depth_score,
  dtp.utility_adjusted_price_cents,
  ROUND(dtp.utility_adjusted_price_cents / 100.0, 2) as utility_adjusted_price_usd,
  dtp.current_price_cents,
  ROUND(dtp.current_price_cents / 100.0, 2) as current_price_usd,
  dtp.demand_index,

  -- Sales tracking
  dtp.tokens_minted,
  dtp.tokens_sold,
  CASE
    WHEN dtp.tokens_minted > 0
    THEN ROUND(CAST(dtp.tokens_sold AS REAL) / dtp.tokens_minted * 100, 1)
    ELSE 0.0
  END as sell_through_rate_pct,

  -- Revenue
  dtp.total_revenue_cents,
  ROUND(dtp.total_revenue_cents / 100.0, 2) as total_revenue_usd,
  dtp.gross_margin_cents,
  ROUND(dtp.gross_margin_cents / 100.0, 2) as gross_margin_usd,
  dtp.gross_margin_pct,

  -- Utility entitlements
  ec.access_tier,
  ec.viewing_tier,
  ec.licensing_eligible,

  -- Availability
  CASE
    WHEN ec.edition_cap IS NULL THEN 'unlimited'
    WHEN dtp.tokens_sold >= ec.edition_cap THEN 'sold_out'
    WHEN CAST(dtp.tokens_sold AS REAL) / ec.edition_cap >= 0.9 THEN 'nearly_sold_out'
    ELSE 'available'
  END as availability_status,

  dtp.is_active,
  dtp.created_at,
  dtp.updated_at

FROM digital_token_pricing dtp
JOIN masters m ON dtp.master_id = m.master_id
JOIN edition_classes ec ON dtp.edition_class_id = ec.edition_class_id
JOIN digital_token_tiers dtt ON dtp.tier_id = dtt.tier_id;

-- =============================================================================
-- DIGITAL TOKEN REVENUE ANALYTICS
-- Performance metrics for digital token sales
-- =============================================================================

CREATE VIEW IF NOT EXISTS v_digital_token_revenue_analytics AS
SELECT
  dtp.pricing_id,
  m.title,
  m.artist_name,
  ec.edition_code,
  dtt.tier_code,

  -- Sales volume
  dtp.tokens_minted,
  dtp.tokens_sold,

  -- Revenue breakdown
  dtp.total_revenue_cents,
  ROUND(dtp.total_revenue_cents / 100.0, 2) as total_revenue_usd,
  dtp.artist_payout_cents,
  ROUND(dtp.artist_payout_cents / 100.0, 2) as artist_payout_usd,
  dtp.platform_fee_cents,
  ROUND(dtp.platform_fee_cents / 100.0, 2) as platform_fee_usd,

  -- Unit economics
  CASE
    WHEN dtp.tokens_sold > 0
    THEN ROUND(CAST(dtp.total_revenue_cents AS REAL) / dtp.tokens_sold, 2)
    ELSE 0
  END as avg_sale_price_cents,
  CASE
    WHEN dtp.tokens_sold > 0
    THEN ROUND(CAST(dtp.total_revenue_cents AS REAL) / dtp.tokens_sold / 100.0, 2)
    ELSE 0.0
  END as avg_sale_price_usd,

  -- Margins
  dtp.gross_margin_cents,
  ROUND(dtp.gross_margin_cents / 100.0, 2) as gross_margin_usd,
  dtp.gross_margin_pct,

  -- Pricing efficiency
  ROUND((dtp.current_price_cents - dtp.total_digital_cogs_cents) * 100.0 / dtp.total_digital_cogs_cents, 1) as markup_pct,
  ROUND((dtp.current_price_cents - dtp.network_price_cents) * 100.0 / dtp.network_price_cents, 1) as gallery_margin_pct,

  -- Demand indicators
  dtp.demand_index,
  CASE
    WHEN dtp.tokens_sold >= 500 THEN 'viral'
    WHEN dtp.tokens_sold >= 100 THEN 'high_momentum'
    WHEN dtp.tokens_sold >= 25 THEN 'established'
    ELSE 'emerging'
  END as momentum_tier,

  dtp.created_at,
  dtp.updated_at

FROM digital_token_pricing dtp
JOIN masters m ON dtp.master_id = m.master_id
JOIN edition_classes ec ON dtp.edition_class_id = ec.edition_class_id
JOIN digital_token_tiers dtt ON dtp.tier_id = dtt.tier_id
WHERE dtp.is_active = TRUE;

-- =============================================================================
-- SEED DATA: DIGITAL TOKEN TIERS
-- D1 (Standard), D2 (Premium), D3 (Elite)
-- =============================================================================

INSERT INTO digital_token_tiers (
  tier_code,
  tier_name,
  tier_description,
  cost_multiplier,
  base_mint_cost_cents,
  metadata_storage_cents,
  archive_redundancy_cents,
  overhead_rate,
  network_markup,
  blockchain_network,
  metadata_standard,
  storage_provider
) VALUES
(
  'D1',
  'Standard Digital',
  'Standard blockchain minting with basic metadata storage',
  1.0,
  800, -- $8.00 base mint cost (Polygon/low-gas network)
  200, -- $2.00 metadata storage
  150, -- $1.50 archive redundancy
  0.20, -- 20% overhead
  2.5, -- 2.5× network markup
  'Polygon',
  'ERC-721',
  'IPFS'
),
(
  'D2',
  'Premium Digital',
  'Enhanced blockchain with premium storage and faster network',
  1.25,
  1000, -- $10.00 base mint (Ethereum L2 or optimized network)
  300, -- $3.00 enhanced metadata storage
  200, -- $2.00 multi-region redundancy
  0.20,
  2.5,
  'Ethereum L2',
  'ERC-721',
  'IPFS + Arweave'
),
(
  'D3',
  'Elite Digital',
  'Premium blockchain with permanent storage and maximum security',
  1.5,
  1200, -- $12.00 base mint (Ethereum mainnet or premium network)
  400, -- $4.00 permanent storage
  300, -- $3.00 maximum redundancy
  0.20,
  2.5,
  'Ethereum',
  'ERC-721',
  'Arweave Permanent'
);

-- =============================================================================
-- TRIGGERS: Auto-update timestamps
-- =============================================================================

CREATE TRIGGER IF NOT EXISTS trg_digital_token_tiers_updated_at
AFTER UPDATE ON digital_token_tiers
FOR EACH ROW
BEGIN
  UPDATE digital_token_tiers
  SET updated_at = datetime('now')
  WHERE tier_id = NEW.tier_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_digital_token_pricing_updated_at
AFTER UPDATE ON digital_token_pricing
FOR EACH ROW
BEGIN
  UPDATE digital_token_pricing
  SET updated_at = datetime('now')
  WHERE pricing_id = NEW.pricing_id;
END;

-- =============================================================================
-- TRIGGERS: Auto-calculate margins and revenue
-- =============================================================================

CREATE TRIGGER IF NOT EXISTS trg_digital_token_pricing_calculate_margins
AFTER INSERT ON digital_token_pricing
FOR EACH ROW
BEGIN
  UPDATE digital_token_pricing
  SET
    gross_margin_cents = NEW.current_price_cents - NEW.total_digital_cogs_cents,
    gross_margin_pct = ROUND(
      (NEW.current_price_cents - NEW.total_digital_cogs_cents) * 100.0 / NEW.current_price_cents,
      2
    )
  WHERE pricing_id = NEW.pricing_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_digital_token_pricing_update_margins
AFTER UPDATE OF current_price_cents, total_digital_cogs_cents ON digital_token_pricing
FOR EACH ROW
BEGIN
  UPDATE digital_token_pricing
  SET
    gross_margin_cents = NEW.current_price_cents - NEW.total_digital_cogs_cents,
    gross_margin_pct = ROUND(
      (NEW.current_price_cents - NEW.total_digital_cogs_cents) * 100.0 / NEW.current_price_cents,
      2
    )
  WHERE pricing_id = NEW.pricing_id;
END;

-- =============================================================================
-- VALIDATION QUERIES
-- =============================================================================

-- Verify digital token tiers
SELECT
  tier_code,
  tier_name,
  cost_multiplier,
  ROUND((base_mint_cost_cents + metadata_storage_cents + archive_redundancy_cents) * (1 + overhead_rate) / 100.0, 2) as total_base_cogs_usd,
  blockchain_network,
  storage_provider
FROM digital_token_tiers
ORDER BY cost_multiplier;

-- Migration complete
SELECT 'Migration 035: Digital Token Pricing Architecture - COMPLETE' as status;
