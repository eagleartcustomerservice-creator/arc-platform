# EFOS Batch Feedback, Predictive Scheduling, Production Costs Design

**Date:** 2026-03-14
**Scope:** Backend only
**Depends on:** All previous builds (migrations 400-406, 215 tests)

## Objective

Add batch feedback accumulation with 80/20 moving average AIPO updates, predictive scheduling with material usage forecasting, and production cost/profit estimation per batch.

## Module 1 — BatchFeedbackAccumulator

**New file: `src/services/batchFeedbackAccumulator.ts`**

Collects per-tile ΔE/drift during batch, applies 80/20 moving average to AIPO params post-batch.

| Method | Purpose |
|--------|---------|
| `accumulateTileFeedback(batchId, tileIndex, deltaE, driftVector)` | Store tile measurement in memory |
| `finalizeBatch(batchId, materialId)` | Aggregate → 80/20 moving average update to AIPO params → increment version |
| `getBatchFeedbackSummary(batchId)` | Return accumulated stats |

No new table — in-memory accumulation during batch, writes to `efos_aipo_parameters` at batch end.

## Module 2 — PredictiveScheduler

**New file: `src/services/predictiveScheduler.ts`**

Analyzes pending batch items, forecasts material usage, estimates time, optimizes queue.

| Method | Purpose |
|--------|---------|
| `forecastMaterialUsage(batchId)` | Aggregate material needs per substrate |
| `estimateProcessingTime(batchId)` | From historical avg duration |
| `optimizeQueue(batchId)` | Sort items by material to minimize changeovers |
| `checkMaterialShortfalls(batchId, hubId)` | Cross-reference with inventory |
| `generateForecast(batchId, hubId)` | Combined forecast |

No new table — queries existing tables.

## Module 3 — ProductionCostEstimator

**New file: `src/services/productionCostEstimator.ts`**

Per-batch cost/revenue/profit estimation.

| Method | Purpose |
|--------|---------|
| `estimateJobCost(sublimationJobId)` | Material + processing cost |
| `estimateBatchCost(batchId)` | Sum of job costs |
| `estimateBatchRevenue(batchId)` | From sale price data |
| `estimateBatchProfit(batchId)` | Revenue - cost |
| `getCostBreakdown(batchId)` | Material vs processing split |

## Data Model

### New Table (migration `407_efos_production_costs.sql`)

**`efos_material_costs`**

| Column | Type | Notes |
|--------|------|-------|
| `cost_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `material_id` | TEXT NOT NULL FK → `efos_sublimation_materials` | |
| `cost_per_unit_cents` | INTEGER NOT NULL | Cost per panel/sheet in cents |
| `gpu_cost_per_second_cents` | INTEGER NOT NULL DEFAULT 1 | Processing cost |
| `sale_price_per_unit_cents` | INTEGER NOT NULL | Revenue per print in cents |
| `status` | TEXT NOT NULL DEFAULT 'active' CHECK IN `('active','deprecated')` | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Unique constraint: `(material_id) WHERE status = 'active'`
Indexes: `idx_efos_mat_costs_material(material_id)`

Seed: 4 records for ChromaLuxe materials.

## Testing

- `tests/services/batchFeedbackAccumulator.test.ts` (~5 tests)
- `tests/services/predictiveScheduler.test.ts` (~5 tests)
- `tests/services/productionCostEstimator.test.ts` (~5 tests)

Total: ~15 new tests → 230 total

## Files Created

| File | Purpose |
|------|---------|
| `db/migrations/407_efos_production_costs.sql` | Material costs table + seed |
| `src/services/batchFeedbackAccumulator.ts` | 80/20 moving average batch feedback |
| `src/services/predictiveScheduler.ts` | Material forecast + queue optimization |
| `src/services/productionCostEstimator.ts` | Cost/revenue/profit estimation |
| 3 test files | 15 tests |
