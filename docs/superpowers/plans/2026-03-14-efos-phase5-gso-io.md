# EFOS Phase 5 — GSO-IO (Global Scale Orchestration & Inventory Optimization) Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a global production orchestration layer with node/hub registry, material inventory tracking, job assignment optimization (weighted scoring), and production lifecycle management — enabling planet-scale distributed manufacturing while operating immediately on a single-node "hub of one."

**Architecture:** Four new services — `nodeRegistry.ts` (hub + node registration, metrics caching), `inventoryManager.ts` (material stock tracking, reservations, restock alerts), `jobAssignmentOptimizer.ts` (weighted scoring with Haversine distance + job assignment), `gsoioEngine.ts` (top-level orchestrator). New migration for hubs, nodes, inventory, and assignments. PM-CTC integration via DI for metrics sync.

**Tech Stack:** TypeScript, better-sqlite3, node:test

**Spec:** `docs/superpowers/specs/2026-03-14-efos-gso-io-engine-design.md`

**Depends on:** Phases 1-4 (migrations 400-403, 126 tests baseline)

**Import paths:** `../../dist-app/src/services/...`. Build with `npm run build:app`. Test with `node --experimental-strip-types --test`.

---

## Chunk 1: Migration + Services

### Task 1: Database Migration

**Files:**
- Create: `db/migrations/404_efos_gso_io.sql`

- [ ] **Step 1: Write the migration**

```sql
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
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add db/migrations/404_efos_gso_io.sql
git commit -m "feat(efos): add GSO-IO migration — hubs, nodes, inventory, assignments + seed"
```

---

### Task 2: Node Registry

**Files:**
- Create: `src/services/nodeRegistry.ts`

- [ ] **Step 1: Write the service**

