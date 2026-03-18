-- Secondary Marketplace for Fractional Shares
-- Migration: 082_secondary_marketplace.sql
-- Purpose: Enable peer-to-peer trading of fractional shares with order book, matching engine, and settlement

-- =============================================================================
-- SHARE ORDERS (Order Book)
-- =============================================================================

CREATE TABLE IF NOT EXISTS share_orders (
  order_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  person_id TEXT NOT NULL,
  order_type TEXT NOT NULL CHECK(order_type IN ('buy', 'sell')),
  order_status TEXT NOT NULL CHECK(order_status IN ('open', 'partially_filled', 'filled', 'cancelled', 'expired')) DEFAULT 'open',

  -- Order details
  shares_quantity INTEGER NOT NULL CHECK(shares_quantity > 0),
  shares_filled INTEGER NOT NULL DEFAULT 0,
  shares_remaining INTEGER NOT NULL,
  price_per_share_usd REAL NOT NULL CHECK(price_per_share_usd > 0),
  total_value_usd REAL NOT NULL,

  -- Order execution
  order_expiry TEXT, -- NULL = good-til-cancelled, datetime = expiry
  is_limit_order BOOLEAN NOT NULL DEFAULT 1, -- FALSE = market order
  min_fill_quantity INTEGER, -- Minimum shares per fill (partial fill protection)

  -- Timestamps
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  filled_at TEXT,
  cancelled_at TEXT,

  -- Platform fee
  platform_fee_usd REAL NOT NULL DEFAULT 0,
  platform_fee_bps INTEGER NOT NULL DEFAULT 250, -- 2.5%

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id),
  FOREIGN KEY (person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_share_orders_listing ON share_orders(listing_id);
CREATE INDEX IF NOT EXISTS idx_share_orders_person ON share_orders(person_id);
CREATE INDEX IF NOT EXISTS idx_share_orders_status ON share_orders(order_status);
CREATE INDEX IF NOT EXISTS idx_share_orders_type_price ON share_orders(order_type, price_per_share_usd);

-- Trigger to update shares_remaining on insert
CREATE TRIGGER IF NOT EXISTS trg_share_orders_remaining_insert
AFTER INSERT ON share_orders
BEGIN
  UPDATE share_orders
  SET shares_remaining = shares_quantity - shares_filled
  WHERE order_id = NEW.order_id;
END;

-- Trigger to update shares_remaining on update
CREATE TRIGGER IF NOT EXISTS trg_share_orders_remaining_update
AFTER UPDATE ON share_orders
BEGIN
  UPDATE share_orders
  SET shares_remaining = shares_quantity - shares_filled,
      updated_at = datetime('now')
  WHERE order_id = NEW.order_id;
END;

-- =============================================================================
-- TRADE EXECUTIONS (Matched Trades)
-- =============================================================================

CREATE TABLE IF NOT EXISTS trade_executions (
  trade_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,

  -- Order references
  buy_order_id TEXT NOT NULL,
  sell_order_id TEXT NOT NULL,
  buyer_person_id TEXT NOT NULL,
  seller_person_id TEXT NOT NULL,

  -- Trade details
  shares_quantity INTEGER NOT NULL CHECK(shares_quantity > 0),
  price_per_share_usd REAL NOT NULL CHECK(price_per_share_usd > 0),
  total_value_usd REAL NOT NULL,

  -- Fees
  buyer_platform_fee_usd REAL NOT NULL DEFAULT 0,
  seller_platform_fee_usd REAL NOT NULL DEFAULT 0,
  total_platform_fee_usd REAL NOT NULL DEFAULT 0,

  -- Settlement
  settlement_status TEXT NOT NULL CHECK(settlement_status IN ('pending', 'escrow_funded', 'shares_transferred', 'completed', 'failed')) DEFAULT 'pending',
  escrow_transaction_id TEXT,
  share_transfer_transaction_id TEXT,

  -- Timestamps
  matched_at TEXT NOT NULL DEFAULT (datetime('now')),
  settled_at TEXT,

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id),
  FOREIGN KEY (buy_order_id) REFERENCES share_orders(order_id),
  FOREIGN KEY (sell_order_id) REFERENCES share_orders(order_id),
  FOREIGN KEY (buyer_person_id) REFERENCES people(person_id),
  FOREIGN KEY (seller_person_id) REFERENCES people(person_id),
  FOREIGN KEY (escrow_transaction_id) REFERENCES share_transactions(transaction_id),
  FOREIGN KEY (share_transfer_transaction_id) REFERENCES share_transactions(transaction_id)
);

CREATE INDEX IF NOT EXISTS idx_trade_executions_listing ON trade_executions(listing_id);
CREATE INDEX IF NOT EXISTS idx_trade_executions_buyer ON trade_executions(buyer_person_id);
CREATE INDEX IF NOT EXISTS idx_trade_executions_seller ON trade_executions(seller_person_id);
CREATE INDEX IF NOT EXISTS idx_trade_executions_status ON trade_executions(settlement_status);
CREATE INDEX IF NOT EXISTS idx_trade_executions_matched_at ON trade_executions(matched_at DESC);

-- =============================================================================
-- PRICE HISTORY (Time-series price data)
-- =============================================================================

