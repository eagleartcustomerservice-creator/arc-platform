-- Migration 407: EFOS Production Costs
-- Material cost tracking for production cost/profit estimation.

CREATE TABLE IF NOT EXISTS efos_material_costs (
  cost_id                 TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  material_id             TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  cost_per_unit_cents     INTEGER NOT NULL,
  gpu_cost_per_second_cents INTEGER NOT NULL DEFAULT 1,
  sale_price_per_unit_cents INTEGER NOT NULL,
  status                  TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','deprecated')),
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_mat_costs_material
  ON efos_material_costs(material_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_mat_costs_active
  ON efos_material_costs(material_id) WHERE status = 'active';

-- Seed: ChromaLuxe material costs (example pricing)
INSERT OR IGNORE INTO efos_material_costs (
  cost_id, material_id, cost_per_unit_cents, gpu_cost_per_second_cents,
  sale_price_per_unit_cents, status
) VALUES
  ('cost_gloss_white',   'sub_mat_gloss_white',   4500, 1, 15000, 'active'),
  ('cost_matte_white',   'sub_mat_matte_white',   4500, 1, 15000, 'active'),
  ('cost_clear_alum',    'sub_mat_clear_alum',    5500, 1, 18000, 'active'),
  ('cost_brushed_alum',  'sub_mat_brushed_alum',  5500, 1, 18000, 'active');
