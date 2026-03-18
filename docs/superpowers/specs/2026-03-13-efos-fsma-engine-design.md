# EFOS Phase 3 — FSMA (Full Sublimation Manufacturing Automation) Design

**Date:** 2026-03-13
**Scope:** Backend only (frontend deferred)
**Depends on:** Phase 1 (device layer) + Phase 2 (STCC + SIDC)

## Objective

Build a full manufacturing orchestration layer that drives sublimation jobs from raster output through transfer printing, heat pressing, quality verification, and DPAP registry update — with pluggable hardware interfaces, automated reprint logic, and production event logging.

## Context

Phase 1 established the sublimation device layer with production state machine (`queued → transfer_printing → heat_press → cooling → inspection → authentication → completed`). Phase 2 added STCC thermal compensation and SIDC ink density control. Phase 3 connects these to the physical production process via hardware abstraction, quality verification, and manufacturing event tracking.

### What Already Exists

- `SublimationPipelineService` — device/material resolution, state machine, `processSublimationBuffer()` orchestrator (STCC → SIDC → mirror)
- `STCCEngine` — thermal compensation + calibration workflow with CIEDE2000 ΔE
- `SpectralInkDensityService` — per-channel ink limits + shadow compression
- `efos_sublimation_jobs` — production state, sensor feedback columns (`press_temp_actual_f`, `press_time_actual_seconds`, `delta_e_measured`)
- `colorScience.ts` — `deltaE2000()`, `rgbToLab()`, LAB conversions

### Schema Conventions

Same as Phases 1-2 (PKs, timestamps, booleans, CHECK constraints, audit columns).

## Module 1 — Hardware Abstraction Layer

**New file: `src/types/fsmaHardware.ts`**

Pluggable interfaces for physical hardware. Real drivers implement these; stubs provided for testing.

### Interfaces

```typescript
interface ITransferPrinter {
  printRaster(jobId: string, rasterPath: string, config: TransferPrintConfig): Promise<TransferPrintResult>;
}

interface IHeatPressController {
  executePressProfile(jobId: string, tempF: number, timeSeconds: number, pressure: string): Promise<PressResult>;
  readSensors(): Promise<PressSensorData>;
}

interface IVerificationScanner {
  scanPrint(jobId: string): Promise<ScanResult>;
}
```

### Result Types

| Type | Fields |
|------|--------|
| `TransferPrintConfig` | `rasterSha256, printerModel, transferPaper, inkLimitPct` |
| `TransferPrintResult` | `success, rasterSha256, inkUsageMl, durationMs` |
| `PressResult` | `success, actualTempF, actualTimeSeconds, actualPressure` |
| `PressSensorData` | `tempF, pressurePsi, ambientTempF, ambientHumidity` |
| `ScanResult` | `success, patches: LABColor[], avgLuminance, captureTimestamp` |

## Module 2 — Stub Hardware Implementations

**New file: `src/services/fsmaStubs.ts`**

Testing stubs that return synthetic success data. Each implements the corresponding interface.

| Stub | Behavior |
|------|----------|
| `StubTransferPrinter` | Returns success with synthetic SHA-256, 5ml ink usage, 30s duration |
| `StubHeatPressController` | Returns success with requested temp/time, synthetic pressure. Sensors return 400°F, 40psi, 72°F ambient, 45% humidity |
| `StubVerificationScanner` | Returns success with target patches ± small random drift (configurable ΔE range) |

`StubVerificationScanner` constructor accepts `maxDrift: number` (default 0.5) to control synthetic ΔE for testing pass/fail paths.

## Module 3 — FSMA Engine Service

**New file: `src/services/fsmaEngine.ts`**

Central orchestration service. Constructor accepts all dependencies via DI.

### Constructor

```
constructor(db, logger?, options: {
  pipelineService: SublimationPipelineService,
  stccEngine: STCCEngine,
  printer: ITransferPrinter,
  pressController: IHeatPressController,
  scanner: IVerificationScanner,
  deltaEThreshold?: number,  // default 2.0
  maxRetries?: number,       // default 3
})
```

### Workflow: `executeManufacturingJob(sublimationJobId)`

