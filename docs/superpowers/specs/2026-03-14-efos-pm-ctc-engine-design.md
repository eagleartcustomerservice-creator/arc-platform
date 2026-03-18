# EFOS Phase 4 — PM-CTC (Predictive Maintenance + Continuous Thermal Calibration) Design

**Date:** 2026-03-14
**Scope:** Backend only (frontend deferred)
**Depends on:** Phase 1 (device layer) + Phase 2 (STCC + SIDC) + Phase 3 (FSMA)

## Objective

Build a self-optimizing node management layer that monitors printer health via sensor telemetry, schedules maintenance proactively via configurable thresholds, and continuously updates STCC thermal profiles based on manufacturing feedback — ensuring every EFOS node maintains gallery-grade output quality autonomously.

## Context

Phase 3 established FSMA manufacturing automation with sensor capture (`efos_sensor_readings`), event logging (`efos_manufacturing_events`), and ΔE measurement per job. Phase 4 layers intelligence on top: analyzing this data to predict maintenance needs and auto-correct thermal drift.

### What Already Exists

- `efos_sensor_readings` — press temp, pressure, ambient temp/humidity per job (Phase 3)
- `efos_manufacturing_events` — production event audit trail (Phase 3)
- `efos_sublimation_jobs.delta_e_measured` — per-job ΔE measurement (Phase 1 column, Phase 3 writes)
- `efos_sublimation_press_profiles` — `thermal_shift_r/g/b`, `gamma_correction`, `saturation_boost`, `thermal_profile_version` (Phase 1)
- `STCCEngine.autoUpdateProfile()` — applies 0.5× weighted drift correction (Phase 2)
- `ManufacturingEventLogger.getNodeMetrics()` — aggregates pass rate and avg ΔE (Phase 3)
- `QualityVerificationService` — ΔE verification via CIEDE2000 (Phase 3)

### Schema Conventions

Same as Phases 1-3 (PKs, timestamps, CHECK constraints, audit columns).

## Module 1 — Node Health Monitor

**New file: `src/services/nodeHealthMonitor.ts`**

Evaluates node health from sensor readings and manufacturing history. Produces a health score (0-100) and maintenance recommendations.

### Health Score Computation

Weighted score from four dimensions:
- **Pass rate** (40%): ratio of completed vs total jobs
- **ΔE accuracy** (30%): how close avg ΔE is to 0 (perfect = score of 100, ΔE ≥ 4 = score of 0)
- **Press stability** (20%): consistency of actual press temp vs target (low variance = high score)
- **Environmental stability** (10%): ambient temp/humidity within acceptable ranges

### Methods

| Method | Purpose |
|--------|---------|
| `evaluateNodeHealth(deviceProfileId)` | Query recent sensor readings + job metrics, compute health score, return alerts |
| `checkThresholds(deviceProfileId, sensorData)` | Compare sensor reading against thresholds, return violations |
| `getHealthHistory(deviceProfileId, limit?)` | Query health evaluations over time |
| `computeHealthScore(metrics)` | Weighted score from pass rate, ΔE, press stability, environment |

### Threshold Alert Levels

- **Warning**: metric exceeds `warn_value` — node continues production, operator notified
- **Critical**: metric exceeds `critical_value` — node blocked from production until resolved

Currently evaluable metrics (have data sources):
- `press_temp_drift`: computed as `|press_temp_actual_f - press_profile.press_temp_f|` from recent `efos_sublimation_jobs`
- `ambient_temp_range`: computed as `|ambient_temp_f - 72|` from `efos_sensor_readings`
- `ambient_humidity_range`: computed as `|ambient_humidity - 45|` from `efos_sensor_readings`
- `delta_e_avg`: computed as `AVG(delta_e_measured)` from recent `efos_sublimation_jobs`

## Module 2 — Maintenance Scheduler

**New file: `src/services/maintenanceScheduler.ts`**

Manages maintenance tasks triggered by health monitor alerts.

### Methods

| Method | Purpose |
|--------|---------|
| `scheduleMaintenance(deviceProfileId, task, priority, triggeredBy?, triggeredValue?, thresholdValue?)` | Create maintenance record |
| `advanceMaintenanceState(scheduleId, nextState)` | State machine: `scheduled → in_progress → completed` or `→ cancelled` |
| `getPendingMaintenance(deviceProfileId?)` | Query scheduled/in_progress tasks |
| `getMaintenanceHistory(deviceProfileId, limit?)` | Past completed/cancelled maintenance |
| `isNodeProductionReady(deviceProfileId)` | False if critical maintenance pending or health score ≤ 50 |

### Maintenance State Machine

```
scheduled → in_progress → completed
scheduled → cancelled
in_progress → completed
in_progress → cancelled
```

Both `completed` and `cancelled` are terminal states — `advanceMaintenanceState()` sets `completed_at` on either transition to avoid ambiguity in reports.

### Production Readiness

```
isProductionReady =
  no critical-priority maintenance in scheduled/in_progress state AND
  health score > 50
```

