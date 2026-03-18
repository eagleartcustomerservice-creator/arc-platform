-- Migration 423: Exchange Order Types Enhancement

-- Add advanced order fields to share_orders
ALTER TABLE share_orders ADD COLUMN time_in_force TEXT DEFAULT 'GTC';
ALTER TABLE share_orders ADD COLUMN stop_price REAL;
ALTER TABLE share_orders ADD COLUMN order_subtype TEXT DEFAULT 'standard';
ALTER TABLE share_orders ADD COLUMN average_fill_price REAL;
ALTER TABLE share_orders ADD COLUMN client_order_id TEXT;

-- Trade confirmations
CREATE TABLE IF NOT EXISTS exchange_trade_confirmations (
  confirmation_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  trade_id          TEXT NOT NULL,
  listing_id        TEXT NOT NULL,
  buyer_id          TEXT NOT NULL,
  seller_id         TEXT NOT NULL,
  shares            INTEGER NOT NULL,
  price_per_share   REAL NOT NULL,
  total_value       REAL NOT NULL,
  buyer_fee         REAL,
  seller_fee        REAL,
  settlement_status TEXT,
  confirmation_json TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_confirms_trade ON exchange_trade_confirmations(trade_id);
CREATE INDEX IF NOT EXISTS idx_exchange_confirms_buyer ON exchange_trade_confirmations(buyer_id);
CREATE INDEX IF NOT EXISTS idx_exchange_confirms_seller ON exchange_trade_confirmations(seller_id);

-- Order modification history
CREATE TABLE IF NOT EXISTS exchange_order_modifications (
  modification_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  order_id          TEXT NOT NULL,
  person_id         TEXT NOT NULL,
  field_changed     TEXT NOT NULL,
  old_value         TEXT,
  new_value         TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_mods_order ON exchange_order_modifications(order_id);
