-- Migration 037: Revenue Sharing System
-- Purpose: Implement masterwork-based revenue splits across all categories
-- Dependencies: 033_gallery_pricing_architecture.sql, 035_digital_token_pricing.sql
-- Author: EFA-ARC Platform Team
-- Date: 2024

-- =============================================================================
-- REVENUE CATEGORIES
-- Define all revenue streams with their split logic
-- =============================================================================

CREATE TABLE IF NOT EXISTS revenue_categories (
  category_id TEXT PRIMARY KEY DEFAULT ('rc_' || lower(hex(randomblob(16)))),
  category_code TEXT NOT NULL UNIQUE,
  category_name TEXT NOT NULL,
  category_description TEXT,

  -- Default splits (can be overridden per artist/masterwork)
  default_artist_pct REAL NOT NULL,
  default_platform_pct REAL NOT NULL,

  -- Cost recovery waterfall
  requires_cost_recovery BOOLEAN DEFAULT FALSE,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Validation: splits must sum to 100%
  CHECK (default_artist_pct + default_platform_pct = 100.0)
);

CREATE INDEX idx_revenue_categories_code ON revenue_categories(category_code);

-- =============================================================================
-- ARTIST REVENUE AGREEMENTS
-- Custom revenue splits per artist (overrides defaults)
-- =============================================================================

