-- ============================================================
-- Migration 132 — Products, Services & Inventory Management
-- ============================================================

-- Product categories
CREATE TABLE IF NOT EXISTS product_category (
  category_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name          TEXT NOT NULL,
  code          TEXT UNIQUE,
  description   TEXT,
  parent_category_id TEXT REFERENCES product_category(category_id),
  sort_order    INTEGER NOT NULL DEFAULT 0,
  is_active     INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_product_category_active ON product_category(is_active);
CREATE INDEX IF NOT EXISTS idx_product_category_parent ON product_category(parent_category_id);

-- Products & services
CREATE TABLE IF NOT EXISTS product (
  product_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sku               TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  description       TEXT,
  type              TEXT NOT NULL CHECK(type IN ('product','service')),
  category_id       TEXT REFERENCES product_category(category_id),
  unit_price_cents  INTEGER NOT NULL,
  cost_price_cents  INTEGER NOT NULL DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'usd',
  tax_rate_id       TEXT,
  unit_of_measure   TEXT NOT NULL DEFAULT 'unit',
  is_trackable      INTEGER NOT NULL DEFAULT 1,
  reorder_point     INTEGER NOT NULL DEFAULT 0,
  reorder_quantity  INTEGER NOT NULL DEFAULT 0,
  quantity_on_hand  INTEGER NOT NULL DEFAULT 0,
  quantity_reserved INTEGER NOT NULL DEFAULT 0,
  image_url         TEXT,
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','inactive','archived')),
  created_by        TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_product_sku ON product(sku);
CREATE INDEX IF NOT EXISTS idx_product_type ON product(type);
CREATE INDEX IF NOT EXISTS idx_product_category ON product(category_id);
CREATE INDEX IF NOT EXISTS idx_product_status ON product(status);

-- Inventory transaction ledger (immutable)
CREATE TABLE IF NOT EXISTS inventory_transaction (
  transaction_id  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  product_id      TEXT NOT NULL REFERENCES product(product_id),
  type            TEXT NOT NULL CHECK(type IN ('purchase','sale','adjustment','return','transfer','write_off')),
  quantity         INTEGER NOT NULL,
  unit_cost_cents  INTEGER,
  reference_type   TEXT,
  reference_id     TEXT,
  notes            TEXT,
  performed_by     TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_inv_txn_product ON inventory_transaction(product_id);
CREATE INDEX IF NOT EXISTS idx_inv_txn_type ON inventory_transaction(type);
CREATE INDEX IF NOT EXISTS idx_inv_txn_ref ON inventory_transaction(reference_type, reference_id);

-- Product attachments (invoices, POs, receipts, memos linked to products)
CREATE TABLE IF NOT EXISTS product_attachment (
  attachment_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  product_id    TEXT NOT NULL REFERENCES product(product_id),
  document_type TEXT NOT NULL CHECK(document_type IN ('invoice','purchase_order','receipt','memo','warranty','specification','other')),
  document_id   TEXT,
  title         TEXT NOT NULL,
  description   TEXT,
  file_url      TEXT,
  created_by    TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_product_attachment_product ON product_attachment(product_id);
CREATE INDEX IF NOT EXISTS idx_product_attachment_doctype ON product_attachment(document_type);

-- Purchase orders
CREATE TABLE IF NOT EXISTS purchase_order (
  po_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  po_number       TEXT UNIQUE,
  vendor_id       TEXT REFERENCES vendor(vendor_id),
  status          TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','partial','received','cancelled')),
  order_date      TEXT,
  expected_date   TEXT,
  received_date   TEXT,
  subtotal_cents  INTEGER NOT NULL DEFAULT 0,
  tax_cents       INTEGER NOT NULL DEFAULT 0,
  total_cents     INTEGER NOT NULL DEFAULT 0,
  currency        TEXT NOT NULL DEFAULT 'usd',
  shipping_address TEXT,
  notes           TEXT,
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_po_status ON purchase_order(status);
CREATE INDEX IF NOT EXISTS idx_po_vendor ON purchase_order(vendor_id);
CREATE INDEX IF NOT EXISTS idx_po_number ON purchase_order(po_number);

-- Purchase order line items
CREATE TABLE IF NOT EXISTS purchase_order_line (
  line_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  po_id             TEXT NOT NULL REFERENCES purchase_order(po_id),
  product_id        TEXT REFERENCES product(product_id),
  description       TEXT NOT NULL,
  quantity          INTEGER NOT NULL,
  unit_price_cents  INTEGER NOT NULL,
  amount_cents      INTEGER NOT NULL,
  quantity_received INTEGER NOT NULL DEFAULT 0,
  sort_order        INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_po_line_po ON purchase_order_line(po_id);

-- GL accounts for inventory system
INSERT OR IGNORE INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, description)
VALUES
  ('1070', 'Inventory - Products', 'asset', 'debit', 'Finished goods and merchandise inventory'),
  ('4100', 'Product Sales Revenue', 'revenue', 'credit', 'Revenue from product and service sales'),
  ('5010', 'Cost of Goods Sold', 'expense', 'debit', 'Cost of goods sold for products');

-- PO number sequence
INSERT OR IGNORE INTO billing_sequence (sequence_name, current_value)
VALUES ('po_number', 0);

-- Seed default product categories
INSERT OR IGNORE INTO product_category (category_id, name, code, description, sort_order) VALUES
  ('cat_print',      'Print Products',     'PRINT',     'Physical print products and editions',          1),
  ('cat_digital',    'Digital Products',    'DIGITAL',   'Digital files, downloads, and licenses',        2),
  ('cat_frame',      'Framing & Mounting',  'FRAME',     'Frames, mounts, and presentation materials',   3),
  ('cat_packaging',  'Packaging & Shipping','PACKAGING', 'Packaging materials and shipping supplies',     4),
  ('cat_service',    'Professional Services','SERVICE',  'Consultation, restoration, and lab services',   5),
  ('cat_supplies',   'Studio Supplies',     'SUPPLIES',  'Studio materials, chemicals, and consumables',  6),
  ('cat_equipment',  'Equipment',           'EQUIPMENT', 'Hardware, cameras, scanners, and accessories',  7),
  ('cat_licensing',  'Licensing',           'LICENSING', 'Licensing fees and royalty products',            8);
