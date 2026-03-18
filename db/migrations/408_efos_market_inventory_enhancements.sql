-- Migration 408: EFOS Market Intelligence + Inventory Enhancements
-- Market multipliers, purchase orders, usage hours tracking.

-- ── Market Multipliers ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_market_multipliers (
  multiplier_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_id         TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  demand_multiplier   REAL NOT NULL DEFAULT 1.0,
  scarcity_multiplier REAL NOT NULL DEFAULT 1.0,
  effective_multiplier REAL NOT NULL DEFAULT 1.0,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','disabled')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_market_mult_material
  ON efos_market_multipliers(material_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_market_mult_active
  ON efos_market_multipliers(material_id) WHERE status = 'active';

-- ── Purchase Orders ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_purchase_orders (
  order_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  hub_id              TEXT NOT NULL
    REFERENCES efos_production_hubs(hub_id),
  material_id         TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  quantity            INTEGER NOT NULL,
  supplier_name       TEXT NOT NULL,
  lead_time_days      INTEGER NOT NULL,
  expected_arrival    TEXT NOT NULL,
  cost_cents          INTEGER,
  status              TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','ordered','delivered','cancelled')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_po_hub
  ON efos_purchase_orders(hub_id);
CREATE INDEX IF NOT EXISTS idx_efos_po_status
  ON efos_purchase_orders(status);

-- ── Usage Hours on Production Nodes ─────────────────────────────────────
ALTER TABLE efos_production_nodes ADD COLUMN total_usage_hours REAL DEFAULT 0;

-- ── Seed: Market Multipliers (all 1.0 defaults) ────────────────────────
INSERT OR IGNORE INTO efos_market_multipliers (
  multiplier_id, material_id, demand_multiplier, scarcity_multiplier,
  effective_multiplier, status
) VALUES
  ('mkt_gloss_white',  'sub_mat_gloss_white',  1.0, 1.0, 1.0, 'active'),
  ('mkt_matte_white',  'sub_mat_matte_white',  1.0, 1.0, 1.0, 'active'),
  ('mkt_clear_alum',   'sub_mat_clear_alum',   1.0, 1.0, 1.0, 'active'),
  ('mkt_brushed_alum', 'sub_mat_brushed_alum', 1.0, 1.0, 1.0, 'active');
