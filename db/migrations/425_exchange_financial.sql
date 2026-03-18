-- Migration 425: Exchange Financial Infrastructure

CREATE TABLE IF NOT EXISTS exchange_tax_lots (
  lot_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id           TEXT NOT NULL,
  listing_id          TEXT NOT NULL,
  shares              INTEGER NOT NULL,
  cost_basis_cents    INTEGER NOT NULL,
  cost_per_share_cents INTEGER NOT NULL,
  acquired_at         TEXT NOT NULL,
  sold_shares         INTEGER DEFAULT 0,
  realized_gain_cents INTEGER DEFAULT 0,
  status              TEXT NOT NULL DEFAULT 'open'
    CHECK(status IN ('open','partially_sold','closed')),
  trade_id            TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_lots_person ON exchange_tax_lots(person_id);
CREATE INDEX IF NOT EXISTS idx_exchange_lots_listing ON exchange_tax_lots(listing_id);
CREATE INDEX IF NOT EXISTS idx_exchange_lots_status ON exchange_tax_lots(status);

CREATE TABLE IF NOT EXISTS exchange_fee_tiers (
  tier_id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  tier_name           TEXT NOT NULL,
  min_volume_30d_usd  REAL NOT NULL DEFAULT 0,
  maker_fee_bps       INTEGER NOT NULL,
  taker_fee_bps       INTEGER NOT NULL,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','disabled')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_fees_status ON exchange_fee_tiers(status);

CREATE TABLE IF NOT EXISTS exchange_dividend_schedule (
  schedule_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  listing_id          TEXT NOT NULL,
  frequency           TEXT NOT NULL
    CHECK(frequency IN ('monthly','quarterly','annual','one_time')),
  distribution_type   TEXT,
  next_distribution_date TEXT,
  last_distributed_at TEXT,
  auto_distribute     INTEGER NOT NULL DEFAULT 0 CHECK(auto_distribute IN (0, 1)),
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','paused','completed')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_div_listing ON exchange_dividend_schedule(listing_id);
CREATE INDEX IF NOT EXISTS idx_exchange_div_status ON exchange_dividend_schedule(status);
CREATE INDEX IF NOT EXISTS idx_exchange_div_next ON exchange_dividend_schedule(next_distribution_date);

-- Seed: Fee tiers
INSERT OR IGNORE INTO exchange_fee_tiers (tier_id, tier_name, min_volume_30d_usd, maker_fee_bps, taker_fee_bps, status) VALUES
  ('fee_standard',     'Standard',       0,       250, 250, 'active'),
  ('fee_active',       'Active Trader',  10000,   200, 200, 'active'),
  ('fee_professional', 'Professional',   100000,  150, 150, 'active'),
  ('fee_market_maker', 'Market Maker',   500000,  50,  100, 'active');
