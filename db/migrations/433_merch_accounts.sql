-- Migration 433: Merch Accounts Phase 4
-- Saved designs table + person_id on orders + account columns on people

CREATE TABLE IF NOT EXISTS merch_saved_designs (
  design_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  template_id TEXT NOT NULL,
  design_name TEXT NOT NULL,
  design_json TEXT NOT NULL,
  thumbnail_data_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_merch_designs_person ON merch_saved_designs(person_id);

ALTER TABLE merch_orders ADD COLUMN person_id TEXT;
CREATE INDEX IF NOT EXISTS idx_merch_orders_person ON merch_orders(person_id);

ALTER TABLE people ADD COLUMN shipping_address_json TEXT;
ALTER TABLE people ADD COLUMN notification_prefs_json TEXT;
