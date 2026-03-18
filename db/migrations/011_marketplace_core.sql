-- Migration 009: Marketplace Core - Cart, Checkout, Orders
-- Sprint 3: Working marketplace with deterministic settlement (no blockchain dependency)

-- Token listings (marketplace availability)
CREATE TABLE IF NOT EXISTS token_listings (
  listing_id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL,
  seller_person_id TEXT NOT NULL,
  price_usd REAL NOT NULL,
  list_price_usd REAL, -- Original price for discount tracking
  listing_type TEXT NOT NULL CHECK(listing_type IN ('fixed_price','auction','offer')),
  status TEXT NOT NULL CHECK(status IN ('active','sold','cancelled','expired')),
  listed_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT,
  sold_at TEXT,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE CASCADE,
  FOREIGN KEY(seller_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_listings_token ON token_listings(token_id);
CREATE INDEX IF NOT EXISTS idx_listings_seller ON token_listings(seller_person_id);
CREATE INDEX IF NOT EXISTS idx_listings_status ON token_listings(status);
CREATE INDEX IF NOT EXISTS idx_listings_listed_at ON token_listings(listed_at);

-- Token transfers (ownership history) - append-only
CREATE TABLE IF NOT EXISTS token_transfers (
  transfer_id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL,
  from_person_id TEXT,
  to_person_id TEXT NOT NULL,
  transfer_type TEXT NOT NULL CHECK(transfer_type IN ('mint','sale','gift','burn','claim')),
  sale_price_usd REAL,
  royalty_paid_usd REAL,
  platform_fee_usd REAL,
  transferred_at TEXT NOT NULL DEFAULT (datetime('now')),
  transaction_ref TEXT, -- Payment/blockchain reference
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE CASCADE,
  FOREIGN KEY(from_person_id) REFERENCES people(person_id),
  FOREIGN KEY(to_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_transfers_token ON token_transfers(token_id);
CREATE INDEX IF NOT EXISTS idx_transfers_from ON token_transfers(from_person_id);
CREATE INDEX IF NOT EXISTS idx_transfers_to ON token_transfers(to_person_id);
CREATE INDEX IF NOT EXISTS idx_transfers_type ON token_transfers(transfer_type);
CREATE INDEX IF NOT EXISTS idx_transfers_date ON token_transfers(transferred_at);

-- Price history for market analytics
CREATE TABLE IF NOT EXISTS token_price_history (
  history_id TEXT PRIMARY KEY,
  token_id TEXT NOT NULL,
  price_usd REAL NOT NULL,
  event_type TEXT NOT NULL CHECK(event_type IN ('listed','sold','delisted','price_change')),
  recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_price_history_token ON token_price_history(token_id);
CREATE INDEX IF NOT EXISTS idx_price_history_date ON token_price_history(recorded_at);

-- Shopping carts
CREATE TABLE IF NOT EXISTS carts (
  cart_id TEXT PRIMARY KEY,
  person_id TEXT,
  session_id TEXT, -- For anonymous users
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at TEXT NOT NULL,
  FOREIGN KEY(person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_carts_person ON carts(person_id);
CREATE INDEX IF NOT EXISTS idx_carts_session ON carts(session_id);
CREATE INDEX IF NOT EXISTS idx_carts_expires ON carts(expires_at);

-- Cart items
CREATE TABLE IF NOT EXISTS cart_items (
  cart_item_id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  quantity INTEGER DEFAULT 1, -- Usually 1 for digital editions
  item_type TEXT NOT NULL CHECK(item_type IN ('digital_edition','print_order')),
  print_config TEXT, -- JSON: size, paper, finish (if print_order)
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(cart_id) REFERENCES carts(cart_id) ON DELETE CASCADE,
  FOREIGN KEY(token_id) REFERENCES tokens(token_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON cart_items(cart_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_token ON cart_items(token_id);

-- Checkout sessions (in-progress purchases)
CREATE TABLE IF NOT EXISTS checkout_sessions (
  session_id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL,
  person_id TEXT,
  email TEXT,
  shipping_address TEXT, -- JSON
  billing_address TEXT, -- JSON
  status TEXT NOT NULL CHECK(status IN ('pending','payment_processing','completed','failed','cancelled')),
  total_usd REAL NOT NULL,
  tax_usd REAL DEFAULT 0,
  shipping_usd REAL DEFAULT 0,
  payment_intent_id TEXT, -- Stripe/payment provider reference
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT,
  FOREIGN KEY(cart_id) REFERENCES carts(cart_id)
);

CREATE INDEX IF NOT EXISTS idx_checkout_cart ON checkout_sessions(cart_id);
CREATE INDEX IF NOT EXISTS idx_checkout_person ON checkout_sessions(person_id);
CREATE INDEX IF NOT EXISTS idx_checkout_status ON checkout_sessions(status);
CREATE INDEX IF NOT EXISTS idx_checkout_payment ON checkout_sessions(payment_intent_id);

-- Completed orders (after settlement)
CREATE TABLE IF NOT EXISTS marketplace_orders (
  order_id TEXT PRIMARY KEY,
  checkout_session_id TEXT NOT NULL,
  buyer_person_id TEXT NOT NULL,
  order_number TEXT NOT NULL UNIQUE, -- Human-friendly: ARC-2024-00001
  status TEXT NOT NULL CHECK(status IN ('confirmed','processing','shipped','delivered','cancelled','refunded')),
  total_usd REAL NOT NULL,
  items_json TEXT NOT NULL, -- Snapshot of purchased items (immutable)
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(checkout_session_id) REFERENCES checkout_sessions(session_id),
  FOREIGN KEY(buyer_person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_orders_buyer ON marketplace_orders(buyer_person_id);
CREATE INDEX IF NOT EXISTS idx_orders_number ON marketplace_orders(order_number);
CREATE INDEX IF NOT EXISTS idx_orders_status ON marketplace_orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON marketplace_orders(created_at);

-- Search index (SQLite FTS5)
CREATE VIRTUAL TABLE IF NOT EXISTS asset_search USING fts5(
  master_id UNINDEXED,
  title,
  creator_name,
  keywords,
  description,
  tokenize='porter'
);

-- Wishlists / favorites
CREATE TABLE IF NOT EXISTS collector_wishlists (
  wishlist_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  token_id TEXT NOT NULL,
  added_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(person_id) REFERENCES people(person_id),
  FOREIGN KEY(token_id) REFERENCES tokens(token_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wishlist_unique ON collector_wishlists(person_id, token_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_person ON collector_wishlists(person_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_token ON collector_wishlists(token_id);
