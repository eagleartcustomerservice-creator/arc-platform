# EFOS Sublimation Device Layer — Phase 1 Backend Design

**Date:** 2026-03-13
**Scope:** Backend only (frontend deferred)
**Branch:** `sublimation-device-layer`

## Objective

Introduce a sublimation device class into the EFOS RIP so the engine can natively process sublimation jobs, without disrupting the existing aqueous/solvent pipeline. This is a modular extension layer — new tables, new types, new services — not a refactor.

## Context

The EFOS RIP core already handles raster interpretation, ICC transforms, halftoning, tiling, and printer communication for aqueous/solvent printers. Sublimation shares ~80-90% of the computational pipeline. The parts that change are material behavior modeling, a mirror transform, thermal color compensation (placeholder in Phase 1), and production state tracking for the two-stage workflow (transfer print → heat press).

### Existing Infrastructure Leveraged

- `efos_transport_profiles` / `efos_print_jobs` / `efos_print_job_events` — shared job lifecycle
- `efos_icc_profiles` — ICC profile storage (sublimation materials reference these via `profile_id`)
- `PrintDerivativeRenderer` — Sharp-based TIFF rendering pipeline
- `RipHandoffAdapter` — hot-folder / job_ticket / API handoff
- `JobTicketService` — facility capability validation
- `proofRender.ts` + LUT builders — deterministic 16-bit color pipeline
- `CalibrationSolver` (frontend only) — 3x3 matrix correction with CIEDE2000 deltaE; future backend port for Step 2 STCC

### Schema Conventions

All new tables follow existing EFOS patterns:
- **PKs:** `TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16))))` (SQLite has no native UUID)
- **Timestamps:** `DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))` (ISO-8601 with Z suffix)
- **Booleans:** `INTEGER NOT NULL DEFAULT 1 CHECK(column IN (0, 1))` (SQLite has no native BOOLEAN)
- **CHECK constraints:** Explicit `CHECK(column IN ('val1','val2',...))` syntax
- **Audit:** All config tables include `created_by TEXT` and `description TEXT`

## Data Model

### New Tables (single migration)

#### `efos_sublimation_device_profiles`

Sublimation printer configurations.