```typescript
import { randomUUID } from 'crypto';

export class NodeRegistry {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  registerNode(
    hubId: string,
    deviceProfileId: string,
    name: string,
    capacity: number = 50,
  ): any {
    const id = randomUUID();
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO efos_production_nodes (
        node_id, hub_id, device_profile_id, node_name,
        capacity_jobs_per_day, current_queue_size, certification_status,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 0, 'certified', 'online', ?, ?)
    `).run(id, hubId, deviceProfileId, name, capacity, now, now);

    this.logger.info?.({ node_id: id, hub_id: hubId }, 'Node registered');

    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(id);
  }

  getNode(nodeId: string): any {
    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId);
  }

  getHubNodes(hubId: string, onlineOnly: boolean = false): any[] {
    if (onlineOnly) {
      return this.db.prepare(
        `SELECT * FROM efos_production_nodes
         WHERE hub_id = ? AND status = 'online' ORDER BY node_name`,
      ).all(hubId);
    }
    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE hub_id = ? ORDER BY node_name',
    ).all(hubId);
  }

  getAllNodes(onlineOnly: boolean = false): any[] {
    if (onlineOnly) {
      return this.db.prepare(
        `SELECT * FROM efos_production_nodes WHERE status = 'online' ORDER BY node_name`,
      ).all();
    }
    return this.db.prepare(
      'SELECT * FROM efos_production_nodes ORDER BY node_name',
    ).all();
  }

  updateNodeStatus(nodeId: string, status: string): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_production_nodes SET status = ?, updated_at = ? WHERE node_id = ?
    `).run(status, now, nodeId);

    this.logger.info?.({ node_id: nodeId, status }, 'Node status updated');

    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId);
  }

  updateNodeMetrics(
    nodeId: string,
    healthScore: number,
    deltaEAvg: number | null,
    queueSize: number,
  ): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_production_nodes
      SET last_health_score = ?, last_delta_e_avg = ?,
          current_queue_size = ?, updated_at = ?
      WHERE node_id = ?
    `).run(healthScore, deltaEAvg, queueSize, now, nodeId);

    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId);
  }

  updateCertificationStatus(nodeId: string, certStatus: string): any {
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_production_nodes
      SET certification_status = ?, updated_at = ?
      WHERE node_id = ?
    `).run(certStatus, now, nodeId);

    this.logger.info?.({ node_id: nodeId, certification_status: certStatus }, 'Certification updated');

    return this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId);
  }

  getHub(hubId: string): any {
    return this.db.prepare(
      'SELECT * FROM efos_production_hubs WHERE hub_id = ?',
    ).get(hubId);
  }

  getAllHubs(activeOnly: boolean = false): any[] {
    if (activeOnly) {
      return this.db.prepare(
        `SELECT * FROM efos_production_hubs WHERE status = 'active' ORDER BY hub_name`,
      ).all();
    }
    return this.db.prepare(
      'SELECT * FROM efos_production_hubs ORDER BY hub_name',
    ).all();
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/nodeRegistry.ts
git commit -m "feat(efos): add NodeRegistry — hub + node registration and metrics"
```

---

### Task 3: Inventory Manager

**Files:**
- Create: `src/services/inventoryManager.ts`

- [ ] **Step 1: Write the service**

```typescript
import { randomUUID } from 'crypto';

export class InventoryManager {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  getHubInventory(hubId: string): any[] {
    return this.db.prepare(
      `SELECT i.*, m.material_name
       FROM efos_hub_inventory i
       JOIN efos_sublimation_materials m ON i.material_id = m.material_id
       WHERE i.hub_id = ?
       ORDER BY m.material_name`,
    ).all(hubId);
  }

  checkMaterialAvailability(hubId: string, materialId: string, quantity: number = 1): boolean {
    const inv = this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE hub_id = ? AND material_id = ?',
    ).get(hubId, materialId) as any;

    if (!inv) return false;
    return (inv.quantity_on_hand - inv.quantity_reserved) >= quantity;
  }

  reserveMaterial(hubId: string, materialId: string, quantity: number): any {
    const inv = this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE hub_id = ? AND material_id = ?',
    ).get(hubId, materialId) as any;

    if (!inv) throw new Error(`No inventory record for hub=${hubId}, material=${materialId}`);

    const available = inv.quantity_on_hand - inv.quantity_reserved;
    if (available < quantity) {
      throw new Error(`Insufficient stock: available=${available}, requested=${quantity}`);
    }

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_hub_inventory
      SET quantity_reserved = quantity_reserved + ?, updated_at = ?
      WHERE inventory_id = ?
    `).run(quantity, now, inv.inventory_id);

    this.updateStockStatus(inv.inventory_id);

    this.logger.info?.({ hub_id: hubId, material_id: materialId, quantity }, 'Material reserved');

    return this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE inventory_id = ?',
    ).get(inv.inventory_id);
  }

  releaseMaterial(hubId: string, materialId: string, quantity: number): any {
    const inv = this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE hub_id = ? AND material_id = ?',
    ).get(hubId, materialId) as any;

    if (!inv) throw new Error(`No inventory record for hub=${hubId}, material=${materialId}`);

    const newReserved = Math.max(0, inv.quantity_reserved - quantity);
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE efos_hub_inventory
      SET quantity_reserved = ?, updated_at = ?
      WHERE inventory_id = ?
    `).run(newReserved, now, inv.inventory_id);

    this.updateStockStatus(inv.inventory_id);

    return this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE inventory_id = ?',
    ).get(inv.inventory_id);
  }

  consumeMaterial(hubId: string, materialId: string, quantity: number): any {
    const inv = this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE hub_id = ? AND material_id = ?',
    ).get(hubId, materialId) as any;

    if (!inv) throw new Error(`No inventory record for hub=${hubId}, material=${materialId}`);

    const newOnHand = Math.max(0, inv.quantity_on_hand - quantity);
    const newReserved = Math.max(0, inv.quantity_reserved - quantity);
    const now = new Date().toISOString();

    this.db.prepare(`
      UPDATE efos_hub_inventory
      SET quantity_on_hand = ?, quantity_reserved = ?, updated_at = ?
      WHERE inventory_id = ?
    `).run(newOnHand, newReserved, now, inv.inventory_id);

    this.updateStockStatus(inv.inventory_id);

    this.logger.info?.({ hub_id: hubId, material_id: materialId, quantity, remaining: newOnHand }, 'Material consumed');

    return this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE inventory_id = ?',
    ).get(inv.inventory_id);
  }

  restockMaterial(hubId: string, materialId: string, quantity: number): any {
    const inv = this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE hub_id = ? AND material_id = ?',
    ).get(hubId, materialId) as any;

    if (!inv) throw new Error(`No inventory record for hub=${hubId}, material=${materialId}`);

    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_hub_inventory
      SET quantity_on_hand = quantity_on_hand + ?, last_restocked_at = ?, updated_at = ?
      WHERE inventory_id = ?
    `).run(quantity, now, now, inv.inventory_id);

    this.updateStockStatus(inv.inventory_id);

    this.logger.info?.({ hub_id: hubId, material_id: materialId, quantity }, 'Material restocked');

    return this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE inventory_id = ?',
    ).get(inv.inventory_id);
  }

  getLowStockAlerts(hubId?: string): any[] {
    if (hubId) {
      return this.db.prepare(
        `SELECT i.*, m.material_name
         FROM efos_hub_inventory i
         JOIN efos_sublimation_materials m ON i.material_id = m.material_id
         WHERE i.hub_id = ?
         AND (i.quantity_on_hand - i.quantity_reserved) <= i.reorder_threshold
         ORDER BY (i.quantity_on_hand - i.quantity_reserved) ASC`,
      ).all(hubId);
    }
    return this.db.prepare(
      `SELECT i.*, m.material_name
       FROM efos_hub_inventory i
       JOIN efos_sublimation_materials m ON i.material_id = m.material_id
       WHERE (i.quantity_on_hand - i.quantity_reserved) <= i.reorder_threshold
       ORDER BY (i.quantity_on_hand - i.quantity_reserved) ASC`,
    ).all();
  }

  updateStockStatus(inventoryId: string): void {
    const inv = this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE inventory_id = ?',
    ).get(inventoryId) as any;

    if (!inv) return;

    const available = inv.quantity_on_hand - inv.quantity_reserved;
    let newStatus: string;

    if (available <= 0) {
      newStatus = 'out_of_stock';
    } else if (available <= inv.reorder_threshold) {
      newStatus = 'low_stock';
    } else {
      newStatus = 'in_stock';
    }

    if (newStatus !== inv.status) {
      const now = new Date().toISOString();
      this.db.prepare(`
        UPDATE efos_hub_inventory SET status = ?, updated_at = ? WHERE inventory_id = ?
      `).run(newStatus, now, inventoryId);
    }
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/inventoryManager.ts
git commit -m "feat(efos): add InventoryManager — stock tracking, reservations, alerts"
```

---

### Task 4: Job Assignment Optimizer

**Files:**
- Create: `src/services/jobAssignmentOptimizer.ts`

- [ ] **Step 1: Write the service**

```typescript
import { randomUUID } from 'crypto';

export interface NodeScore {
  nodeId: string;
  hubId: string;
  nodeName: string;
  score: number;
  breakdown: {
    healthScore: number;
    queueCapacity: number;
    profileMatch: number;
    distanceScore: number;
  };
}

export class JobAssignmentOptimizer {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Score all eligible nodes and return a ranked list (highest first).
   */
  findOptimalNode(
    materialId: string,
    deliveryLat?: number,
    deliveryLon?: number,
  ): NodeScore[] {
    const allNodes = this.db.prepare(
      'SELECT * FROM efos_production_nodes ORDER BY node_name',
    ).all() as any[];

    const scores: NodeScore[] = [];

    for (const node of allNodes) {
      if (!this.isNodeEligible(node, materialId)) continue;

      const scored = this.scoreNode(node, materialId, deliveryLat, deliveryLon);
      scores.push(scored);
    }

    // Sort descending by score
    scores.sort((a, b) => b.score - a.score);

    return scores;
  }

