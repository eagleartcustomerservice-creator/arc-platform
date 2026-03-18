# EFOS Phase 5 — GSO-IO (Global Scale Orchestration & Inventory Optimization) Design

**Date:** 2026-03-14
**Scope:** Backend only (frontend deferred)
**Depends on:** Phases 1-4 (device layer, STCC, FSMA, PM-CTC)

## Objective

Build a global production orchestration layer with node/hub registry, material inventory tracking, job assignment optimization (weighted scoring), and production lifecycle management — enabling planet-scale distributed manufacturing while operating immediately on a single-node "hub of one."

## Context

Phases 1-4 established the full single-node sublimation pipeline: device profiles, thermal compensation, ink density control, manufacturing automation, quality verification, predictive maintenance, and continuous calibration. Phase 5 adds the multi-node coordination layer on top.

### What Already Exists

- `efos_sublimation_device_profiles` — printer configurations (Phase 1)
- `efos_sublimation_materials` — ChromaLuxe substrates (Phase 1)
- `efos_sublimation_jobs` — job lifecycle with production state machine (Phase 1)
- `NodeHealthMonitor.evaluateNodeHealth()` — health score 0-100 (Phase 4)
- `MaintenanceScheduler.isNodeProductionReady()` — production readiness check (Phase 4)
- `PMCTCEngine` — combined health + maintenance + CTC orchestrator (Phase 4)

### Schema Conventions

Same as Phases 1-4.

## Module 1 — Node & Hub Registry

**New service: `src/services/nodeRegistry.ts`**

### Tables

#### `efos_production_hubs`

| Column | Type | Notes |
|--------|------|-------|
| `hub_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `hub_name` | TEXT NOT NULL | e.g. "Miami Hub" |
| `region` | TEXT NOT NULL | e.g. "us-east" |
| `latitude` | REAL | For distance calculations |
| `longitude` | REAL | |
| `status` | TEXT NOT NULL DEFAULT 'active' CHECK IN `('active','inactive','maintenance')` | |
| `description` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_hubs_status(status)`, `idx_efos_hubs_region(region)`

#### `efos_production_nodes`

| Column | Type | Notes |
|--------|------|-------|
| `node_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `hub_id` | TEXT NOT NULL | FK → `efos_production_hubs(hub_id)` |
| `device_profile_id` | TEXT NOT NULL | FK → `efos_sublimation_device_profiles(device_profile_id)` |
| `node_name` | TEXT NOT NULL | |
| `capacity_jobs_per_day` | INTEGER DEFAULT 50 | |
| `current_queue_size` | INTEGER DEFAULT 0 | |
| `certification_status` | TEXT NOT NULL DEFAULT 'certified' CHECK IN `('certified','calibration_warning','out_of_spec','maintenance_required')` | |
| `last_health_score` | REAL | Cached from PM-CTC |
| `last_delta_e_avg` | REAL | |
| `status` | TEXT NOT NULL DEFAULT 'online' CHECK IN `('online','offline','maintenance')` | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Unique constraint: `(hub_id, device_profile_id) WHERE status = 'online'`
Indexes: `idx_efos_nodes_hub(hub_id)`, `idx_efos_nodes_status(status)`

### Methods

| Method | Purpose |
|--------|---------|
| `registerNode(hubId, deviceProfileId, name, capacity?)` | Add production node |
| `getNode(nodeId)` | Lookup |
| `getHubNodes(hubId, onlineOnly?)` | List nodes in hub |
| `getAllNodes(onlineOnly?)` | List all nodes |
| `updateNodeStatus(nodeId, status)` | Online/offline/maintenance |
| `updateNodeMetrics(nodeId, healthScore, deltaEAvg, queueSize)` | Sync from PM-CTC |
| `updateCertificationStatus(nodeId, certStatus)` | GPCE certification update |

### Seed Data

One hub + two nodes:
- Hub: `local_hub_001`, "Local Studio", region "local", lat/lon null
- Node 1: `local_node_f570`, hub=local_hub_001, device=sub_dev_f570, capacity=20
- Node 2: `local_node_f9470`, hub=local_hub_001, device=sub_dev_f9470, capacity=50

## Module 2 — Inventory Manager

**New service: `src/services/inventoryManager.ts`**

### Table: `efos_hub_inventory`

| Column | Type | Notes |
|--------|------|-------|
| `inventory_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `hub_id` | TEXT NOT NULL | FK → `efos_production_hubs(hub_id)` |
| `material_id` | TEXT NOT NULL | FK → `efos_sublimation_materials(material_id)` |
| `quantity_on_hand` | INTEGER NOT NULL DEFAULT 0 | |
| `quantity_reserved` | INTEGER NOT NULL DEFAULT 0 | |
| `reorder_threshold` | INTEGER NOT NULL DEFAULT 10 | |
| `reorder_quantity` | INTEGER NOT NULL DEFAULT 50 | |
| `last_restocked_at` | TEXT | |
| `status` | TEXT NOT NULL DEFAULT 'in_stock' CHECK IN `('in_stock','low_stock','out_of_stock')` | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Unique constraint: `(hub_id, material_id)`
Indexes: `idx_efos_inventory_hub(hub_id)`, `idx_efos_inventory_status(status)`

