# EFOS Enterprise Enhancements — Batch Controller, Tile Export, Per-Tile CTC, AIPO Design

**Date:** 2026-03-14
**Scope:** Backend only
**Depends on:** Phases 1-5 + remaining pipeline (migrations 400-405, 183 tests)

## Objective

Add 4 enterprise enhancements: batch job controller for multi-job execution, tile export for QC inspection, per-tile CTC feedback for finer-grained thermal correction, and AIPO parameter service for self-learning optimization per substrate.

## Module 1 — Batch Job Controller

**New file: `src/services/batchJobController.ts`**

Wraps GSO-IO + FSMA + CTC for sequential multi-job execution.

### Methods

| Method | Purpose |
|--------|---------|
| `submitBatch(jobs: BatchJobSpec[])` | Create batch record + batch items |
| `executeBatch(batchId)` | Execute jobs sequentially: GSO-IO assign → FSMA execute → CTC feedback |
| `getBatchStatus(batchId)` | Summary: total, completed, failed, avg ΔE |
| `getBatchResults(batchId)` | All job results with ΔE, node, duration |

### Tables

**`efos_batch_jobs`**

| Column | Type | Notes |
|--------|------|-------|
| `batch_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `batch_name` | TEXT | |
| `total_jobs` | INTEGER NOT NULL | |
| `completed_jobs` | INTEGER DEFAULT 0 | |
| `failed_jobs` | INTEGER DEFAULT 0 | |
| `avg_delta_e` | REAL | |
| `status` | TEXT NOT NULL DEFAULT 'pending' CHECK IN `('pending','running','completed','failed')` | |
| `created_by` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

**`efos_batch_job_items`**

| Column | Type | Notes |
|--------|------|-------|
| `item_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `batch_id` | TEXT NOT NULL FK → `efos_batch_jobs` | |
| `sublimation_job_id` | TEXT NOT NULL FK → `efos_sublimation_jobs` | |
| `sequence_number` | INTEGER NOT NULL | |
| `status` | TEXT NOT NULL DEFAULT 'pending' CHECK IN `('pending','running','completed','failed')` | |
| `delta_e` | REAL | |
| `duration_ms` | INTEGER | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_batch_items_batch(batch_id)`, `idx_efos_batch_status(status)`

## Module 2 — Tile Export Service

**New file: `src/services/tileExportService.ts`**

Sharp-based tile writer for QC inspection and archival. No DB table — writes to filesystem.

### Methods

| Method | Purpose |
|--------|---------|
| `exportTile(buffer, width, height, outputPath, format?)` | Write single tile via Sharp (TIFF or PNG) |
| `exportAllTiles(buffer, fullWidth, fullHeight, tileSize, outputDir, jobId)` | Segment + export all tiles |
| `getTileManifest(jobId, outputDir)` | List exported tile paths + sizes |

Output directory: `data/tile-exports/{jobId}/`

## Module 3 — Per-Tile CTC Feedback

**Modified file: `src/services/continuousThermalCalibration.ts`**

### New Method

| Method | Purpose |
|--------|---------|
| `processJobTileFeedback(sublimationJobId, tileResults)` | Per-tile ΔE analysis with spatial drift weighting |

### TileVerificationResult Type (in `src/types/stccEngine.ts`)

```typescript
interface TileVerificationResult {
  tileIndex: number;
  avgDeltaE: number;
  maxDeltaE: number;
  driftVector: DriftVector;
}
```

### Enhancement to `shouldUpdateProfile()`

Also triggers when per-tile variance is high (some tiles pass, others fail) even if job-level avg ΔE < 0.5. Adds `tileVariance` as optional 4th criterion.

## Module 4 — AIPO Parameter Service

**New file: `src/services/aipoParameterService.ts`**

Stores and adjusts optimization parameters per substrate using job outcome feedback.

### Methods

| Method | Purpose |
|--------|---------|
| `getOptimalParams(materialId, deviceProfileId?)` | Current best params |
| `recordJobOutcome(materialId, deviceProfileId, paramId, deltaE)` | Log params + ΔE |
| `optimizeParams(materialId, deviceProfileId?)` | Gradient descent (0.01× learning rate) toward lower ΔE |
| `getParamHistory(materialId, limit?)` | Parameter evolution |

### Tables

**`efos_aipo_parameters`**

| Column | Type | Notes |
|--------|------|-------|
| `param_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `material_id` | TEXT NOT NULL FK | |
| `device_profile_id` | TEXT FK | null = all devices |
| `gamma_correction` | REAL NOT NULL DEFAULT 2.2 | |
| `halftone_contrast` | REAL NOT NULL DEFAULT 1.0 | |
| `diffusion_strength` | REAL NOT NULL DEFAULT 0.02 | |
| `shadow_bias` | REAL NOT NULL DEFAULT 0.95 | |
| `midtone_bias` | REAL NOT NULL DEFAULT 1.02 | |
| `highlight_bias` | REAL NOT NULL DEFAULT 1.08 | |
| `version` | INTEGER DEFAULT 1 | |
| `avg_delta_e` | REAL | |
| `job_count` | INTEGER DEFAULT 0 | |
| `status` | TEXT NOT NULL DEFAULT 'active' CHECK IN `('active','deprecated')` | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Unique constraint: `(material_id, device_profile_id) WHERE status = 'active'`

**`efos_aipo_outcomes`**

| Column | Type | Notes |
|--------|------|-------|
| `outcome_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `sublimation_job_id` | TEXT NOT NULL FK | |
| `param_id` | TEXT NOT NULL FK | |
| `delta_e` | REAL NOT NULL | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_aipo_params_material(material_id)`, `idx_efos_aipo_outcomes_param(param_id)`

Seed data: 4 default parameter sets (one per ChromaLuxe material).

## Data Model Summary

### New migration: `406_efos_enterprise_enhancements.sql`

- `efos_batch_jobs` + `efos_batch_job_items` (batch controller)
- `efos_aipo_parameters` + `efos_aipo_outcomes` (AIPO)
- Seed: 4 AIPO parameter sets

## Testing Strategy

**`tests/services/batchJobController.test.ts`** (~6 tests)
**`tests/services/tileExportService.test.ts`** (~4 tests)
**`tests/services/aipoParameterService.test.ts`** (~6 tests)
**`tests/services/continuousThermalCalibrationTile.test.ts`** (~4 tests)

**Total: ~20 new tests**

## Files Created

| File | Purpose |
|------|---------|
| `db/migrations/406_efos_enterprise_enhancements.sql` | 4 tables + seed |
| `src/services/batchJobController.ts` | Batch job orchestration |
| `src/services/tileExportService.ts` | Tile export for QC |
| `src/services/aipoParameterService.ts` | Self-learning parameter optimization |
| `tests/services/batchJobController.test.ts` | 6 tests |
| `tests/services/tileExportService.test.ts` | 4 tests |
| `tests/services/aipoParameterService.test.ts` | 6 tests |
| `tests/services/continuousThermalCalibrationTile.test.ts` | 4 tests |

## Files Modified

| File | Change |
|------|--------|
| `src/services/continuousThermalCalibration.ts` | Add `processJobTileFeedback()` + tile variance in `shouldUpdateProfile()` |
| `src/types/stccEngine.ts` | Add `TileVerificationResult` interface |