  /**
   * Compute weighted score for a single node.
   *
   * score = healthScore * 0.4 + queueCapacity * 0.2 + profileMatch * 0.3 + distanceScore * 0.1
   */
  scoreNode(
    node: any,
    materialId: string,
    deliveryLat?: number,
    deliveryLon?: number,
  ): NodeScore {
    // Health score (40%): from PM-CTC cached value, default 50 if unknown
    const healthScore = node.last_health_score ?? 50;

    // Queue capacity (20%): (1 - current/capacity) * 100
    const capacity = node.capacity_jobs_per_day || 50;
    const queueCapacity = Math.max(0, (1 - (node.current_queue_size || 0) / capacity) * 100);

    // Profile match (30%): 100 if calibrated profile exists, 50 if uncalibrated, 0 if unsupported
    const profileMatch = this.getProfileMatchScore(node.device_profile_id, materialId);

    // Distance score (10%): Haversine-based, defaults to 100 for same-hub/no coordinates
    const distanceScore = this.getDistanceScore(node.hub_id, deliveryLat, deliveryLon);

    const score = Math.round(
      healthScore * 0.4 +
      queueCapacity * 0.2 +
      profileMatch * 0.3 +
      distanceScore * 0.1,
    );

    return {
      nodeId: node.node_id,
      hubId: node.hub_id,
      nodeName: node.node_name,
      score,
      breakdown: { healthScore, queueCapacity, profileMatch, distanceScore },
    };
  }

  /**
   * A node is eligible if:
   * - status = 'online'
   * - certification_status IN ('certified', 'calibration_warning')
   * - Material is available in the node's hub inventory
   */
  isNodeEligible(node: any, materialId: string): boolean {
    if (node.status !== 'online') return false;
    if (!['certified', 'calibration_warning'].includes(node.certification_status)) return false;

    // Check material availability in hub
    const inv = this.db.prepare(
      'SELECT * FROM efos_hub_inventory WHERE hub_id = ? AND material_id = ?',
    ).get(node.hub_id, materialId) as any;

    if (!inv) return false;
    return (inv.quantity_on_hand - inv.quantity_reserved) > 0;
  }

  /**
   * Create an assignment: reserve material, increment queue, record assignment.
   */
  assignJob(sublimationJobId: string, nodeId: string): any {
    const node = this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId) as any;

    if (!node) throw new Error(`Node not found: ${nodeId}`);

    const now = new Date().toISOString();
    const id = randomUUID();

    // Get the job to find its material
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    // Score for the assignment record
    const materialId = job?.material_id || 'unknown';
    const scored = this.scoreNode(node, materialId);

    // Create assignment
    this.db.prepare(`
      INSERT INTO efos_job_assignments (
        assignment_id, sublimation_job_id, node_id, hub_id,
        score, status, assigned_at, created_at
      ) VALUES (?, ?, ?, ?, ?, 'assigned', ?, ?)
    `).run(id, sublimationJobId, nodeId, node.hub_id, scored.score, now, now);

    // Increment queue
    this.db.prepare(`
      UPDATE efos_production_nodes
      SET current_queue_size = current_queue_size + 1, updated_at = ?
      WHERE node_id = ?
    `).run(now, nodeId);

    this.logger.info?.({ assignment_id: id, job_id: sublimationJobId, node_id: nodeId }, 'Job assigned');