| Column | Type | Notes |
|--------|------|-------|
| `device_profile_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `printer_model` | TEXT NOT NULL | e.g. "Epson SureColor F9470" |
| `device_type` | TEXT NOT NULL CHECK IN `('sublimation')` | Future-proof device class filter |
| `ink_channels` | TEXT NOT NULL DEFAULT `'CMYK'` | Channel layout |
| `transfer_mode` | TEXT NOT NULL CHECK IN `('thermal_sublimation')` | |
| `mirror_required` | INTEGER NOT NULL DEFAULT 1 CHECK IN `(0, 1)` | |
| `max_width_inches` | REAL | |
| `max_height_inches` | REAL | |
| `supported_dpi` | TEXT | JSON array e.g. `[300, 360, 600]` |
| `driver_config_json` | TEXT | Ink density, paper feed, drying disabled |
| `profile_hash` | TEXT NOT NULL UNIQUE | SHA-256 of all spec fields (immutability/dedup) |
| `status` | TEXT NOT NULL CHECK IN `('draft','active','deprecated','revoked')` | |
| `description` | TEXT | |
| `created_by` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Unique constraint: `(printer_model) WHERE status='active'`

Indexes: `idx_efos_sub_devices_status(status)`

#### `efos_sublimation_materials`

Transfer paper + final substrate combinations.

| Column | Type | Notes |
|--------|------|-------|
| `material_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `material_name` | TEXT NOT NULL | e.g. "Chromaluxe Gloss White" |
| `material_mode` | TEXT NOT NULL CHECK IN `('transfer_print')` | Always `transfer_print` for sublimation materials; `MaterialMode` type union includes `direct_print` for routing logic only |
| `transfer_paper` | TEXT NOT NULL | e.g. "TexPrintXP" |
| `final_substrate` | TEXT NOT NULL | e.g. "Chromaluxe Aluminum" |
| `substrate_surface` | TEXT CHECK IN `('gloss_white','matte_white','clear_aluminum','brushed_aluminum')` | |
| `transfer_icc_profile_id` | TEXT | FK → `efos_icc_profiles(profile_id)` |
| `substrate_icc_profile_id` | TEXT | FK → `efos_icc_profiles(profile_id)` |
| `dot_gain_factor` | REAL DEFAULT 1.0 | |
| `thermal_absorption` | TEXT CHECK IN `('low','medium','high')` | |
| `release_rate` | REAL DEFAULT 1.0 | |
| `status` | TEXT NOT NULL CHECK IN `('active','deprecated')` | |
| `description` | TEXT | |
| `created_by` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_sub_materials_status(status)`

#### `efos_sublimation_press_profiles`

Heat press parameters and thermal compensation values.

| Column | Type | Notes |
|--------|------|-------|
| `press_profile_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `profile_name` | TEXT NOT NULL | |
| `material_id` | TEXT NOT NULL | FK → `efos_sublimation_materials(material_id)` |
| `press_temp_f` | INTEGER NOT NULL | e.g. 400 |
| `press_time_seconds` | INTEGER NOT NULL | e.g. 70 |
| `press_pressure` | TEXT NOT NULL CHECK IN `('light','medium','heavy')` | |
| `cooling_time_seconds` | INTEGER DEFAULT 120 | |
| `thermal_shift_r` | REAL DEFAULT 0 | Empirical R channel shift |
| `thermal_shift_g` | REAL DEFAULT 0 | |
| `thermal_shift_b` | REAL DEFAULT 0 | |
| `gamma_correction` | REAL DEFAULT 1.0 | |
| `saturation_boost` | REAL DEFAULT 0 | |
| `thermal_profile_version` | INTEGER DEFAULT 1 | For CTC dynamic updates |
| `status` | TEXT NOT NULL CHECK IN `('active','calibrating','deprecated')` | |
| `description` | TEXT | |
| `created_by` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_sub_press_status(status)`

#### `efos_sublimation_jobs`

Sublimation-specific job tracking, linked to `efos_print_jobs`.

| Column | Type | Notes |
|--------|------|-------|
| `sublimation_job_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `print_job_id` | TEXT NOT NULL | FK → `efos_print_jobs(job_id)` |
| `device_profile_id` | TEXT NOT NULL | FK → `efos_sublimation_device_profiles(device_profile_id)` |
| `material_id` | TEXT NOT NULL | FK → `efos_sublimation_materials(material_id)` |
| `press_profile_id` | TEXT NOT NULL | FK → `efos_sublimation_press_profiles(press_profile_id)` |
| `mirror_applied` | INTEGER NOT NULL DEFAULT 1 CHECK IN `(0, 1)` | |
| `thermal_compensation_applied` | INTEGER NOT NULL DEFAULT 0 CHECK IN `(0, 1)` | Placeholder for Step 2 |
| `thermal_profile_version_used` | INTEGER | |
| `production_state` | TEXT NOT NULL CHECK IN `('queued','transfer_printing','heat_press','cooling','inspection','authentication','completed','failed')` | |
| `press_temp_actual_f` | INTEGER | Sensor feedback (Step 3+) |
| `press_time_actual_seconds` | INTEGER | |
| `delta_e_measured` | REAL | PAS feedback (Step 2+) |
| `ink_batch_id` | TEXT | |
| `substrate_batch_id` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_sub_jobs_state(production_state)`, `idx_efos_sub_jobs_print_job(print_job_id)`, `idx_efos_sub_jobs_created(created_at)`

### Seed Data

- **Device profiles:** Epson F570 (24" width, 300/360 DPI), Epson F9470 (64" width, 300/360/600 DPI)
- **Materials:** ChromaLuxe Gloss White, Matte White, Clear Aluminum, Brushed Aluminum — all with TexPrintXP transfer paper
- **Press profiles:** One per material (400F, 70s, medium, 120s cooling, zeroed thermal shifts)

## Type System

**New file: `src/types/sublimationEngine.ts`**

All ID fields are `string` (not UUID — SQLite stores as TEXT hex).

Exports:
- `SublimationDeviceProfile` — device profile row interface (includes `profile_hash: string`)
- `SubstrateSurface` — `'gloss_white' | 'matte_white' | 'clear_aluminum' | 'brushed_aluminum'`
- `ThermalAbsorption` — `'low' | 'medium' | 'high'`
- `SublimationMaterial` — material row interface with dual ICC refs
- `PressPressure` — `'light' | 'medium' | 'heavy'`
- `SublimationPressProfile` — press profile with thermal shift values
- `SublimationProductionState` — 8-state union
- `SublimationJob` — job row interface
- `MaterialMode` — `'direct_print' | 'transfer_print'`
- `SublimationJobTicket` — sublimation-specific job ticket extension

## Service Architecture

### `src/services/sublimationPipelineService.ts`

Core orchestration service. Methods:

| Method | Purpose |
|--------|---------|
| `resolveDeviceProfile(printerModel)` | Lookup active sublimation device profile |
| `resolveMaterial(materialId)` | Resolve material + associated press profile |
| `determineMaterialMode(jobSpec)` | Return `'direct_print'` or `'transfer_print'` based on job spec |
| `applyMirrorTransform(buffer, width, height)` | Horizontal flip via Sharp `.flop()` — after raster gen, before halftone |
| `applyThermalCompensation(buffer, pressProfile)` | **Placeholder passthrough** — returns buffer unchanged. Wired as pipeline stage so Step 2 drops in. |
| `createSublimationJob(printJobId, deviceProfileId, materialId, pressProfileId)` | Insert `efos_sublimation_jobs` record, initial state `'queued'` |
| `advanceProductionState(sublimationJobId, nextState)` | State machine — validates legal transitions, updates record |

### `src/services/sublimationDriverAdapter.ts`

Parallel adapter to existing `RipHandoffAdapter`. Methods:

| Method | Purpose |
|--------|---------|
| `configureDriver(deviceProfile)` | Load `driver_config_json`, apply sublimation settings (ink limits, drying disabled, transfer mode) |
| `enforceInkLimit(rasterData, maxInkPercent)` | Cap total ink at configured max (typically 240%) |
| `enqueueSublimationJob(sublimationJobId, rasterPath, jobTicket)` | Enqueue with sublimation metadata via existing handoff methods |

### Integration — `dispatchPrintJob()`

New method on `RipHandoffAdapter` that wraps the existing `enqueuePrintJob()`:

```
dispatchPrintJob(orderId, objectKey, manifestKey, printSpec: PrintSpecV1):
  // Routing decision: check if printSpec.media_id maps to a sublimation material
  mode = determineMaterialMode(printSpec.media_id)
  if mode === 'direct_print':
    return this.enqueuePrintJob(orderId, objectKey, manifestKey)  // existing, unchanged
  else:
    return sublimationPipeline.process(orderId, objectKey, manifestKey, printSpec)