CREATE TABLE IF NOT EXISTS artist_revenue_agreements (
  agreement_id TEXT PRIMARY KEY DEFAULT ('ara_' || lower(hex(randomblob(16)))),
  artist_id TEXT NOT NULL UNIQUE,

  -- Physical print splits
  marketplace_print_artist_pct REAL,
  marketplace_print_platform_pct REAL,
  artist_driven_print_artist_pct REAL,
  artist_driven_print_platform_pct REAL,

  -- Digital licensing splits
  standard_licensing_artist_pct REAL,
  standard_licensing_platform_pct REAL,
  commercial_licensing_artist_pct REAL,
  commercial_licensing_platform_pct REAL,

  -- Tokenization splits
  token_primary_artist_pct REAL,
  token_primary_platform_pct REAL,
  token_secondary_artist_pct REAL,
  token_secondary_platform_pct REAL,

  -- Derivative/AI splits
  derivative_artist_pct REAL,
  derivative_platform_pct REAL,
  derivative_opt_in BOOLEAN DEFAULT FALSE,

  -- Agreement metadata
  agreement_date TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  expiration_date TEXT,
  signed_by TEXT,
  contract_document_url TEXT,

  -- Status
  is_active BOOLEAN DEFAULT TRUE,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_artist_revenue_agreements_artist ON artist_revenue_agreements(artist_id);
CREATE INDEX idx_artist_revenue_agreements_active ON artist_revenue_agreements(is_active) WHERE is_active = TRUE;

-- =============================================================================
-- MASTERWORK REVENUE CONFIGURATION
-- Per-masterwork revenue overrides (rare, for special deals)
-- =============================================================================

CREATE TABLE IF NOT EXISTS masterwork_revenue_config (
  config_id TEXT PRIMARY KEY DEFAULT ('mrc_' || lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL UNIQUE,

  -- Override splits (NULL = use artist agreement or defaults)
  override_artist_pct REAL,
  override_platform_pct REAL,
  override_category_code TEXT,

  -- Special provisions
  cost_recovery_threshold_cents INTEGER DEFAULT 0,
  cost_recovery_completed BOOLEAN DEFAULT FALSE,

  -- IP buyout
  ip_buyout BOOLEAN DEFAULT FALSE,
  ip_buyout_price_cents INTEGER,
  ip_buyout_date TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id)
);

CREATE INDEX idx_masterwork_revenue_config_master ON masterwork_revenue_config(master_id);
CREATE INDEX idx_masterwork_revenue_config_buyout ON masterwork_revenue_config(ip_buyout) WHERE ip_buyout = TRUE;

-- =============================================================================
-- REVENUE TRANSACTIONS
-- Record all revenue events with split calculations
-- =============================================================================

CREATE TABLE IF NOT EXISTS revenue_transactions (
  transaction_id TEXT PRIMARY KEY DEFAULT ('rt_' || lower(hex(randomblob(16)))),

  -- References
  master_id TEXT NOT NULL,
  artist_id TEXT NOT NULL,
  category_code TEXT NOT NULL,

  -- Revenue source
  source_type TEXT NOT NULL, -- 'print_sale', 'license_fee', 'token_mint', 'token_royalty', 'derivative'
  source_id TEXT, -- order_id, license_id, token_id, etc.

  -- Gross revenue
  gross_revenue_cents INTEGER NOT NULL,

  -- Cost recovery (if applicable)
  cost_recovery_cents INTEGER DEFAULT 0,
  net_revenue_cents INTEGER NOT NULL,

  -- Revenue splits
  artist_pct REAL NOT NULL,
  platform_pct REAL NOT NULL,
  artist_payout_cents INTEGER NOT NULL,
  platform_fee_cents INTEGER NOT NULL,

  -- Payment details
  artist_paid BOOLEAN DEFAULT FALSE,
  artist_paid_at TEXT,
  artist_payment_method TEXT,
  artist_payment_reference TEXT,

  -- Blockchain details (for token transactions)
  blockchain_network TEXT,
  transaction_hash TEXT,

  -- Audit
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (category_code) REFERENCES revenue_categories(category_code),

  -- Validation: splits must sum to 100%
  CHECK (artist_pct + platform_pct = 100.0),
  -- Validation: payouts must equal net revenue
  CHECK (artist_payout_cents + platform_fee_cents = net_revenue_cents)
);

CREATE INDEX idx_revenue_transactions_master ON revenue_transactions(master_id);
CREATE INDEX idx_revenue_transactions_artist ON revenue_transactions(artist_id);
CREATE INDEX idx_revenue_transactions_category ON revenue_transactions(category_code);
CREATE INDEX idx_revenue_transactions_source ON revenue_transactions(source_type, source_id);
CREATE INDEX idx_revenue_transactions_date ON revenue_transactions(recorded_at);
CREATE INDEX idx_revenue_transactions_unpaid ON revenue_transactions(artist_paid) WHERE artist_paid = FALSE;

-- =============================================================================
-- COST RECOVERY TRACKING
-- Track costs that need to be recovered before splits apply
-- =============================================================================

CREATE TABLE IF NOT EXISTS cost_recovery_tracking (
  tracking_id TEXT PRIMARY KEY DEFAULT ('crt_' || lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,

  -- Costs incurred
  capture_cost_cents INTEGER DEFAULT 0,
  mastering_cost_cents INTEGER DEFAULT 0,
  minting_cost_cents INTEGER DEFAULT 0,
  marketing_cost_cents INTEGER DEFAULT 0,
  other_costs_cents INTEGER DEFAULT 0,
  total_costs_cents INTEGER GENERATED ALWAYS AS (
    capture_cost_cents + mastering_cost_cents + minting_cost_cents +
    marketing_cost_cents + other_costs_cents
  ) STORED,

  -- Recovery progress
  recovered_cents INTEGER DEFAULT 0,
  remaining_cents INTEGER GENERATED ALWAYS AS (
    CASE
      WHEN (capture_cost_cents + mastering_cost_cents + minting_cost_cents +
            marketing_cost_cents + other_costs_cents) - recovered_cents < 0
      THEN 0
      ELSE (capture_cost_cents + mastering_cost_cents + minting_cost_cents +
            marketing_cost_cents + other_costs_cents) - recovered_cents
    END
  ) STORED,
  recovery_completed BOOLEAN DEFAULT FALSE,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id)
);

CREATE INDEX idx_cost_recovery_tracking_master ON cost_recovery_tracking(master_id);
CREATE INDEX idx_cost_recovery_tracking_incomplete ON cost_recovery_tracking(recovery_completed) WHERE recovery_completed = FALSE;

-- =============================================================================
-- ARTIST PAYOUT SCHEDULE
-- Track scheduled payments to artists
-- =============================================================================

CREATE TABLE IF NOT EXISTS artist_payout_schedule (
  payout_id TEXT PRIMARY KEY DEFAULT ('ap_' || lower(hex(randomblob(16)))),
  artist_id TEXT NOT NULL,

  -- Payout period
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,

  -- Amounts
  total_due_cents INTEGER NOT NULL,
  total_paid_cents INTEGER DEFAULT 0,
  remaining_cents INTEGER GENERATED ALWAYS AS (total_due_cents - total_paid_cents) STORED,

  -- Transaction references
  transaction_ids TEXT, -- JSON array of transaction_ids

  -- Payment details
  payment_status TEXT DEFAULT 'pending', -- pending, processing, completed, failed
  payment_method TEXT,
  payment_reference TEXT,
  payment_date TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_artist_payout_schedule_artist ON artist_payout_schedule(artist_id);
CREATE INDEX idx_artist_payout_schedule_status ON artist_payout_schedule(payment_status);
CREATE INDEX idx_artist_payout_schedule_period ON artist_payout_schedule(period_start, period_end);

-- =============================================================================
-- SEED DATA: REVENUE CATEGORIES
-- =============================================================================

INSERT INTO revenue_categories (category_code, category_name, category_description, default_artist_pct, default_platform_pct, requires_cost_recovery)
VALUES
  -- Physical Prints
  ('marketplace_print', 'Marketplace Print Sales', 'EFA-ARC handles capture, master, print, fulfillment, customer service', 40.0, 60.0, TRUE),
  ('artist_print', 'Artist-Driven Print Sales', 'Artist handles sales; EFA-ARC certifies and retains master', 70.0, 30.0, FALSE),

  -- Digital Licensing
  ('standard_license', 'Standard Licensing', 'Web, editorial, print editions', 50.0, 50.0, FALSE),
  ('commercial_license', 'Commercial/Enterprise Licensing', 'Commercial use, high-value deals', 40.0, 60.0, FALSE),

  -- Tokenization
  ('token_primary', 'Token Primary Sale', 'Initial NFT mint and sale', 40.0, 60.0, TRUE),
  ('token_secondary', 'Token Secondary Royalty', 'Secondary market royalties (10-15%)', 60.0, 40.0, FALSE),

  -- Derivatives
  ('derivative', 'Derivative/Media/AI Revenue', 'AI training, adaptations, transmedia licensing', 35.0, 65.0, FALSE);

-- =============================================================================
-- VIEWS
-- =============================================================================

-- View: Artist Revenue Summary
CREATE VIEW IF NOT EXISTS v_artist_revenue_summary AS
SELECT
  rt.artist_id,
  COUNT(DISTINCT rt.master_id) as masterworks_count,

  -- Total revenue by category
  SUM(CASE WHEN rt.category_code = 'marketplace_print' THEN rt.gross_revenue_cents ELSE 0 END) as marketplace_print_revenue_cents,
  SUM(CASE WHEN rt.category_code = 'artist_print' THEN rt.gross_revenue_cents ELSE 0 END) as artist_print_revenue_cents,
  SUM(CASE WHEN rt.category_code = 'standard_license' THEN rt.gross_revenue_cents ELSE 0 END) as standard_license_revenue_cents,
  SUM(CASE WHEN rt.category_code = 'commercial_license' THEN rt.gross_revenue_cents ELSE 0 END) as commercial_license_revenue_cents,
  SUM(CASE WHEN rt.category_code = 'token_primary' THEN rt.gross_revenue_cents ELSE 0 END) as token_primary_revenue_cents,
  SUM(CASE WHEN rt.category_code = 'token_secondary' THEN rt.gross_revenue_cents ELSE 0 END) as token_secondary_revenue_cents,
  SUM(CASE WHEN rt.category_code = 'derivative' THEN rt.gross_revenue_cents ELSE 0 END) as derivative_revenue_cents,

  -- Total artist payouts
  SUM(rt.artist_payout_cents) as total_artist_payout_cents,
  SUM(CASE WHEN rt.artist_paid = TRUE THEN rt.artist_payout_cents ELSE 0 END) as paid_artist_payout_cents,
  SUM(CASE WHEN rt.artist_paid = FALSE THEN rt.artist_payout_cents ELSE 0 END) as unpaid_artist_payout_cents,

  -- Total platform fees
  SUM(rt.platform_fee_cents) as total_platform_fee_cents,

  -- USD convenience
  ROUND(SUM(rt.artist_payout_cents) / 100.0, 2) as total_artist_payout_usd,
  ROUND(SUM(CASE WHEN rt.artist_paid = FALSE THEN rt.artist_payout_cents ELSE 0 END) / 100.0, 2) as unpaid_artist_payout_usd

FROM revenue_transactions rt
GROUP BY rt.artist_id;

-- View: Masterwork Revenue Summary
CREATE VIEW IF NOT EXISTS v_masterwork_revenue_summary AS
SELECT
  rt.master_id,
  m.title,
  p.full_name AS artist_name,

  -- Cost recovery status
  crt.total_costs_cents,
  crt.recovered_cents,
  crt.remaining_cents,
  crt.recovery_completed,

  -- Revenue by category
  SUM(rt.gross_revenue_cents) as total_gross_revenue_cents,
  SUM(rt.cost_recovery_cents) as total_cost_recovery_cents,
  SUM(rt.net_revenue_cents) as total_net_revenue_cents,

  -- Payouts
  SUM(rt.artist_payout_cents) as total_artist_payout_cents,
  SUM(rt.platform_fee_cents) as total_platform_fee_cents,

  -- Transaction count
  COUNT(rt.transaction_id) as transaction_count,

  -- USD convenience
  ROUND(SUM(rt.gross_revenue_cents) / 100.0, 2) as total_gross_revenue_usd,
  ROUND(SUM(rt.net_revenue_cents) / 100.0, 2) as total_net_revenue_usd,
  ROUND(SUM(rt.artist_payout_cents) / 100.0, 2) as total_artist_payout_usd

FROM revenue_transactions rt
JOIN master_assets m ON rt.master_id = m.master_id
JOIN people p ON m.creator_person_id = p.person_id
LEFT JOIN cost_recovery_tracking crt ON rt.master_id = crt.master_id
GROUP BY rt.master_id, m.title, p.full_name;

-- View: Revenue Category Performance
CREATE VIEW IF NOT EXISTS v_revenue_category_performance AS
SELECT
  rc.category_code,
  rc.category_name,
  rc.default_artist_pct,
  rc.default_platform_pct,

  -- Transaction counts
  COUNT(rt.transaction_id) as transaction_count,

  -- Revenue totals
  SUM(rt.gross_revenue_cents) as total_gross_revenue_cents,
  SUM(rt.net_revenue_cents) as total_net_revenue_cents,
  SUM(rt.artist_payout_cents) as total_artist_payout_cents,
  SUM(rt.platform_fee_cents) as total_platform_fee_cents,

  -- Averages
  AVG(rt.gross_revenue_cents) as avg_gross_revenue_cents,
  AVG(rt.artist_payout_cents) as avg_artist_payout_cents,

  -- USD convenience
  ROUND(SUM(rt.gross_revenue_cents) / 100.0, 2) as total_gross_revenue_usd,
  ROUND(SUM(rt.artist_payout_cents) / 100.0, 2) as total_artist_payout_usd

FROM revenue_categories rc
LEFT JOIN revenue_transactions rt ON rc.category_code = rt.category_code
GROUP BY rc.category_code, rc.category_name, rc.default_artist_pct, rc.default_platform_pct;

-- =============================================================================
-- TRIGGERS
-- =============================================================================

-- Auto-update timestamps
CREATE TRIGGER IF NOT EXISTS trg_revenue_categories_updated_at
AFTER UPDATE ON revenue_categories
FOR EACH ROW
BEGIN
  UPDATE revenue_categories
  SET updated_at = datetime('now')
  WHERE category_id = NEW.category_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_artist_revenue_agreements_updated_at
AFTER UPDATE ON artist_revenue_agreements
FOR EACH ROW
BEGIN
  UPDATE artist_revenue_agreements
  SET updated_at = datetime('now')
  WHERE agreement_id = NEW.agreement_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_cost_recovery_tracking_updated_at
AFTER UPDATE ON cost_recovery_tracking
FOR EACH ROW
BEGIN
  UPDATE cost_recovery_tracking
  SET updated_at = datetime('now')
  WHERE tracking_id = NEW.tracking_id;
END;

-- Auto-complete cost recovery when threshold met
CREATE TRIGGER IF NOT EXISTS trg_cost_recovery_tracking_check_completion
AFTER UPDATE OF recovered_cents ON cost_recovery_tracking
FOR EACH ROW
WHEN NEW.recovered_cents >= (
  NEW.capture_cost_cents + NEW.mastering_cost_cents + NEW.minting_cost_cents +
  NEW.marketing_cost_cents + NEW.other_costs_cents
)
BEGIN
  UPDATE cost_recovery_tracking
  SET recovery_completed = TRUE
  WHERE tracking_id = NEW.tracking_id;
END;

-- =============================================================================
-- VALIDATION QUERIES
-- =============================================================================

-- Verify revenue categories
SELECT
  category_code,
  category_name,
  default_artist_pct,
  default_platform_pct,
  default_artist_pct + default_platform_pct as total_pct
FROM revenue_categories
ORDER BY category_code;

-- Migration complete
SELECT 'Migration 037: Revenue Sharing System - COMPLETE' as status;