CREATE TABLE IF NOT EXISTS share_price_history (
  price_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,

  -- Price data
  timestamp TEXT NOT NULL,
  price_per_share_usd REAL NOT NULL,
  volume_shares INTEGER NOT NULL DEFAULT 0,
  volume_usd REAL NOT NULL DEFAULT 0,

  -- OHLC data (for charting)
  period_type TEXT NOT NULL CHECK(period_type IN ('1min', '5min', '15min', '1hour', '1day')),
  open_price REAL NOT NULL,
  high_price REAL NOT NULL,
  low_price REAL NOT NULL,
  close_price REAL NOT NULL,

  -- Aggregation
  trade_count INTEGER NOT NULL DEFAULT 0,

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id)
);

CREATE INDEX IF NOT EXISTS idx_price_history_listing_time ON share_price_history(listing_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_price_history_period ON share_price_history(listing_id, period_type, timestamp DESC);

-- =============================================================================
-- ORDER BOOK SNAPSHOTS (For analytics and market depth visualization)
-- =============================================================================

CREATE TABLE IF NOT EXISTS order_book_snapshots (
  snapshot_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  snapshot_at TEXT NOT NULL DEFAULT (datetime('now')),

  -- Bid side (buy orders)
  best_bid_price REAL,
  bid_depth_shares INTEGER DEFAULT 0,
  bid_depth_usd REAL DEFAULT 0,
  bid_order_count INTEGER DEFAULT 0,

  -- Ask side (sell orders)
  best_ask_price REAL,
  ask_depth_shares INTEGER DEFAULT 0,
  ask_depth_usd REAL DEFAULT 0,
  ask_order_count INTEGER DEFAULT 0,

  -- Spread
  spread_usd REAL,
  spread_pct REAL,
  mid_price REAL,

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id)
);

CREATE INDEX IF NOT EXISTS idx_order_book_snapshots_listing ON order_book_snapshots(listing_id, snapshot_at DESC);

-- =============================================================================
-- MARKET STATISTICS (Daily/hourly aggregates)
-- =============================================================================

CREATE TABLE IF NOT EXISTS market_statistics (
  stat_id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL,
  period_start TEXT NOT NULL,
  period_end TEXT NOT NULL,
  period_type TEXT NOT NULL CHECK(period_type IN ('hourly', 'daily', 'weekly', 'monthly')),

  -- Volume
  total_volume_shares INTEGER NOT NULL DEFAULT 0,
  total_volume_usd REAL NOT NULL DEFAULT 0,
  trade_count INTEGER NOT NULL DEFAULT 0,

  -- Price statistics
  avg_price REAL,
  min_price REAL,
  max_price REAL,
  price_change_usd REAL,
  price_change_pct REAL,

  -- Order book stats
  avg_spread_pct REAL,
  avg_bid_depth_shares INTEGER,
  avg_ask_depth_shares INTEGER,

  -- Unique participants
  unique_buyers INTEGER DEFAULT 0,
  unique_sellers INTEGER DEFAULT 0,

  FOREIGN KEY (listing_id) REFERENCES fractional_listings(listing_id)
);

CREATE INDEX IF NOT EXISTS idx_market_stats_listing ON market_statistics(listing_id, period_start DESC);
CREATE INDEX IF NOT EXISTS idx_market_stats_period ON market_statistics(period_type, period_start DESC);

-- =============================================================================
-- TRADE NOTIFICATIONS (User alerts for order fills)
-- =============================================================================

CREATE TABLE IF NOT EXISTS trade_notifications (
  notification_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  trade_id TEXT NOT NULL,
  order_id TEXT NOT NULL,

  notification_type TEXT NOT NULL CHECK(notification_type IN ('order_filled', 'order_partially_filled', 'order_cancelled', 'trade_settled')),
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT 0,

  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  read_at TEXT,

  FOREIGN KEY (person_id) REFERENCES people(person_id),
  FOREIGN KEY (trade_id) REFERENCES trade_executions(trade_id),
  FOREIGN KEY (order_id) REFERENCES share_orders(order_id)
);

CREATE INDEX IF NOT EXISTS idx_trade_notifications_person ON trade_notifications(person_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_trade_notifications_unread ON trade_notifications(person_id, is_read, created_at DESC);

-- =============================================================================
-- PLATFORM CONFIGURATION
-- =============================================================================

INSERT OR IGNORE INTO platform_config (config_key, config_value, value_type, description, updated_at) VALUES
  ('marketplace_enabled', 'true', 'boolean', 'Enable secondary marketplace trading', datetime('now')),
  ('marketplace_platform_fee_bps', '250', 'number', 'Platform fee on trades (2.5%)', datetime('now')),
  ('marketplace_min_order_value_usd', '100', 'number', 'Minimum order value in USD', datetime('now')),
  ('marketplace_max_spread_pct', '50', 'number', 'Maximum allowed bid-ask spread %', datetime('now')),
  ('marketplace_order_expiry_days', '30', 'number', 'Default order expiry in days', datetime('now')),
  ('marketplace_settlement_timeout_hours', '48', 'number', 'Settlement timeout in hours', datetime('now'));