### Methods

| Method | Purpose |
|--------|---------|
| `getHubInventory(hubId)` | All materials + quantities |
| `checkMaterialAvailability(hubId, materialId, quantity?)` | True if on_hand - reserved ≥ quantity |
| `reserveMaterial(hubId, materialId, quantity)` | Increment reserved |
| `releaseMaterial(hubId, materialId, quantity)` | Decrement reserved |
| `consumeMaterial(hubId, materialId, quantity)` | Decrement on_hand + reserved |
| `restockMaterial(hubId, materialId, quantity)` | Add stock |
| `getLowStockAlerts(hubId?)` | Materials below reorder threshold |
| `updateStockStatus(inventoryId)` | Recalculate in_stock/low_stock/out_of_stock |

### Seed Data

4 inventory records for Local Studio hub (one per ChromaLuxe material, 100 units, 10 reserved).

## Module 3 — Job Assignment Optimizer

**New service: `src/services/jobAssignmentOptimizer.ts`**

### Scoring Formula

```
score = healthScore * 0.4 + queueCapacity * 0.2 + profileMatch * 0.3 + distanceScore * 0.1
```

- **healthScore** (40%): `node.last_health_score` from PM-CTC (0-100)
- **queueCapacity** (20%): `(1 - current_queue_size / capacity_jobs_per_day) * 100`
- **profileMatch** (30%): 100 if calibrated thermal profile exists for material, 50 if uncalibrated, 0 if unsupported
- **distanceScore** (10%): `max(0, 100 - distance_miles * 0.1)`. Defaults to 100 for same-hub/no coordinates.

### Table: `efos_job_assignments`

| Column | Type | Notes |
|--------|------|-------|
| `assignment_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `sublimation_job_id` | TEXT NOT NULL | FK → `efos_sublimation_jobs(sublimation_job_id)` |
| `node_id` | TEXT NOT NULL | FK → `efos_production_nodes(node_id)` |
| `hub_id` | TEXT NOT NULL | FK → `efos_production_hubs(hub_id)` |
| `score` | REAL NOT NULL | Score at time of assignment |
| `status` | TEXT NOT NULL DEFAULT 'assigned' CHECK IN `('assigned','in_progress','completed','cancelled')` | |
| `assigned_at` | TEXT NOT NULL | |
| `completed_at` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_assignments_job(sublimation_job_id)`, `idx_efos_assignments_node(node_id)`

### Methods

| Method | Purpose |
|--------|---------|
| `findOptimalNode(materialId, deliveryLat?, deliveryLon?)` | Score all eligible nodes, return ranked list |
| `scoreNode(node, materialId, deliveryLat?, deliveryLon?)` | Compute weighted score |
| `isNodeEligible(node, materialId)` | Online + certified + material in stock |
| `assignJob(sublimationJobId, nodeId)` | Reserve material, increment queue, create assignment |
| `releaseAssignment(sublimationJobId, nodeId)` | Release material, decrement queue, cancel assignment |

### Eligibility Criteria

A node is eligible if:
- `status = 'online'`
- `certification_status IN ('certified', 'calibration_warning')`
- Material is available in the node's hub inventory

## Module 4 — GSO-IO Orchestrator

**New service: `src/services/gsoioEngine.ts`**

