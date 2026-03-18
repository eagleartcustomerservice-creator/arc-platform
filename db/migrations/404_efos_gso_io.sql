-- Migration 404: EFOS GSO-IO — Production Hubs, Nodes, Inventory, Job Assignments
-- Global scale orchestration and inventory optimization infrastructure.

-- ── Production Hubs ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_production_hubs (
  hub_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  hub_name        TEXT NOT NULL,
  region          TEXT NOT NULL,
  latitude        REAL,
  longitude       REAL,
  status          TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','inactive','maintenance')),
  description     TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_hubs_status ON efos_production_hubs(status);
CREATE INDEX IF NOT EXISTS idx_efos_hubs_region ON efos_production_hubs(region);

-- ── Production Nodes ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_production_nodes (
  node_id                 TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  hub_id                  TEXT NOT NULL
    REFERENCES efos_production_hubs(hub_id),
  device_profile_id       TEXT NOT NULL
    REFERENCES efos_sublimation_device_profiles(device_profile_id),
  node_name               TEXT NOT NULL,
  capacity_jobs_per_day   INTEGER DEFAULT 50,
  current_queue_size      INTEGER DEFAULT 0,
  certification_status    TEXT NOT NULL DEFAULT 'certified'
    CHECK(certification_status IN ('certified','calibration_warning','out_of_spec','maintenance_required')),
  last_health_score       REAL,
  last_delta_e_avg        REAL,
  status                  TEXT NOT NULL DEFAULT 'online'
    CHECK(status IN ('online','offline','maintenance')),
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_nodes_hub_device_online
  ON efos_production_nodes(hub_id, device_profile_id) WHERE status = 'online';
CREATE INDEX IF NOT EXISTS idx_efos_nodes_hub ON efos_production_nodes(hub_id);
CREATE INDEX IF NOT EXISTS idx_efos_nodes_status ON efos_production_nodes(status);

-- ── Hub Inventory ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_hub_inventory (
  inventory_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  hub_id              TEXT NOT NULL
    REFERENCES efos_production_hubs(hub_id),
  material_id         TEXT NOT NULL
    REFERENCES efos_sublimation_materials(material_id),
  quantity_on_hand    INTEGER NOT NULL DEFAULT 0,
  quantity_reserved   INTEGER NOT NULL DEFAULT 0,
  reorder_threshold   INTEGER NOT NULL DEFAULT 10,
  reorder_quantity    INTEGER NOT NULL DEFAULT 50,
  last_restocked_at   TEXT,
  status              TEXT NOT NULL DEFAULT 'in_stock'
    CHECK(status IN ('in_stock','low_stock','out_of_stock')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_inventory_hub_material
  ON efos_hub_inventory(hub_id, material_id);
CREATE INDEX IF NOT EXISTS idx_efos_inventory_hub ON efos_hub_inventory(hub_id);
CREATE INDEX IF NOT EXISTS idx_efos_inventory_status ON efos_hub_inventory(status);

-- ── Job Assignments ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS efos_job_assignments (
  assignment_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  sublimation_job_id  TEXT NOT NULL
    REFERENCES efos_sublimation_jobs(sublimation_job_id),
  node_id             TEXT NOT NULL
    REFERENCES efos_production_nodes(node_id),
  hub_id              TEXT NOT NULL
    REFERENCES efos_production_hubs(hub_id),
  score               REAL NOT NULL,
  status              TEXT NOT NULL DEFAULT 'assigned'
    CHECK(status IN ('assigned','in_progress','completed','cancelled')),
  assigned_at         TEXT NOT NULL,
  completed_at        TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_assignments_job ON efos_job_assignments(sublimation_job_id);
CREATE INDEX IF NOT EXISTS idx_efos_assignments_node ON efos_job_assignments(node_id);

-- ── Seed: Local Studio Hub ────────────────────────────────────────────
INSERT OR IGNORE INTO efos_production_hubs (
  hub_id, hub_name, region, latitude, longitude, status, description
) VALUES
  ('local_hub_001', 'Local Studio', 'local', NULL, NULL, 'active', 'Single-node local production hub');

-- ── Seed: Production Nodes (F570 + F9470) ─────────────────────────────
INSERT OR IGNORE INTO efos_production_nodes (
  node_id, hub_id, device_profile_id, node_name, capacity_jobs_per_day,
  current_queue_size, certification_status, last_health_score, status
) VALUES
  ('local_node_f570',  'local_hub_001', 'sub_dev_f570',  'Sawgrass F570 — Local',  20, 0, 'certified', NULL, 'online'),
  ('local_node_f9470', 'local_hub_001', 'sub_dev_f9470', 'Sawgrass F9470 — Local', 50, 0, 'certified', NULL, 'online');

-- ── Seed: Hub Inventory (4 ChromaLuxe materials × 100 units each) ─────
INSERT OR IGNORE INTO efos_hub_inventory (
  inventory_id, hub_id, material_id,
  quantity_on_hand, quantity_reserved, reorder_threshold, reorder_quantity,
  status
) VALUES
  ('inv_local_gloss',   'local_hub_001', 'sub_mat_gloss_white',   100, 10, 10, 50, 'in_stock'),
  ('inv_local_matte',   'local_hub_001', 'sub_mat_matte_white',   100, 10, 10, 50, 'in_stock'),
  ('inv_local_clear',   'local_hub_001', 'sub_mat_clear_alum',    100, 10, 10, 50, 'in_stock'),
  ('inv_local_brushed', 'local_hub_001', 'sub_mat_brushed_alum',  100, 10, 10, 50, 'in_stock');
