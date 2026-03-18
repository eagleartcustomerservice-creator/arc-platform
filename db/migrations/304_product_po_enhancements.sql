-- Migration 304: Product & Purchase Order Enhancements
-- product_cost_history, po_receipts, three_way_matches

CREATE TABLE IF NOT EXISTS product_cost_history (
  history_id    TEXT PRIMARY KEY,
  product_id    TEXT NOT NULL,
  cost_cents    INTEGER NOT NULL,
  effective_at  TEXT NOT NULL DEFAULT (datetime('now')),
  reason        TEXT,
  created_by    TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_product_cost_product
  ON product_cost_history(product_id, effective_at DESC);

CREATE TABLE IF NOT EXISTS po_receipts (
  receipt_id    TEXT PRIMARY KEY,
  po_id         TEXT NOT NULL,
  line_id       TEXT,
  quantity      INTEGER NOT NULL,
  received_at   TEXT NOT NULL DEFAULT (datetime('now')),
  condition     TEXT NOT NULL DEFAULT 'good' CHECK (condition IN ('good','damaged','rejected')),
  notes         TEXT,
  received_by   TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_po_receipts_po
  ON po_receipts(po_id);

CREATE TABLE IF NOT EXISTS three_way_matches (
  match_id      TEXT PRIMARY KEY,
  po_id         TEXT NOT NULL,
  receipt_id    TEXT,
  invoice_id    TEXT,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','matched','discrepancy','approved','rejected')),
  po_amount_cents     INTEGER,
  receipt_amount_cents INTEGER,
  invoice_amount_cents INTEGER,
  variance_cents      INTEGER DEFAULT 0,
  notes         TEXT,
  matched_by    TEXT,
  matched_at    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_three_way_po
  ON three_way_matches(po_id);