```

**Material mode routing logic:** `determineMaterialMode(mediaId)` queries `efos_sublimation_materials` for a matching `material_id`. If found, returns `'transfer_print'`; otherwise returns `'direct_print'`. The `PrintSpecV1.media_id` field is the routing key — sublimation materials are registered in `efos_sublimation_materials`, aqueous/solvent materials are not.

The existing `enqueuePrintJob()` is unchanged. Callers switch to `dispatchPrintJob()` which routes based on material mode.

## Pipeline Flow

```
Existing pipeline (unchanged):
  Source → SHA verify → resize/crop → border → ICC → TIFF → upload

Sublimation branch (after existing pipeline):
  MaterialMode check
    ├── direct_print → RipHandoffAdapter.enqueuePrintJob() (existing)
    └── transfer_print → SublimationPipelineService
                            → applyThermalCompensation (passthrough)
                            → applyMirrorTransform (Sharp.flop)
                            → re-encode TIFF
                            → SublimationDriverAdapter.enqueue
                            → create SublimationJob record
```

Mirror placement: after raster generation, before halftoning. This ensures correct tiling, correct color transforms, and correct raster structure.

## Testing Strategy

**`tests/sublimationPipeline.test.ts`** (node:test, real SQLite):

1. Device profile CRUD — insert, resolve active, reject deprecated/revoked
2. Material resolution — resolve material + press profile combo, validate ICC FK refs
3. Material mode detection — `direct_print` for aqueous, `transfer_print` for sublimation
4. Mirror transform — verify horizontal flip on known pixel buffer
5. Thermal compensation placeholder — verify passthrough returns identical buffer
6. Production state machine — valid transitions advance, invalid transitions throw
7. Sublimation job creation — linked record created, initial state `queued`
8. Job dispatch routing — `direct_print` → existing adapter, `transfer_print` → sublimation adapter
9. Driver config — drying disabled, ink limit set, transfer mode set

**`tests/sublimationDriverAdapter.test.ts`** (node:test, real SQLite):

1. Ink limit enforcement — total ink capped at configured max
2. Enqueue — job ticket includes sublimation metadata
3. Driver config loading — sublimation settings parsed from `driver_config_json`
4. Seed data verification — 2 devices, 4 materials, 4 press profiles exist after migration
5. FK constraint violations — referencing non-existent press profile / material throws
6. Invalid state transitions — e.g. `completed → transfer_printing` throws
7. Duplicate profile_hash — inserting device profile with same hash rejected

## What Phase 1 Does NOT Include

Intentionally deferred to later phases:
- Thermal color calibration engine (Step 2 — STCC)
- ChromaLuxe ICC profile generation
- Heat press automation / sensor integration (Step 3 — FSMA)
- PAS scanner feedback loop
- Global consistency engine updates (GPCE)
- Predictive maintenance (Step 4 — PM-CTC)
- Global orchestration (Step 5 — GSO-IO)
- Frontend UI updates (deferred per user instruction)

## Files Created

| File | Purpose |
|------|---------|
| `db/migrations/XXX_efos_sublimation.sql` | Schema + seed data |
| `src/types/sublimationEngine.ts` | All sublimation type definitions |
| `src/services/sublimationPipelineService.ts` | Pipeline orchestration + state machine |
| `src/services/sublimationDriverAdapter.ts` | Sublimation driver configuration + handoff |
| `tests/sublimationPipeline.test.ts` | Pipeline service tests |
| `tests/sublimationDriverAdapter.test.ts` | Driver adapter tests |

## Files Modified

| File | Change |
|------|--------|
| `src/services/ripHandoffAdapter.ts` | Add `dispatchPrintJob()` method wrapping existing `enqueuePrintJob()` with material mode routing |