## Module 3 — Continuous Thermal Calibration

**New file: `src/services/continuousThermalCalibration.ts`**

Automates STCC thermal profile updates based on manufacturing ΔE feedback.

### Methods

| Method | Purpose |
|--------|---------|
| `processJobFeedback(sublimationJobId)` | After completed job: load ΔE + sensor data, compute drift, update profile if criteria met |
| `shouldUpdateProfile(avgDeltaE, jobsSinceLastUpdate, lastUpdateTime)` | Decision: update if avg ΔE > 0.5 AND ≥ 3 jobs since last update AND > 1 hour since last update. `lastUpdateTime` sourced from `efos_sublimation_press_profiles.updated_at` (authoritative cooldown timestamp). |
| `applyIncrementalCorrection(pressProfileId, driftVector)` | Delegates to shared profile update logic (same SQL as `STCCEngine.autoUpdateProfile()` — extracted to avoid duplication). Apply 0.5× weighted correction, increment version. |
| `getProfileDriftTrend(pressProfileId, limit?)` | Recent jobs' ΔE values for convergence analysis |
| `getEnvironmentalImpact(deviceProfileId, since?)` | Correlate ambient conditions with ΔE deviations |

### CTC Update Criteria

All three must be true:
1. Average ΔE across recent jobs > 0.5 (drift is detectable)
2. At least 3 jobs completed since last profile update (prevents thrashing)
3. Profile hasn't been updated in the last hour (cooldown period)

### CTC Feedback Loop

```
Job completed with ΔE
      ↓
Load recent job history (last N jobs for material+device)
      ↓
Compute average drift vector
      ↓
Check shouldUpdateProfile() criteria
      ↓
If yes: applyIncrementalCorrection() → version++
      ↓
Log CTC update in manufacturing events
```

No new tables — CTC uses existing data from `efos_sublimation_jobs`, `efos_sublimation_press_profiles`, `efos_sensor_readings`, `efos_manufacturing_events`.

## Module 4 — PM-CTC Orchestrator

**New file: `src/services/pmCtcEngine.ts`**

Top-level entry point tying health monitoring, maintenance scheduling, and continuous calibration together.

### Methods

| Method | Purpose |
|--------|---------|
| `runNodeHealthCheck(deviceProfileId)` | Full health evaluation → threshold checks → schedule maintenance if needed → return report |
| `processPostJobFeedback(sublimationJobId)` | Called after FSMA job: CTC profile update + health check + sensor analysis |
| `getNodeStatus(deviceProfileId)` | Combined view: health score, pending maintenance, ΔE trend, production readiness |
| `runPeriodicCheck(deviceProfileId)` | For scheduled execution: health check + pending maintenance review |

## Data Model

### New Tables (migration `403_efos_pm_ctc.sql`)

#### `efos_node_health_thresholds`