1. Load sublimation job + resolve device profile, material, press profile
2. Validate: job exists, state is `queued`, device active, material active
3. Advance state: `queued → transfer_printing`
4. Log manufacturing event: `transfer_printing/started`
5. Call `printer.printRaster()` — send raster to transfer paper
6. Log event: `transfer_printing/completed` (or `/failed`)
7. Advance state: `transfer_printing → heat_press`
8. Read pre-press sensors, log sensor reading (`pre_press`)
9. Call `pressController.executePressProfile()` with press profile params
10. Record actual press readings on sublimation job — `press_temp_actual_f` is INTEGER in schema, so `Math.round(pressResult.actualTempF)` before writing; `press_time_actual_seconds` stored as-is
11. Log sensor reading (`during_press`)
12. Log event: `heat_press/completed`
13. Advance state: `heat_press → cooling`
14. Log event: `cooling/started` (actual wait is external — press cooling time from profile)
15. Advance state: `cooling → inspection`
16. Call `scanner.scanPrint()` — capture finished print
17. Compute ΔE via `QualityVerificationService.verifyScanAgainstTarget()`
18. Record `delta_e_measured` on sublimation job
19. Log sensor reading (`post_cooling`)
20. If ΔE ≤ threshold:
    - Advance: `inspection → authentication` (first `advanceProductionState` call)
    - Advance: `authentication → completed` (second `advanceProductionState` call — two explicit transitions required)
    - Log event: `completed/completed`
    - Update STCC thermal profile feedback (via `stccEngine.autoUpdateProfile` if calibration session exists)
21. If ΔE > threshold:
    - Advance: `inspection → failed`
    - Call `scheduleReprint()` if retries remaining (checks `retry_count ?? 0 < maxRetries`)
    - Log event: `failed/completed` with ΔE details

### Other Methods

| Method | Purpose |
|--------|---------|
| `scheduleReprint(sublimationJobId, reason)` | Reset to `queued` (via `failed → queued`), increment `retry_count`, null out stale actual values (`press_temp_actual_f`, `press_time_actual_seconds`, `delta_e_measured`), log reason. Uses `retry_count ?? 0` for existing rows where column may be NULL. |
| `getJobManufacturingReport(sublimationJobId)` | Full report: all events, sensor readings, ΔE, duration, retry count |

## Module 4 — Quality Verification Service

**New file: `src/services/qualityVerificationService.ts`**

Bridges scanner output to STCC ΔE analysis. Uses `deltaE2000` from `colorScience.ts` directly — no dependency on full `STCCEngine` calibration workflow.

### Methods

| Method | Purpose |
|--------|---------|
| `verifyScanAgainstTarget(scanPatches, targetPatches, threshold?)` | Per-patch CIEDE2000, return `{ passed, avgDeltaE, maxDeltaE, patchResults }` |
| `generateVerificationReport(sublimationJobId, avgDeltaE, passed, sensorData)` | Assemble QA report JSON for DPAP registry |

### Target Patches Source

For manufacturing verification, target patches come from the STCC-compensated raster — the raster output after thermal compensation represents what the print should look like. The FSMA engine samples representative LAB values from the compensated raster buffer before printing, and these become the verification targets. This is distinct from calibration (which uses pre-defined grid patches from `efos_calibration_patches`).

### Verification Logic

```
For each patch pair (target, measured):
  compute deltaE2000(target, measured)

avgDeltaE = mean of all ΔEs
maxDeltaE = max of all ΔEs
passed = avgDeltaE ≤ threshold (default 2.0)
```

## Module 5 — Manufacturing Event Logger

**New file: `src/services/manufacturingEventLogger.ts`**

Logs every production event for audit, analytics, and PM-CTC feedback.

### Methods

| Method | Purpose |
|--------|---------|
| `logEvent(sublimationJobId, stage, status, durationMs?, metadata?)` | Insert event record |
| `logSensorReading(sublimationJobId, deviceProfileId, readingType, sensorData)` | Log sensor snapshot |
| `getJobEvents(sublimationJobId)` | Query all events for a job, ordered by timestamp |
| `getNodeMetrics(deviceProfileId, since?)` | Aggregate: total jobs, pass rate, avg ΔE, avg duration |

## Data Model

### New Tables (migration `402_efos_fsma.sql`)

#### `efos_manufacturing_events`

