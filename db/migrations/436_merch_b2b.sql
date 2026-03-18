-- Migration 436: Merch B2B Phase 7
-- Pricing tiers, quote requests, rosters, and org fields on people

-- ── Pricing Tiers ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS merch_pricing_tiers (
  tier_id TEXT PRIMARY KEY,
  tier_name TEXT NOT NULL,
  min_quantity INTEGER NOT NULL,
  max_quantity INTEGER,
  discount_pct REAL NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO merch_pricing_tiers (tier_id, tier_name, min_quantity, max_quantity, discount_pct, is_active, sort_order) VALUES
  ('tier_standard',  'Standard',  1,  9,    0,  1, 1),
  ('tier_bulk_10',   'Bulk 10+',  10, 24,  10,  1, 2),
  ('tier_bulk_25',   'Bulk 25+',  25, 49,  15,  1, 3),
  ('tier_bulk_50',   'Bulk 50+',  50, 99,  20,  1, 4);

-- ── Quote Requests ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS merch_quote_requests (
  quote_id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT,
  org_name TEXT,
  template_id TEXT,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  design_data_url TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_merch_quotes_email ON merch_quote_requests(customer_email);
CREATE INDEX IF NOT EXISTS idx_merch_quotes_status ON merch_quote_requests(status);

-- ── Rosters ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS merch_rosters (
  roster_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  roster_name TEXT NOT NULL,
  template_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_merch_rosters_person ON merch_rosters(person_id);

-- ── Roster Entries ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS merch_roster_entries (
  entry_id TEXT PRIMARY KEY,
  roster_id TEXT NOT NULL REFERENCES merch_rosters(roster_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  number TEXT,
  size TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_merch_roster_entries_roster ON merch_roster_entries(roster_id);

-- ── Org Fields on People ──────────────────────────────────────────────────────
ALTER TABLE people ADD COLUMN org_name TEXT;
ALTER TABLE people ADD COLUMN tax_id TEXT;
ALTER TABLE people ADD COLUMN billing_address_json TEXT;
ALTER TABLE people ADD COLUMN payment_terms TEXT;