Top-level entry point for global production decisions.

### Methods

| Method | Purpose |
|--------|---------|
| `submitJob(sublimationJobId, materialId, deliveryLat?, deliveryLon?)` | Find optimal node → check inventory → assign → reserve material |
| `completeJob(sublimationJobId)` | Consume material, release queue, update assignment |
| `cancelJob(sublimationJobId)` | Release reservation, decrement queue, cancel assignment |
| `getGlobalStatus()` | All hubs with node counts, inventory alerts, queue depths |
| `getHubStatus(hubId)` | Nodes, inventory, pending jobs for a hub |
| `syncNodeMetrics(nodeId)` | Pull PM-CTC health + ΔE into node cache |

### Constructor DI

```
constructor(db, logger, options: {
  nodeRegistry: NodeRegistry,
  inventoryManager: InventoryManager,
  optimizer: JobAssignmentOptimizer,
  pmCtcEngine?: PMCTCEngine,
})
```

## Data Model Summary

### New Tables (migration `404_efos_gso_io.sql`)

4 tables: `efos_production_hubs`, `efos_production_nodes`, `efos_hub_inventory`, `efos_job_assignments`

### Seed Data

- 1 hub (Local Studio)
- 2 nodes (F570 + F9470)
- 4 inventory records (100 units per ChromaLuxe material)

## Testing Strategy

**`tests/services/nodeRegistry.test.ts`** (~7 tests):
1. Register node creates record
2. Get hub nodes returns correct nodes
3. Update node status works
4. Update node metrics caches health score
5. Update certification status
6. Seed data: 1 hub + 2 nodes exist
7. Unique constraint enforced

**`tests/services/inventoryManager.test.ts`** (~8 tests):
1. Get hub inventory returns all materials
2. Check availability: true when in stock
3. Check availability: false when insufficient
4. Reserve material increments reserved
5. Consume material decrements on_hand + reserved
6. Release material decrements reserved
7. Restock material increments on_hand
8. Low stock alerts when below threshold

**`tests/services/jobAssignmentOptimizer.test.ts`** (~6 tests):
1. Score node with perfect metrics → high score
2. Score node with poor health → low score
3. Find optimal node returns ranked list
4. Ineligible nodes excluded
5. Assign job creates assignment + reserves material
6. Release assignment undoes reservation

**`tests/services/gsoioEngine.test.ts`** (~5 tests):
1. Submit job: finds node, assigns, reserves material
2. Complete job: consumes material, updates assignment
3. Cancel job: releases material, cancels assignment
4. Global status returns hub overview
5. Hub status returns node + inventory details

**Total: ~26 new Phase 5 tests**

## Files Created

| File | Purpose |
|------|---------|
| `db/migrations/404_efos_gso_io.sql` | 4 tables + seed data |
| `src/services/nodeRegistry.ts` | Node/hub registration + metrics |
| `src/services/inventoryManager.ts` | Material inventory tracking |
| `src/services/jobAssignmentOptimizer.ts` | Weighted node scoring + job assignment |
| `src/services/gsoioEngine.ts` | Top-level global orchestrator |
| `tests/services/nodeRegistry.test.ts` | Registry tests (~7) |
| `tests/services/inventoryManager.test.ts` | Inventory tests (~8) |
| `tests/services/jobAssignmentOptimizer.test.ts` | Optimizer tests (~6) |
| `tests/services/gsoioEngine.test.ts` | Orchestrator tests (~5) |

## Files Modified

None. GSO-IO sits above existing services — calls them, doesn't modify them.

## What This Completes

With Phase 5, the entire EFOS sublimation stack from the architecture docs is implemented:
- Phase 1: Device layer (sublimation profiles, materials, pipeline branching)
- Phase 2: STCC thermal compensation + SIDC ink density control
- Phase 3: FSMA manufacturing automation (hardware abstraction, quality verification)
- Phase 4: PM-CTC predictive maintenance + continuous calibration
- Phase 5: GSO-IO global orchestration + inventory optimization

## What Is NOT Included

- Predictive demand forecasting (ML model — data model in place, logic is future)
- Real multi-node networking (infrastructure — data model ready)
- Shipping cost optimization (external API integration)
- Frontend dashboards (deferred)