| Column | Type | Notes |
|--------|------|-------|
| `threshold_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `device_profile_id` | TEXT NOT NULL | FK → `efos_sublimation_device_profiles(device_profile_id)` |
| `metric` | TEXT NOT NULL CHECK IN `('press_temp_drift','ambient_temp_range','ambient_humidity_range','delta_e_avg')` | Note: `nozzle_health`, `press_pressure_drift`, and `ink_flow_variance` removed — no data source exists in current sensor tables. These metrics can be added via future migration when hardware drivers provide the data. Press pressure is stored as text enum ('light'/'medium'/'heavy') not PSI, so drift computation is not possible. |
| `warn_value` | REAL NOT NULL | Warning threshold |
| `critical_value` | REAL NOT NULL | Critical threshold — blocks production |
| `status` | TEXT NOT NULL DEFAULT 'active' CHECK IN `('active','disabled')` | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Unique constraint: `(device_profile_id, metric) WHERE status = 'active'`

Indexes: `idx_efos_health_thresh_device(device_profile_id)`, `idx_efos_health_thresh_status(status)`

#### `efos_maintenance_schedules`

| Column | Type | Notes |
|--------|------|-------|
| `schedule_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `device_profile_id` | TEXT NOT NULL | FK → `efos_sublimation_device_profiles(device_profile_id)` |
| `task` | TEXT NOT NULL CHECK IN `('nozzle_clean','press_recalibration','ink_flow_check','full_calibration','general_maintenance')` | |
| `priority` | TEXT NOT NULL CHECK IN `('low','medium','high','critical')` | |
| `triggered_by` | TEXT | Metric name or 'manual' |
| `triggered_value` | REAL | Sensor value that triggered |
| `threshold_value` | REAL | Threshold exceeded |
| `status` | TEXT NOT NULL DEFAULT 'scheduled' CHECK IN `('scheduled','in_progress','completed','cancelled')` | |
| `scheduled_at` | TEXT NOT NULL | |
| `completed_at` | TEXT | |
| `notes` | TEXT | |
| `created_by` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_maint_device_status(device_profile_id, status)` (composite for `isNodeProductionReady` + `getPendingMaintenance`), `idx_efos_maint_scheduled(scheduled_at)`

#### `efos_node_health_snapshots` — Health evaluation history

| Column | Type | Notes |
|--------|------|-------|
| `snapshot_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `device_profile_id` | TEXT NOT NULL | FK → `efos_sublimation_device_profiles(device_profile_id)` |
| `health_score` | REAL NOT NULL | 0-100 |
| `pass_rate` | REAL | |
| `avg_delta_e` | REAL | |
| `press_stability` | REAL | |
| `env_stability` | REAL | |
| `alerts_json` | TEXT | JSON array of threshold violations |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_health_snap_device(device_profile_id)`, `idx_efos_health_snap_created(created_at)`

Note: `efos_node_health_snapshots` is append-only — no `updated_at`.

### Seed Data

Default health thresholds for both Epson sublimation printers (F570 + F9470) — 4 metrics each, 8 seed rows total:
- `press_temp_drift`: warn 3.0°F, critical 5.0°F (computed as |actual_temp - target_temp| from sensor readings vs press profile)
- `ambient_temp_range`: warn 10.0°F deviation from 72°F baseline, critical 20.0°F
- `ambient_humidity_range`: warn 15.0% deviation from 45% baseline, critical 30.0%
- `delta_e_avg`: warn 1.5, critical 3.0

Note: `nozzle_health`, `press_pressure_drift`, and `ink_flow_variance` intentionally excluded — no hardware data source exists yet. Future migrations will add these when sensor drivers are integrated.

## FSMA Integration

**Modified file: `src/services/fsmaEngine.ts`**

Add optional `pmCtcEngine` to `FSMAEngineOptions`:
```typescript
pmCtcEngine?: PMCTCEngine;
```

After job completion or failure in `executeManufacturingJob()`, add:
```typescript
if (this.pmCtcEngine) {
  this.pmCtcEngine.processPostJobFeedback(sublimationJobId);
}
```

Guarded by `if (this.pmCtcEngine)` — existing FSMA tests continue to pass without PM-CTC injected.

## Testing Strategy

**`tests/services/nodeHealthMonitor.test.ts`** (~8 tests):
1. Health score with known perfect metrics → score near 100
2. Health score degrades with poor pass rate
3. Threshold check: below warn → no alert
4. Threshold check: between warn and critical → warning alert
5. Threshold check: above critical → critical alert
6. Seed data: default thresholds exist
7. Health history stores and retrieves snapshots
8. Health score 0 for worst-case metrics

**`tests/services/maintenanceScheduler.test.ts`** (~7 tests):
1. Schedule maintenance creates record
2. State machine: scheduled → in_progress → completed
3. State machine: scheduled → cancelled
4. Invalid transition throws
5. getPendingMaintenance filters by device
6. isNodeProductionReady: true when healthy
7. isNodeProductionReady: false when critical maintenance pending

**`tests/services/continuousThermalCalibration.test.ts`** (~6 tests):
1. processJobFeedback updates profile when criteria met
2. shouldUpdateProfile: false when ΔE < 0.5
3. shouldUpdateProfile: false when < 3 jobs since last update
4. applyIncrementalCorrection increments version
5. Profile drift trend returns recent ΔE values
6. Environmental impact returns correlation data

**`tests/services/pmCtcEngine.test.ts`** (~5 tests):
1. runNodeHealthCheck returns score + alerts
2. processPostJobFeedback triggers CTC update
3. getNodeStatus returns combined view
4. FSMA integration: pmCtcEngine called after job
5. FSMA without pmCtcEngine still works

**Total: ~26 new Phase 4 tests**

## Files Created

| File | Purpose |
|------|---------|
| `db/migrations/403_efos_pm_ctc.sql` | 3 tables (thresholds, maintenance, snapshots) + seed data |
| `src/services/nodeHealthMonitor.ts` | Health scoring + threshold checking |
| `src/services/maintenanceScheduler.ts` | Maintenance scheduling + production readiness |
| `src/services/continuousThermalCalibration.ts` | CTC feedback loop + profile updates |
| `src/services/pmCtcEngine.ts` | Top-level PM-CTC orchestrator |
| `tests/services/nodeHealthMonitor.test.ts` | Health monitor tests (~8) |
| `tests/services/maintenanceScheduler.test.ts` | Maintenance tests (~7) |
| `tests/services/continuousThermalCalibration.test.ts` | CTC tests (~6) |
| `tests/services/pmCtcEngine.test.ts` | Orchestrator + FSMA integration tests (~5) |

## Files Modified

| File | Change |
|------|--------|
| `src/services/fsmaEngine.ts` | Add optional `pmCtcEngine` to constructor options + call `processPostJobFeedback()` after job completion/failure |

## What Phase 4 Does NOT Include

- GSO-IO global orchestration (Phase 5)
- ML-based anomaly detection (future — threshold table is the extension point)
- Real hardware sensor drivers (stubs from Phase 3)
- Frontend dashboards (deferred)