    return this.db.prepare(
      'SELECT * FROM efos_job_assignments WHERE assignment_id = ?',
    ).get(id);
  }

  /**
   * Release an assignment: decrement queue, cancel assignment.
   */
  releaseAssignment(sublimationJobId: string, nodeId: string): void {
    const now = new Date().toISOString();

    // Cancel the assignment
    this.db.prepare(`
      UPDATE efos_job_assignments
      SET status = 'cancelled', completed_at = ?
      WHERE sublimation_job_id = ? AND node_id = ? AND status IN ('assigned','in_progress')
    `).run(now, sublimationJobId, nodeId);

    // Decrement queue (floor at 0)
    const node = this.db.prepare(
      'SELECT * FROM efos_production_nodes WHERE node_id = ?',
    ).get(nodeId) as any;

    if (node) {
      const newSize = Math.max(0, (node.current_queue_size || 0) - 1);
      this.db.prepare(`
        UPDATE efos_production_nodes
        SET current_queue_size = ?, updated_at = ?
        WHERE node_id = ?
      `).run(newSize, now, nodeId);
    }

    this.logger.info?.({ job_id: sublimationJobId, node_id: nodeId }, 'Assignment released');
  }

  /**
   * Check if a calibrated press profile exists for this device+material combo.
   * Returns 100 (calibrated), 50 (uncalibrated/fallback), or 0 (unsupported).
   */
  private getProfileMatchScore(deviceProfileId: string, materialId: string): number {
    // Check if a press profile exists for this material
    const profile = this.db.prepare(
      `SELECT * FROM efos_sublimation_press_profiles
       WHERE material_id = ? AND status = 'active'`,
    ).get(materialId) as any;

    if (!profile) return 0;

    // Check if STCC thermal compensation data exists for this device+material
    const stccProfile = this.db.prepare(
      `SELECT * FROM efos_stcc_thermal_profiles
       WHERE device_profile_id = ? AND material_id = ? AND status = 'active'`,
    ).get(deviceProfileId, materialId) as any;

    return stccProfile ? 100 : 50;
  }

  /**
   * Calculate distance score using Haversine formula.
   * Returns max(0, 100 - distance_miles * 0.1). Defaults to 100 for no coordinates.
   */
  private getDistanceScore(
    hubId: string,
    deliveryLat?: number,
    deliveryLon?: number,
  ): number {
    if (deliveryLat == null || deliveryLon == null) return 100;

    const hub = this.db.prepare(
      'SELECT latitude, longitude FROM efos_production_hubs WHERE hub_id = ?',
    ).get(hubId) as any;

    if (!hub || hub.latitude == null || hub.longitude == null) return 100;

    const miles = this.haversineDistanceMiles(
      hub.latitude, hub.longitude,
      deliveryLat, deliveryLon,
    );

    return Math.max(0, Math.round(100 - miles * 0.1));
  }

  /**
   * Haversine distance in miles between two lat/lon points.
   */
  private haversineDistanceMiles(
    lat1: number, lon1: number,
    lat2: number, lon2: number,
  ): number {
    const R = 3958.8; // Earth radius in miles
    const dLat = this.toRad(lat2 - lat1);
    const dLon = this.toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) * Math.cos(this.toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private toRad(deg: number): number {
    return deg * (Math.PI / 180);
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/jobAssignmentOptimizer.ts
git commit -m "feat(efos): add JobAssignmentOptimizer — weighted scoring + Haversine distance"
```

---

### Task 5: GSO-IO Engine (Orchestrator)

**Files:**
- Create: `src/services/gsoioEngine.ts`

- [ ] **Step 1: Write the orchestrator**

```typescript
import type { NodeRegistry } from './nodeRegistry.js';
import type { InventoryManager } from './inventoryManager.js';
import type { JobAssignmentOptimizer } from './jobAssignmentOptimizer.js';

export interface GSOIOEngineOptions {
  nodeRegistry: NodeRegistry;
  inventoryManager: InventoryManager;
  optimizer: JobAssignmentOptimizer;
  pmCtcEngine?: any;
}

export class GSOIOEngine {
  private db: any;
  private logger: any;
  private registry: NodeRegistry;
  private inventory: InventoryManager;
  private optimizer: JobAssignmentOptimizer;
  private pmCtcEngine: any;

  constructor(db: any, logger: any, options: GSOIOEngineOptions) {
    this.db = db;
    this.logger = logger || console;
    this.registry = options.nodeRegistry;
    this.inventory = options.inventoryManager;
    this.optimizer = options.optimizer;
    this.pmCtcEngine = options.pmCtcEngine || null;
  }

  /**
   * Submit a job: find optimal node, check inventory, assign, reserve material.
   * Returns the assignment record or null if no eligible node found.
   */
  submitJob(
    sublimationJobId: string,
    materialId: string,
    deliveryLat?: number,
    deliveryLon?: number,
  ): any {
    // 1. Find optimal node
    const ranked = this.optimizer.findOptimalNode(materialId, deliveryLat, deliveryLon);

    if (ranked.length === 0) {
      this.logger.warn?.({ job_id: sublimationJobId, material_id: materialId }, 'No eligible nodes for job');
      return null;
    }

    const best = ranked[0];

    // 2. Reserve material
    this.inventory.reserveMaterial(best.hubId, materialId, 1);

    // 3. Assign job
    const assignment = this.optimizer.assignJob(sublimationJobId, best.nodeId);

    this.logger.info?.({
      job_id: sublimationJobId,
      node_id: best.nodeId,
      hub_id: best.hubId,
      score: best.score,
    }, 'Job submitted and assigned');

    return assignment;
  }

  /**
   * Complete a job: consume material, release queue slot, update assignment.
   */
  completeJob(sublimationJobId: string): any {
    const assignment = this.db.prepare(
      `SELECT * FROM efos_job_assignments
       WHERE sublimation_job_id = ? AND status IN ('assigned','in_progress')`,
    ).get(sublimationJobId) as any;

    if (!assignment) {
      this.logger.warn?.({ job_id: sublimationJobId }, 'No active assignment found for job');
      return null;
    }

    // Get the job to find material
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    // Consume material (decrements both on_hand and reserved)
    if (job?.material_id) {
      this.inventory.consumeMaterial(assignment.hub_id, job.material_id, 1);
    }

    // Update assignment status
    const now = new Date().toISOString();
    this.db.prepare(`
      UPDATE efos_job_assignments
      SET status = 'completed', completed_at = ?
      WHERE assignment_id = ?
    `).run(now, assignment.assignment_id);

    // Decrement queue
    const node = this.registry.getNode(assignment.node_id);
    if (node) {
      const newSize = Math.max(0, (node.current_queue_size || 0) - 1);
      this.db.prepare(`
        UPDATE efos_production_nodes
        SET current_queue_size = ?, updated_at = ?
        WHERE node_id = ?
      `).run(newSize, now, assignment.node_id);
    }

    // Sync PM-CTC metrics if available
    if (this.pmCtcEngine && job?.device_profile_id) {
      try {
        this.syncNodeMetrics(assignment.node_id);
      } catch { /* best effort */ }
    }

    this.logger.info?.({ job_id: sublimationJobId, assignment_id: assignment.assignment_id }, 'Job completed');

    return this.db.prepare(
      'SELECT * FROM efos_job_assignments WHERE assignment_id = ?',
    ).get(assignment.assignment_id);
  }

  /**
   * Cancel a job: release material reservation, decrement queue, cancel assignment.
   */
  cancelJob(sublimationJobId: string): any {
    const assignment = this.db.prepare(
      `SELECT * FROM efos_job_assignments
       WHERE sublimation_job_id = ? AND status IN ('assigned','in_progress')`,
    ).get(sublimationJobId) as any;

    if (!assignment) {
      this.logger.warn?.({ job_id: sublimationJobId }, 'No active assignment found to cancel');
      return null;
    }

    // Get the job to find material
    const job = this.db.prepare(
      'SELECT * FROM efos_sublimation_jobs WHERE sublimation_job_id = ?',
    ).get(sublimationJobId) as any;

    // Release material reservation
    if (job?.material_id) {
      this.inventory.releaseMaterial(assignment.hub_id, job.material_id, 1);
    }

    // Release the assignment (decrements queue, cancels)
    this.optimizer.releaseAssignment(sublimationJobId, assignment.node_id);

    this.logger.info?.({ job_id: sublimationJobId, assignment_id: assignment.assignment_id }, 'Job cancelled');

    return this.db.prepare(
      'SELECT * FROM efos_job_assignments WHERE assignment_id = ?',
    ).get(assignment.assignment_id);
  }

  /**
   * Get global status: all hubs with node counts, inventory alerts, queue depths.
   */
  getGlobalStatus(): any {
    const hubs = this.registry.getAllHubs();
    const hubStatuses = hubs.map((hub: any) => {
      const nodes = this.registry.getHubNodes(hub.hub_id);
      const inventory = this.inventory.getHubInventory(hub.hub_id);
      const lowStockAlerts = this.inventory.getLowStockAlerts(hub.hub_id);

      const totalQueue = nodes.reduce((sum: number, n: any) => sum + (n.current_queue_size || 0), 0);
      const totalCapacity = nodes.reduce((sum: number, n: any) => sum + (n.capacity_jobs_per_day || 0), 0);
      const onlineNodes = nodes.filter((n: any) => n.status === 'online').length;

      return {
        hubId: hub.hub_id,
        hubName: hub.hub_name,
        region: hub.region,
        status: hub.status,
        nodeCount: nodes.length,
        onlineNodes,
        totalCapacity,
        totalQueue,
        inventoryCount: inventory.length,
        lowStockAlerts: lowStockAlerts.length,
      };
    });

    return {
      totalHubs: hubs.length,
      hubs: hubStatuses,
    };
  }

  /**
   * Get detailed hub status: nodes, inventory, pending jobs.
   */
  getHubStatus(hubId: string): any {
    const hub = this.registry.getHub(hubId);
    if (!hub) return null;

    const nodes = this.registry.getHubNodes(hubId);
    const inventory = this.inventory.getHubInventory(hubId);
    const lowStockAlerts = this.inventory.getLowStockAlerts(hubId);

    const pendingAssignments = this.db.prepare(
      `SELECT ja.*, n.node_name
       FROM efos_job_assignments ja
       JOIN efos_production_nodes n ON ja.node_id = n.node_id
       WHERE ja.hub_id = ? AND ja.status IN ('assigned','in_progress')
       ORDER BY ja.assigned_at`,
    ).all(hubId);

    return {
      hub,
      nodes,
      inventory,
      lowStockAlerts,
      pendingAssignments,
    };
  }

  /**
   * Sync PM-CTC health metrics into the node's cached fields.
   */
  syncNodeMetrics(nodeId: string): void {
    if (!this.pmCtcEngine) return;

    const node = this.registry.getNode(nodeId);
    if (!node) return;

    try {
      const report = this.pmCtcEngine.runNodeHealthCheck(node.device_profile_id);
      this.registry.updateNodeMetrics(
        nodeId,
        report.healthScore,
        report.avgDeltaE,
        node.current_queue_size || 0,
      );
    } catch (err: any) {
      this.logger.error?.({ node_id: nodeId, error: err.message }, 'Failed to sync node metrics');
    }
  }
}
```

- [ ] **Step 2: Build and commit**

```bash
npm run build:app
git add src/services/gsoioEngine.ts
git commit -m "feat(efos): add GSOIOEngine — global production orchestrator"
```

---

## Chunk 2: Tests

### Task 6: Node Registry Tests

**Files:**
- Create: `tests/services/nodeRegistry.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Node Registry — Tests
 *
 *  1.  seed data: 1 hub exists
 *  2.  seed data: 2 nodes exist in local hub
 *  3.  register node creates record
 *  4.  get hub nodes returns correct nodes
 *  5.  update node status works
 *  6.  update node metrics caches health score
 *  7.  update certification status
 *
 * 7 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { NodeRegistry } from '../../dist-app/src/services/nodeRegistry.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let registry: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  registry = new NodeRegistry(db, silent);
});