| Column | Type | Notes |
|--------|------|-------|
| `event_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `sublimation_job_id` | TEXT NOT NULL REFERENCES `efos_sublimation_jobs(sublimation_job_id)` | |
| `stage` | TEXT NOT NULL CHECK IN `('transfer_printing','heat_press','cooling','inspection','authentication','completed','failed','reprint_scheduled')` | Note: `reprint_scheduled` is a manufacturing event stage only — NOT a production state in the `SublimationProductionState` union |
| `status` | TEXT NOT NULL CHECK IN `('started','completed','failed','skipped')` | |
| `duration_ms` | INTEGER | |
| `metadata_json` | TEXT | Sensor data, errors, ΔE report |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_mfg_events_job(sublimation_job_id)`, `idx_efos_mfg_events_stage(stage)`

#### `efos_sensor_readings`

| Column | Type | Notes |
|--------|------|-------|
| `reading_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `sublimation_job_id` | TEXT NOT NULL REFERENCES `efos_sublimation_jobs(sublimation_job_id)` | |
| `device_profile_id` | TEXT NOT NULL REFERENCES `efos_sublimation_device_profiles(device_profile_id)` | |
| `press_temp_f` | REAL | |
| `press_pressure_psi` | REAL | |
| `ambient_temp_f` | REAL | |
| `ambient_humidity` | REAL | |
| `reading_type` | TEXT NOT NULL CHECK IN `('pre_press','during_press','post_press','post_cooling')` | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_sensor_job(sublimation_job_id)`, `idx_efos_sensor_type(reading_type)`, `idx_efos_mfg_events_created(created_at)` (for time-windowed aggregation in `getNodeMetrics`)

Note: Both `efos_manufacturing_events` and `efos_sensor_readings` intentionally omit `updated_at` — they are append-only immutable records.

#### ALTER TABLE additions to `efos_sublimation_jobs`

```sql
ALTER TABLE efos_sublimation_jobs ADD COLUMN retry_count INTEGER DEFAULT 0;
ALTER TABLE efos_sublimation_jobs ADD COLUMN reprint_reason TEXT;
```

## Testing Strategy

**`tests/services/fsmaEngine.test.ts`** (~15 tests):
1. Full workflow happy path: queued → completed with stub hardware
2. Full workflow: ΔE > threshold triggers failed state
3. Reprint: failed job resets to queued, retry_count incremented
4. Max retries exceeded: stays failed, no reprint
5. State transitions logged as manufacturing events
6. Sensor readings recorded during press stage
7. Actual press temp/time written to sublimation job
8. Delta E measured written to sublimation job
9. Invalid job ID throws
10. Job not in queued state throws
11. Verification: scan with zero drift passes
12. Verification: scan with large drift fails
13. Manufacturing report includes all events and sensor readings
14. Node metrics: total jobs, pass rate
15. DPAP feedback: completed job has authentication state

**`tests/services/qualityVerification.test.ts`** (~6 tests):
1. Identical target/scan → ΔE = 0, passes
2. Small drift → passes (ΔE < 2)
3. Large drift → fails (ΔE > 2)
4. Custom threshold respected
5. Verification report assembles correctly
6. Empty scan result handled

**`tests/services/manufacturingEventLogger.test.ts`** (~6 tests):
1. Log event creates record
2. Log sensor reading creates record
3. Get job events returns ordered list
4. Node metrics returns aggregates
5. Multiple events per job
6. ALTER TABLE columns exist (retry_count, reprint_reason)

**Total: ~27 new Phase 3 tests**

## Files Created

| File | Purpose |
|------|---------|
| `db/migrations/402_efos_fsma.sql` | 2 tables + ALTER TABLE + no seed data |
| `src/types/fsmaHardware.ts` | Hardware abstraction interfaces + result types |
| `src/services/fsmaStubs.ts` | Stub implementations for testing |
| `src/services/fsmaEngine.ts` | Manufacturing workflow orchestration |
| `src/services/qualityVerificationService.ts` | ΔE verification against STCC targets |
| `src/services/manufacturingEventLogger.ts` | Production event + sensor logging |
| `tests/services/fsmaEngine.test.ts` | FSMA engine tests (~15) |
| `tests/services/qualityVerification.test.ts` | Quality verification tests (~6) |
| `tests/services/manufacturingEventLogger.test.ts` | Event logger tests (~6) |

## Files Modified

| File | Change |
|------|--------|
| `src/types/sublimationEngine.ts` | Add `retry_count: number` and `reprint_reason: string \| null` to `SublimationJob` interface |

## What Phase 3 Does NOT Include

- PM-CTC predictive maintenance (Phase 4)
- GSO-IO global orchestration (Phase 5)
- Real hardware drivers (plugged in when hardware available)
- Frontend UI (deferred)
- APO node selection / shipping optimization (future)
