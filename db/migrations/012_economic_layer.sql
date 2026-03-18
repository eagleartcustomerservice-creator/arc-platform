-- Migration 010: Economic Layer - Royalties, Splits, and Financial Ledgers
-- Sprint 4: Complete financial infrastructure with artist payouts

-- Revenue splits configuration (who gets what from each transaction type)
CREATE TABLE IF NOT EXISTS revenue_splits (
  split_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  split_type TEXT NOT NULL CHECK(split_type IN ('primary_sale','secondary_sale','print_sale','license_fee')),
  recipient_person_id TEXT NOT NULL,
  split_percentage REAL NOT NULL CHECK(split_percentage >= 0 AND split_percentage <= 100),
  split_basis TEXT NOT NULL CHECK(split_basis IN ('gross','net')),
  active BOOLEAN DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(recipient_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_splits_master ON revenue_splits(master_id);
CREATE INDEX IF NOT EXISTS idx_splits_recipient ON revenue_splits(recipient_person_id);
CREATE INDEX IF NOT EXISTS idx_splits_type ON revenue_splits(split_type);

-- Financial transactions (append-only ledger)
CREATE TABLE IF NOT EXISTS financial_transactions (
  transaction_id TEXT PRIMARY KEY,
  transaction_type TEXT NOT NULL CHECK(transaction_type IN ('sale','royalty','platform_fee','payout','refund','adjustment')),
  related_order_id TEXT, -- Link to marketplace_orders
  related_transfer_id TEXT, -- Link to token_transfers
  from_person_id TEXT,
  to_person_id TEXT,
  amount_usd REAL NOT NULL,
  currency TEXT DEFAULT 'USD',
  status TEXT NOT NULL CHECK(status IN ('pending','completed','failed','reversed')),
  payment_method TEXT,
  external_reference TEXT, -- Stripe charge ID, bank transfer ref
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  settled_at TEXT,
  FOREIGN KEY(from_person_id) REFERENCES people(person_id),
  FOREIGN KEY(to_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_fin_tx_type ON financial_transactions(transaction_type);
CREATE INDEX IF NOT EXISTS idx_fin_tx_from ON financial_transactions(from_person_id);
CREATE INDEX IF NOT EXISTS idx_fin_tx_to ON financial_transactions(to_person_id);
CREATE INDEX IF NOT EXISTS idx_fin_tx_order ON financial_transactions(related_order_id);
CREATE INDEX IF NOT EXISTS idx_fin_tx_status ON financial_transactions(status);

-- Artist earnings summary (computed view, periodically updated)
CREATE TABLE IF NOT EXISTS artist_earnings (
  earning_id TEXT PRIMARY KEY,
  artist_person_id TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  total_sales_usd REAL DEFAULT 0,
  total_royalties_usd REAL DEFAULT 0,
  total_platform_fees_usd REAL DEFAULT 0,
  net_earnings_usd REAL DEFAULT 0,
  payout_status TEXT CHECK(payout_status IN ('pending','processing','paid','failed')),
  payout_date TEXT,
  payout_reference TEXT, -- Stripe transfer ID
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(artist_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_earnings_artist ON artist_earnings(artist_person_id);
CREATE INDEX IF NOT EXISTS idx_earnings_period ON artist_earnings(period_start, period_end);
CREATE INDEX IF NOT EXISTS idx_earnings_status ON artist_earnings(payout_status);

-- Stripe Connect accounts (for artist payouts)
CREATE TABLE IF NOT EXISTS stripe_connect_accounts (
  account_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL UNIQUE,
  stripe_account_id TEXT NOT NULL UNIQUE,
  account_type TEXT CHECK(account_type IN ('express','standard','custom')),
  onboarding_complete BOOLEAN DEFAULT 0,
  payouts_enabled BOOLEAN DEFAULT 0,
  charges_enabled BOOLEAN DEFAULT 0,
  requirements_json TEXT, -- Outstanding KYC requirements
  capabilities_json TEXT, -- Enabled capabilities
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_stripe_person ON stripe_connect_accounts(person_id);
CREATE INDEX IF NOT EXISTS idx_stripe_account ON stripe_connect_accounts(stripe_account_id);

-- Platform configuration (fees, royalties)
CREATE TABLE IF NOT EXISTS platform_config (
  config_key TEXT PRIMARY KEY,
  config_value TEXT NOT NULL,
  value_type TEXT NOT NULL CHECK(value_type IN ('string','number','boolean','json')),
  description TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed default platform configuration
INSERT INTO platform_config (config_key, config_value, value_type, description, updated_at)
VALUES
  ('platform_fee_percentage', '10.0', 'number', 'Platform fee as percentage of sale', datetime('now')),
  ('artist_royalty_percentage', '10.0', 'number', 'Default artist royalty on secondary sales', datetime('now')),
  ('payout_minimum_usd', '25.0', 'number', 'Minimum balance for payout', datetime('now')),
  ('payout_schedule', 'weekly', 'string', 'Payout schedule: daily, weekly, monthly', datetime('now')),
  ('stripe_enabled', 'false', 'boolean', 'Whether Stripe Connect is enabled', datetime('now'))
ON CONFLICT(config_key) DO NOTHING;