after(() => { db?.close(); });

describe('NodeRegistry', () => {
  it('1. seed data: 1 hub exists', () => {
    const hub = registry.getHub('local_hub_001');
    assert.ok(hub);
    assert.equal(hub.hub_name, 'Local Studio');
    assert.equal(hub.region, 'local');
    assert.equal(hub.status, 'active');
  });

  it('2. seed data: 2 nodes exist in local hub', () => {
    const nodes = registry.getHubNodes('local_hub_001');
    assert.equal(nodes.length, 2);
    const ids = nodes.map((n: any) => n.node_id).sort();
    assert.ok(ids.includes('local_node_f570'));
    assert.ok(ids.includes('local_node_f9470'));
  });

  it('3. register node creates record', () => {
    const node = registry.registerNode('local_hub_001', 'sub_dev_f570', 'Test Node', 30);
    assert.ok(node.node_id);
    assert.equal(node.hub_id, 'local_hub_001');
    assert.equal(node.node_name, 'Test Node');
    assert.equal(node.capacity_jobs_per_day, 30);
    assert.equal(node.status, 'online');
    assert.equal(node.certification_status, 'certified');
  });

  it('4. get hub nodes returns correct nodes', () => {
    const all = registry.getHubNodes('local_hub_001');
    assert.ok(all.length >= 2);

    const onlineOnly = registry.getHubNodes('local_hub_001', true);
    assert.ok(onlineOnly.length >= 2);
    assert.ok(onlineOnly.every((n: any) => n.status === 'online'));
  });

  it('5. update node status works', () => {
    const updated = registry.updateNodeStatus('local_node_f570', 'maintenance');
    assert.equal(updated.status, 'maintenance');

    // Restore
    registry.updateNodeStatus('local_node_f570', 'online');
  });

  it('6. update node metrics caches health score', () => {
    const updated = registry.updateNodeMetrics('local_node_f9470', 85.5, 1.2, 5);
    assert.equal(updated.last_health_score, 85.5);
    assert.equal(updated.last_delta_e_avg, 1.2);
    assert.equal(updated.current_queue_size, 5);
  });

  it('7. update certification status', () => {
    const updated = registry.updateCertificationStatus('local_node_f9470', 'calibration_warning');
    assert.equal(updated.certification_status, 'calibration_warning');

    // Restore
    registry.updateCertificationStatus('local_node_f9470', 'certified');
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/nodeRegistry.test.ts
```
Expected: 7 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/nodeRegistry.test.ts
git commit -m "test(efos): add node registry tests — 7 tests"
```

---

### Task 7: Inventory Manager Tests

**Files:**
- Create: `tests/services/inventoryManager.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Inventory Manager — Tests
 *
 *  1.  get hub inventory returns all materials
 *  2.  check availability: true when in stock
 *  3.  check availability: false when insufficient
 *  4.  reserve material increments reserved
 *  5.  consume material decrements on_hand + reserved
 *  6.  release material decrements reserved
 *  7.  restock material increments on_hand
 *  8.  low stock alerts when below threshold
 *
 * 8 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { InventoryManager } from '../../dist-app/src/services/inventoryManager.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let inventory: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  inventory = new InventoryManager(db, silent);
});

after(() => { db?.close(); });

describe('InventoryManager', () => {
  it('1. get hub inventory returns all materials', () => {
    const items = inventory.getHubInventory('local_hub_001');
    assert.equal(items.length, 4);
    assert.ok(items.every((i: any) => i.hub_id === 'local_hub_001'));
    assert.ok(items.every((i: any) => i.material_name)); // joined field
  });

  it('2. check availability: true when in stock', () => {
    const available = inventory.checkMaterialAvailability('local_hub_001', 'sub_mat_gloss_white', 1);
    assert.equal(available, true);
  });

  it('3. check availability: false when insufficient', () => {
    // 100 on hand, 10 reserved = 90 available; request 100 => false
    const available = inventory.checkMaterialAvailability('local_hub_001', 'sub_mat_gloss_white', 100);
    assert.equal(available, false);
  });

  it('4. reserve material increments reserved', () => {
    const before = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_matte'",
    ).get() as any;

    inventory.reserveMaterial('local_hub_001', 'sub_mat_matte_white', 5);

    const after = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_matte'",
    ).get() as any;

    assert.equal(after.quantity_reserved, before.quantity_reserved + 5);
  });

  it('5. consume material decrements on_hand + reserved', () => {
    const before = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_clear'",
    ).get() as any;

    inventory.consumeMaterial('local_hub_001', 'sub_mat_clear_alum', 3);

    const after = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_clear'",
    ).get() as any;

    assert.equal(after.quantity_on_hand, before.quantity_on_hand - 3);
    assert.equal(after.quantity_reserved, Math.max(0, before.quantity_reserved - 3));
  });

  it('6. release material decrements reserved', () => {
    // First reserve some
    inventory.reserveMaterial('local_hub_001', 'sub_mat_brushed_alum', 5);

    const before = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_brushed'",
    ).get() as any;

    inventory.releaseMaterial('local_hub_001', 'sub_mat_brushed_alum', 3);

    const after = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_brushed'",
    ).get() as any;

    assert.equal(after.quantity_reserved, before.quantity_reserved - 3);
  });

  it('7. restock material increments on_hand', () => {
    const before = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_gloss'",
    ).get() as any;

    inventory.restockMaterial('local_hub_001', 'sub_mat_gloss_white', 25);

    const after = db.prepare(
      "SELECT * FROM efos_hub_inventory WHERE inventory_id = 'inv_local_gloss'",
    ).get() as any;

    assert.equal(after.quantity_on_hand, before.quantity_on_hand + 25);
    assert.ok(after.last_restocked_at);
  });

  it('8. low stock alerts when below threshold', () => {
    // Drain stock so available < reorder_threshold (10)
    // Use a fresh material — brushed aluminum
    // Set on_hand to 12, reserved to 5 => available = 7, threshold = 10 => alert
    db.prepare(`
      UPDATE efos_hub_inventory
      SET quantity_on_hand = 12, quantity_reserved = 5
      WHERE inventory_id = 'inv_local_brushed'
    `).run();
    inventory.updateStockStatus('inv_local_brushed');

    const alerts = inventory.getLowStockAlerts('local_hub_001');
    assert.ok(alerts.length >= 1, `Expected at least 1 low stock alert, got ${alerts.length}`);
    const brushedAlert = alerts.find((a: any) => a.material_id === 'sub_mat_brushed_alum');
    assert.ok(brushedAlert, 'Brushed aluminum should be in low stock alerts');
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/inventoryManager.test.ts
```
Expected: 8 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/inventoryManager.test.ts
git commit -m "test(efos): add inventory manager tests — 8 tests"
```

---

### Task 8: Job Assignment Optimizer Tests

**Files:**
- Create: `tests/services/jobAssignmentOptimizer.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * Job Assignment Optimizer — Tests
 *
 *  1.  score node with high health → high score
 *  2.  score node with low health → lower score
 *  3.  find optimal node returns ranked list
 *  4.  ineligible nodes excluded (offline)
 *  5.  assign job creates assignment + increments queue
 *  6.  release assignment cancels + decrements queue
 *
 * 6 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { JobAssignmentOptimizer } from '../../dist-app/src/services/jobAssignmentOptimizer.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let optimizer: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  optimizer = new JobAssignmentOptimizer(db, silent);

  // Seed node metrics for scoring tests
  db.prepare(`
    UPDATE efos_production_nodes
    SET last_health_score = 90, current_queue_size = 2
    WHERE node_id = 'local_node_f9470'
  `).run();
  db.prepare(`
    UPDATE efos_production_nodes
    SET last_health_score = 60, current_queue_size = 15
    WHERE node_id = 'local_node_f570'
  `).run();

  // Ensure inventory is available
  db.prepare(`
    UPDATE efos_hub_inventory
    SET quantity_on_hand = 100, quantity_reserved = 10
    WHERE hub_id = 'local_hub_001'
  `).run();

  // Seed a sublimation job for assignment tests
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO efos_sublimation_jobs (
      sublimation_job_id, device_profile_id, material_id, press_profile_id,
      production_state, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'queued', ?, ?)
  `).run('test_gso_job_001', 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', now, now);
});

after(() => { db?.close(); });

describe('JobAssignmentOptimizer', () => {
  it('1. score node with high health → high score', () => {
    const node = db.prepare("SELECT * FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get();
    const scored = optimizer.scoreNode(node, 'sub_mat_gloss_white');
    // health=90*0.4=36, queue=(1-2/50)*100=96*0.2=19.2, profile≥50*0.3=15, dist=100*0.1=10
    assert.ok(scored.score >= 60, `Expected ≥60, got ${scored.score}`);
    assert.equal(scored.nodeId, 'local_node_f9470');
    assert.ok(scored.breakdown.healthScore === 90);
  });

  it('2. score node with low health → lower score', () => {
    const goodNode = db.prepare("SELECT * FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get();
    const badNode = db.prepare("SELECT * FROM efos_production_nodes WHERE node_id = 'local_node_f570'").get();

    const goodScore = optimizer.scoreNode(goodNode, 'sub_mat_gloss_white');
    const badScore = optimizer.scoreNode(badNode, 'sub_mat_gloss_white');

    assert.ok(badScore.score < goodScore.score,
      `Bad score ${badScore.score} should be < good score ${goodScore.score}`);
  });

  it('3. find optimal node returns ranked list', () => {
    const ranked = optimizer.findOptimalNode('sub_mat_gloss_white');
    assert.ok(ranked.length >= 2, `Expected ≥2 nodes, got ${ranked.length}`);
    // First should be highest score
    assert.ok(ranked[0].score >= ranked[1].score,
      `Scores should be descending: ${ranked[0].score} >= ${ranked[1].score}`);
  });

  it('4. ineligible nodes excluded (offline)', () => {
    // Take a node offline
    db.prepare("UPDATE efos_production_nodes SET status = 'offline' WHERE node_id = 'local_node_f570'").run();

    const ranked = optimizer.findOptimalNode('sub_mat_gloss_white');
    const offlineNode = ranked.find((r: any) => r.nodeId === 'local_node_f570');
    assert.equal(offlineNode, undefined, 'Offline node should be excluded');

    // Restore
    db.prepare("UPDATE efos_production_nodes SET status = 'online' WHERE node_id = 'local_node_f570'").run();
  });

  it('5. assign job creates assignment + increments queue', () => {
    const before = db.prepare("SELECT current_queue_size FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get() as any;

    const assignment = optimizer.assignJob('test_gso_job_001', 'local_node_f9470');
    assert.ok(assignment.assignment_id);
    assert.equal(assignment.sublimation_job_id, 'test_gso_job_001');
    assert.equal(assignment.node_id, 'local_node_f9470');
    assert.equal(assignment.status, 'assigned');
    assert.ok(assignment.score > 0);

    const after = db.prepare("SELECT current_queue_size FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get() as any;
    assert.equal(after.current_queue_size, before.current_queue_size + 1);
  });

  it('6. release assignment cancels + decrements queue', () => {
    const before = db.prepare("SELECT current_queue_size FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get() as any;

    optimizer.releaseAssignment('test_gso_job_001', 'local_node_f9470');

    const assignment = db.prepare(
      "SELECT * FROM efos_job_assignments WHERE sublimation_job_id = 'test_gso_job_001' ORDER BY created_at DESC LIMIT 1",
    ).get() as any;
    assert.equal(assignment.status, 'cancelled');

    const after = db.prepare("SELECT current_queue_size FROM efos_production_nodes WHERE node_id = 'local_node_f9470'").get() as any;
    assert.equal(after.current_queue_size, before.current_queue_size - 1);
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/jobAssignmentOptimizer.test.ts
```
Expected: 6 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/jobAssignmentOptimizer.test.ts
git commit -m "test(efos): add job assignment optimizer tests — 6 tests"
```

---

### Task 9: GSO-IO Engine Tests

**Files:**
- Create: `tests/services/gsoioEngine.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
/**
 * GSO-IO Engine — Tests
 *
 *  1.  submit job: finds node, assigns, reserves material
 *  2.  complete job: consumes material, updates assignment
 *  3.  cancel job: releases material, cancels assignment
 *  4.  global status returns hub overview
 *  5.  hub status returns node + inventory details
 *
 * 5 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { GSOIOEngine } from '../../dist-app/src/services/gsoioEngine.js';
import { NodeRegistry } from '../../dist-app/src/services/nodeRegistry.js';
import { InventoryManager } from '../../dist-app/src/services/inventoryManager.js';
import { JobAssignmentOptimizer } from '../../dist-app/src/services/jobAssignmentOptimizer.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let engine: any;
let inventory: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  const registry = new NodeRegistry(db, silent);
  inventory = new InventoryManager(db, silent);
  const optimizer = new JobAssignmentOptimizer(db, silent);

  engine = new GSOIOEngine(db, silent, {
    nodeRegistry: registry,
    inventoryManager: inventory,
    optimizer,
  });

  // Seed node metrics
  db.prepare(`
    UPDATE efos_production_nodes
    SET last_health_score = 85, current_queue_size = 0
    WHERE node_id = 'local_node_f9470'
  `).run();
  db.prepare(`
    UPDATE efos_production_nodes
    SET last_health_score = 75, current_queue_size = 0
    WHERE node_id = 'local_node_f570'
  `).run();

  // Ensure inventory
  db.prepare(`
    UPDATE efos_hub_inventory
    SET quantity_on_hand = 100, quantity_reserved = 0
    WHERE hub_id = 'local_hub_001'
  `).run();

  // Seed sublimation jobs for testing
  const now = new Date().toISOString();
  db.prepare(`
    INSERT OR IGNORE INTO efos_sublimation_jobs (
      sublimation_job_id, device_profile_id, material_id, press_profile_id,
      production_state, created_at, updated_at
    ) VALUES
      (?, ?, ?, ?, 'queued', ?, ?),
      (?, ?, ?, ?, 'queued', ?, ?),
      (?, ?, ?, ?, 'queued', ?, ?)
  `).run(
    'gso_test_submit', 'sub_dev_f9470', 'sub_mat_gloss_white', 'sub_press_gloss', now, now,
    'gso_test_complete', 'sub_dev_f9470', 'sub_mat_matte_white', 'sub_press_matte', now, now,
    'gso_test_cancel', 'sub_dev_f9470', 'sub_mat_clear_alum', 'sub_press_clear', now, now,
  );
});

after(() => { db?.close(); });

describe('GSOIOEngine', () => {
  it('1. submit job: finds node, assigns, reserves material', () => {
    const invBefore = db.prepare(
      "SELECT quantity_reserved FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_gloss_white'",
    ).get() as any;

    const assignment = engine.submitJob('gso_test_submit', 'sub_mat_gloss_white');
    assert.ok(assignment, 'Should return assignment');
    assert.equal(assignment.sublimation_job_id, 'gso_test_submit');
    assert.equal(assignment.status, 'assigned');
    assert.ok(assignment.score > 0);

    const invAfter = db.prepare(
      "SELECT quantity_reserved FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_gloss_white'",
    ).get() as any;
    assert.equal(invAfter.quantity_reserved, invBefore.quantity_reserved + 1);
  });

  it('2. complete job: consumes material, updates assignment', () => {
    // First submit a job
    engine.submitJob('gso_test_complete', 'sub_mat_matte_white');

    const invBefore = db.prepare(
      "SELECT quantity_on_hand FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_matte_white'",
    ).get() as any;

    const completed = engine.completeJob('gso_test_complete');
    assert.ok(completed);
    assert.equal(completed.status, 'completed');
    assert.ok(completed.completed_at);

    const invAfter = db.prepare(
      "SELECT quantity_on_hand FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_matte_white'",
    ).get() as any;
    assert.equal(invAfter.quantity_on_hand, invBefore.quantity_on_hand - 1);
  });

  it('3. cancel job: releases material, cancels assignment', () => {
    // First submit a job
    engine.submitJob('gso_test_cancel', 'sub_mat_clear_alum');

    const invBefore = db.prepare(
      "SELECT quantity_reserved FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_clear_alum'",
    ).get() as any;

    const cancelled = engine.cancelJob('gso_test_cancel');
    assert.ok(cancelled);
    assert.equal(cancelled.status, 'cancelled');

    const invAfter = db.prepare(
      "SELECT quantity_reserved FROM efos_hub_inventory WHERE hub_id = 'local_hub_001' AND material_id = 'sub_mat_clear_alum'",
    ).get() as any;
    assert.equal(invAfter.quantity_reserved, invBefore.quantity_reserved - 1);
  });

  it('4. global status returns hub overview', () => {
    const status = engine.getGlobalStatus();
    assert.ok(status.totalHubs >= 1);
    assert.ok(Array.isArray(status.hubs));

    const localHub = status.hubs.find((h: any) => h.hubId === 'local_hub_001');
    assert.ok(localHub, 'Local hub should be in global status');
    assert.equal(localHub.hubName, 'Local Studio');
    assert.ok(localHub.nodeCount >= 2);
    assert.ok(localHub.totalCapacity > 0);
    assert.ok(typeof localHub.onlineNodes === 'number');
    assert.ok(typeof localHub.inventoryCount === 'number');
  });

  it('5. hub status returns node + inventory details', () => {
    const status = engine.getHubStatus('local_hub_001');
    assert.ok(status);
    assert.equal(status.hub.hub_id, 'local_hub_001');
    assert.ok(Array.isArray(status.nodes));
    assert.ok(status.nodes.length >= 2);
    assert.ok(Array.isArray(status.inventory));
    assert.equal(status.inventory.length, 4);
    assert.ok(Array.isArray(status.lowStockAlerts));
    assert.ok(Array.isArray(status.pendingAssignments));
  });
});
```

- [ ] **Step 2: Build and run**

```bash
npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/services/gsoioEngine.test.ts
```
Expected: 5 tests passing

- [ ] **Step 3: Commit**

```bash
git add tests/services/gsoioEngine.test.ts
git commit -m "test(efos): add GSO-IO engine tests — 5 tests"
```

---

### Task 10: Final Verification

- [ ] **Step 1: Full build**

Run: `npm run build:app`

- [ ] **Step 2: All Phase 5 tests**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/services/nodeRegistry.test.ts tests/services/inventoryManager.test.ts tests/services/jobAssignmentOptimizer.test.ts tests/services/gsoioEngine.test.ts`
Expected: 26 tests (7+8+6+5), 0 failures

- [ ] **Step 3: Phase 1-4 regression**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/services/sublimationPipeline.test.ts tests/services/sublimationDriverAdapter.test.ts tests/cms/kernel/colorScience.test.ts tests/services/stccEngine.test.ts tests/services/spectralInkDensity.test.ts tests/services/sublimationPipelineIntegration.test.ts tests/services/manufacturingEventLogger.test.ts tests/services/qualityVerification.test.ts tests/services/fsmaEngine.test.ts tests/services/nodeHealthMonitor.test.ts tests/services/maintenanceScheduler.test.ts tests/services/continuousThermalCalibration.test.ts tests/services/pmCtcEngine.test.ts`
Expected: 126 tests, 0 failures

- [ ] **Step 4: Combined total**

Phase 1-4 (126) + Phase 5 (26) = **152 tests, 0 failures**

- [ ] **Step 5: Verify migrations**

Run: `ls db/migrations/ | sort -t_ -k1 -n | tail -5`
Expected: `400_efos_sublimation.sql`, `401_efos_stcc.sql`, `402_efos_fsma.sql`, `403_efos_pm_ctc.sql`, `404_efos_gso_io.sql`
