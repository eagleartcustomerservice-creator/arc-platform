# EFOS Phase 2 — STCC Engine + Spectral Ink Density Control Design

**Date:** 2026-03-13
**Scope:** Backend only (frontend deferred)
**Depends on:** Phase 1 sublimation device layer (complete)

## Objective

Replace the `applyThermalCompensation()` passthrough in `SublimationPipelineService` with a production-grade thermal color compensation engine, add a closed-loop calibration workflow, and implement spectral ink density control with per-channel limiting and shadow compression.

## Context

Phase 1 established the sublimation device layer: device profiles, materials, press profiles, pipeline branching, mirror transform, production state machine, and driver adapter. The thermal compensation method is currently a passthrough stub. The `enforceInkLimit()` method only does proportional total ink scaling.

Phase 2 delivers three capabilities:
1. **STCC Engine** — per-pixel LAB-based thermal shift compensation using empirical press profile values
2. **Calibration Workflow** — closed-loop: generate chart → print → spectrophotometer scan → ΔE analysis → auto-update thermal profiles
3. **SIDC** — per-channel ink limiting, shadow compression, and total ink enforcement

### Existing Infrastructure Leveraged

- `efos_sublimation_press_profiles` — already has `thermal_shift_r/g/b`, `gamma_correction`, `saturation_boost`, `thermal_profile_version`
- `SublimationPipelineService` — passthrough stub ready for replacement
- `SublimationDriverAdapter.enforceInkLimit()` — basic total ink scaling (SIDC enhances this)
- `CalibrationSolver.ts` (frontend) — has simplified ΔE approximation (CIE94-like, NOT full CIEDE2000); backend implementation must be written from CIE 142-2001 standard
- `src/cms/kernel/` — existing LUT builders, proof render, linearization, primary matrices

### Schema Conventions

Same as Phase 1:
- **PKs:** `TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16))))`
- **Timestamps:** `DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))`
- **Booleans:** `INTEGER NOT NULL DEFAULT N CHECK(col IN (0, 1))`
- **CHECK constraints:** Explicit `CHECK(col IN ('val1','val2',...))` syntax
- **Audit:** All config tables include `created_by TEXT` and `description TEXT`

## Module 1 — Color Science Utilities

**New file: `src/cms/kernel/colorScience.ts`**

Pure math library for color space conversions and ΔE calculation. No DB, no state. Placed alongside existing CMS kernel modules.

### Exports

| Function | Signature | Purpose |
|----------|-----------|---------|
| `srgbToLinear` | `(v: number) → number` | sRGB gamma decode |
| `linearToSrgb` | `(v: number) → number` | sRGB gamma encode |
| `rgbToXyz` | `(r, g, b) → [x, y, z]` | Linear RGB → CIE XYZ (D50) |
| `xyzToLab` | `(x, y, z) → LABColor` | CIE XYZ → CIELAB |
| `labToXyz` | `(L, a, b) → [x, y, z]` | CIELAB → CIE XYZ |
| `xyzToRgb` | `(x, y, z) → [r, g, b]` | CIE XYZ → Linear RGB |
| `rgbToLab` | `(r, g, b) → LABColor` | Convenience: sRGB → LAB |
| `labToRgb` | `(L, a, b) → [r, g, b]` | Convenience: LAB → sRGB |
| `deltaE2000` | `(lab1, lab2) → number` | Full CIEDE2000 with SL/SC/SH weighting |
| `clamp01` | `(v: number) → number` | Clamp to [0, 1] |

### Key Decisions

- D50 illuminant (print standard, matches ICC profiles). Note: frontend `CalibrationSolver.ts` uses D65 — backend is authoritative for calibration, frontend is approximate preview
- Full CIEDE2000 implemented per CIE 142-2001 (Sharma, Wu, Dalal 2005) with proper C' chroma adjustment, h' hue angle, RT rotation term for blue region, and SL/SC/SH weighting. NOT a port of the simplified approximation in `CalibrationSolver.ts`. Validated against the 34 published reference pairs from Sharma et al.
- All functions operate on normalized [0, 1] float values for RGB, standard ranges for LAB (L: 0-100, a/b: -128 to +127)
- Pure functions — this is a math library

## Module 2 — STCC Engine Service

**New file: `src/services/stccEngine.ts`**

Core thermal compensation engine with calibration workflow.

### Thermal Compensation Algorithm

For each pixel in the raster buffer:
1. sRGB → linear RGB via `srgbToLinear()` per channel
2. Apply gamma correction in linear RGB space: `channel = channel^(1/gamma_correction)` (only if gamma ≠ 1.0). Gamma is applied here because it operates on radiometric intensity — applying it in LAB space would distort the perceptually uniform L* scale.
3. Linear RGB → LAB via `rgbToLab()`
4. Apply thermal shifts from press profile:
   - `L += thermal_shift_b` (B channel maps to luminance)
   - `a += thermal_shift_r` (R channel maps to a* red-green axis)
   - `b += thermal_shift_g` (G channel maps to b* yellow-blue axis)
5. Apply saturation boost: scale `a` and `b` by `(1 + saturation_boost)` (only if boost ≠ 0)
6. LAB → linear RGB → sRGB via `labToRgb()`
7. Clamp to [0, 1]

### Methods

| Method | Purpose |
|--------|---------|
| `applyThermalCompensation(buffer, width, height, pressProfile)` | Per-pixel LAB thermal shift — replaces passthrough |
| `generateCalibrationTarget(gridSize)` | Generate array of LAB target patches (gridSize³ count) |
| `renderCalibrationChart(patches, patchSizePx)` | Render chart to TIFF buffer via Sharp |
| `importScanMeasurements(sessionId, measurements)` | Store measured LAB values per patch |
| `analyzeCalibration(sessionId)` | Compute per-patch CIEDE2000 ΔE, avg/max, drift vector |
| `autoUpdateProfile(sessionId, pressProfileId)` | Apply 0.5× weighted drift correction, increment version |
| `createCalibrationSession(deviceProfileId, materialId, pressProfileId, gridSize)` | Insert session record |
| `advanceCalibrationState(sessionId, nextState)` | State machine for calibration workflow |
| `getCalibrationHistory(materialId, limit?)` | Query past sessions with ΔE trends |

### Calibration State Machine

```
pending_print → pending_scan → analyzing → completed
                                         → failed
```

`CALIBRATION_STATE_TRANSITIONS`:
- `pending_print`: [`pending_scan`, `failed`]
- `pending_scan`: [`analyzing`, `failed`]
- `analyzing`: [`completed`, `failed`]
- `completed`: []
- `failed`: [`pending_print`] (retry)

### Auto-Profile Update Algorithm

From calibration analysis:
1. Compute average drift per channel across all patches:
   - `driftL = avg(measured_L - target_L)`
   - `driftA = avg(measured_a - target_a)`
   - `driftB = avg(measured_b - target_b)`
2. Apply weighted correction (0.5× gain to prevent overcorrection):
   - `thermal_shift_r -= driftA * 0.5`
   - `thermal_shift_g -= driftB * 0.5`
   - `thermal_shift_b -= driftL * 0.5`
3. Increment `thermal_profile_version`
4. Persist to `efos_sublimation_press_profiles`

After 3-5 calibration cycles, system converges to ΔE < 2 (gallery-grade).

## Module 3 — Spectral Ink Density Service

**New file: `src/services/spectralInkDensityService.ts`**

Per-channel ink limiting, shadow compression, and total ink enforcement.

### Processing Order (critical)

```
Per-channel limits → Shadow compression → Total ink enforcement
```

Shadow compression before total ink enforcement: compressing shadows reduces total ink, meaning fewer pixels need proportional scaling.

### Methods

| Method | Purpose |
|--------|---------|
| `applyInkDensityControl(buffer, width, height, inkProfile)` | Full pipeline per pixel |
| `limitChannels(cmyk, inkProfile)` | Clamp each CMYK channel to its max |
| `compressShadows(cmyk, threshold, compression)` | Compress values above threshold by factor |
| `enforceTotalInk(cmyk, maxTotalInk)` | Proportional scaling if total exceeds max |
| `rgbToCmyk(r, g, b)` | Simplified subtractive conversion (C=1-R, M=1-G, Y=1-B, K=min). NOT a color-managed ICC separation — used solely for ink density analysis and limiting. Real ICC separation happens upstream in CMS. |
| `cmykToRgb(c, m, y, k)` | Inverse conversion |
| `resolveInkProfile(materialId, deviceProfileId?)` | Lookup active ink density profile from DB |

### Shadow Compression Algorithm

```
if value > threshold:
    excess = value - threshold
    value = threshold + excess * compression
```

Example: value=0.9, threshold=0.7, compression=0.85
→ excess=0.2, result=0.7 + 0.2×0.85 = 0.87 (reduced from 0.9)

## Data Model

### New Tables (migration `401_efos_stcc.sql`)

#### `efos_calibration_sessions`

| Column | Type | Notes |
|--------|------|-------|
| `session_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `device_profile_id` | TEXT NOT NULL | FK → `efos_sublimation_device_profiles` |
| `material_id` | TEXT NOT NULL | FK → `efos_sublimation_materials` |
| `press_profile_id` | TEXT NOT NULL | FK → `efos_sublimation_press_profiles` |
| `grid_size` | INTEGER NOT NULL CHECK IN `(5, 7, 9)` | Cube root of patch count |
| `patch_count` | INTEGER NOT NULL | grid_size³ |
| `avg_delta_e` | REAL | Computed after analysis |
| `max_delta_e` | REAL | |
| `profile_version_before` | INTEGER | Thermal profile version at session start |
| `profile_version_after` | INTEGER | After auto-update (null if not applied) |
| `status` | TEXT NOT NULL DEFAULT 'pending_print' CHECK IN `('pending_print','pending_scan','analyzing','completed','failed')` | |
| `error_message` | TEXT | |
| `description` | TEXT | |
| `created_by` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_cal_sessions_status(status)`, `idx_efos_cal_sessions_material(material_id)`

#### `efos_calibration_patches`

| Column | Type | Notes |
|--------|------|-------|
| `patch_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `session_id` | TEXT NOT NULL | FK → `efos_calibration_sessions(session_id)` |
| `patch_index` | INTEGER NOT NULL | 0-based position in grid |
| `target_L` | REAL NOT NULL | Target CIELAB L* |
| `target_a` | REAL NOT NULL | Target CIELAB a* |
| `target_b` | REAL NOT NULL | Target CIELAB b* |
| `measured_L` | REAL | Null until scan imported |
| `measured_a` | REAL | |
| `measured_b` | REAL | |
| `delta_e` | REAL | Computed CIEDE2000 |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_cal_patches_session(session_id)`, `idx_efos_cal_patches_delta(delta_e)`
Unique constraint: `(session_id, patch_index)` — prevents duplicate patches per session

#### `efos_ink_density_profiles`

| Column | Type | Notes |
|--------|------|-------|
| `ink_profile_id` | TEXT PK DEFAULT `lower(hex(randomblob(16)))` | |
| `material_id` | TEXT NOT NULL | FK → `efos_sublimation_materials(material_id)` |
| `device_profile_id` | TEXT | FK → `efos_sublimation_device_profiles` (null = all printers) |
| `cyan_limit` | REAL NOT NULL DEFAULT 0.92 | |
| `magenta_limit` | REAL NOT NULL DEFAULT 0.94 | |
| `yellow_limit` | REAL NOT NULL DEFAULT 0.90 | |
| `black_limit` | REAL NOT NULL DEFAULT 0.88 | |
| `total_ink_limit` | REAL NOT NULL DEFAULT 2.60 | Max CMYK sum (260%) |
| `shadow_threshold` | REAL NOT NULL DEFAULT 0.70 | |
| `shadow_compression` | REAL NOT NULL DEFAULT 0.85 | |
| `status` | TEXT NOT NULL DEFAULT 'active' CHECK IN `('active','deprecated')` | |
| `description` | TEXT | |
| `created_by` | TEXT | |
| `created_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |
| `updated_at` | TEXT NOT NULL DEFAULT `strftime(...)` | |

Indexes: `idx_efos_ink_density_status(status)`, `idx_efos_ink_density_material(material_id)`
Unique constraint: `(material_id, device_profile_id) WHERE status = 'active'` — one active profile per material+device combo

### Seed Data

4 ink density profiles (one per ChromaLuxe material, referencing Phase 1 seed IDs):
- `sub_mat_gloss_white` / `sub_mat_matte_white`: C:0.92, M:0.94, Y:0.90, K:0.88, total:2.60, shadow:0.70/0.85
- `sub_mat_clear_alum` / `sub_mat_brushed_alum`: C:0.88, M:0.90, Y:0.86, K:0.84, total:2.40, shadow:0.70/0.80 (lower limits for metal show-through)

Ink profile IDs: `sub_ink_gloss_white`, `sub_ink_matte_white`, `sub_ink_clear_alum`, `sub_ink_brushed_alum`

## Pipeline Integration

**Modified file: `src/services/sublimationPipelineService.ts`**

**Breaking change from Phase 1:** The passthrough method `SublimationPipelineService.applyThermalCompensation(buffer, pressProfile)` is **deleted entirely** — not replaced. Thermal compensation is now delegated to `STCCEngine.applyThermalCompensation(buffer, width, height, pressProfile)` which lives on the separate `STCCEngine` service. The new `processSublimationBuffer()` orchestrator coordinates the delegation. Any Phase 1 tests that called the passthrough directly must be updated to use the orchestrator or `STCCEngine` directly.

Add orchestrator method:

```
processSublimationBuffer(buffer, width, height, pressProfile, inkProfile):
  buffer = stccEngine.applyThermalCompensation(buffer, width, height, pressProfile)
  buffer = spectralInkDensity.applyInkDensityControl(buffer, width, height, inkProfile)
  buffer = this.applyMirrorTransform(buffer, width, height)  // existing
  return buffer
```

Constructor accepts optional `STCCEngine` and `SpectralInkDensityService` (DI for testability).

## Type System

**New file: `src/types/stccEngine.ts`**

| Export | Purpose |
|--------|---------|
| `LABColor` | `{ L: number; a: number; b: number }` |
| `CalibrationPatch` | `{ patchIndex, targetLab, measuredLab?, deltaE? }` |
| `CalibrationSession` | DB row interface |
| `CalibrationSessionStatus` | `'pending_print' \| 'pending_scan' \| 'analyzing' \| 'completed' \| 'failed'` |
| `CalibrationReport` | `{ avgDeltaE, maxDeltaE, patchCount, passCount, failCount, driftVector, patches }` |
| `DriftVector` | `{ driftL: number; driftA: number; driftB: number }` |
| `InkDensityProfile` | DB row interface |
| `CALIBRATION_STATE_TRANSITIONS` | Valid state transition map |

## Testing Strategy

**`tests/cms/colorScience.test.ts`** (~12 tests):
1. sRGB→linear→sRGB roundtrip (< 0.001 error)
2. RGB→LAB→RGB roundtrip (< 0.01 error)
3. Known LAB values for pure R/G/B/white/black
4. CIEDE2000: identical colors = 0
5. CIEDE2000: validated against Sharma, Wu, Dalal (2005) 34 published reference pairs with expected ΔE values
6. CIEDE2000: perceptually different colors > 2.0
7. D50 illuminant white point verification
8. Clamp01 edge cases

**`tests/services/stccEngine.test.ts`** (~18 tests):
1. Thermal compensation with known profile shifts pixel values correctly
2. Thermal compensation with zero shifts = passthrough (buffer unchanged)
3. Thermal compensation preserves buffer dimensions
4. Gamma correction applied when gamma ≠ 1.0
5. Saturation boost scales a/b channels
6. Calibration target: grid 5 = 125 patches
7. Calibration target: grid 9 = 729 patches
8. Calibration target: patches span full LAB gamut
9. Scan analysis: computes per-patch CIEDE2000
10. Scan analysis: avg/max ΔE in report
11. Scan analysis: drift vector computed correctly
12. Auto-profile update: 0.5× weighted correction applied
13. Auto-profile update: thermal_profile_version incremented
14. Auto-profile update: avg ΔE < 2 after correction on known drift
15. Calibration session CRUD
16. Calibration state machine: valid transitions
17. Calibration state machine: invalid transitions throw
18. Calibration history query

**`tests/services/spectralInkDensity.test.ts`** (~12 tests):
1. Per-channel limiting: values above limit clamped
2. Per-channel limiting: values below limit pass through
3. Shadow compression: values above threshold compressed
4. Shadow compression: values at/below threshold untouched
5. Total ink enforcement: over-limit scaled proportionally
6. Total ink enforcement: under-limit passes through
7. Full pipeline order: channel limits → shadow → total ink
8. RGB→CMYK→RGB consistency
9. Seed data: 4 ink density profiles exist after migration
10. Edge cases: all-zero CMYK values
11. Edge cases: all-max CMYK values
12. Resolve ink profile by material ID

**`tests/services/sublimationPipelineIntegration.test.ts`** (~5 tests):
1. `processSublimationBuffer()` calls STCC → SIDC → mirror in correct order
2. Pipeline with zero thermal shifts + default ink profile = near-identity (only mirror applied)
3. Pipeline with known thermal shifts produces expected LAB-shifted output
4. Phase 1 passthrough method is removed (calling it throws)
5. DI: pipeline works with injected STCC + SIDC instances

**Pass/fail threshold:** `CalibrationReport` uses configurable `passDeltaEThreshold` (default: 2.0) — not hardcoded

## Files Created

| File | Purpose |
|------|---------|
| `db/migrations/401_efos_stcc.sql` | 3 tables + seed data |
| `src/cms/kernel/colorScience.ts` | LAB conversions + CIEDE2000 |
| `src/types/stccEngine.ts` | STCC + calibration + ink density types |
| `src/services/stccEngine.ts` | Thermal compensation + calibration workflow |
| `src/services/spectralInkDensityService.ts` | Per-channel ink control + shadow compression |
| `tests/cms/colorScience.test.ts` | Color science tests (~12) |
| `tests/services/stccEngine.test.ts` | STCC engine tests (~18) |
| `tests/services/spectralInkDensity.test.ts` | Ink density tests (~12) |

## Files Modified

| File | Change |
|------|--------|
| `src/services/sublimationPipelineService.ts` | Remove passthrough, add `processSublimationBuffer()` orchestrator, DI for STCC + SIDC |

## What Phase 2 Does NOT Include

- Dot physics diffusion engine (Phase 2+)
- Multi-resolution raster engine (Phase 2+)
- Adaptive halftone engine (Phase 2+)
- Predictive sublimation simulation (Phase 2+)
- AI print optimization (Phase 3+)
- Distributed RIP processing (Phase 3+)
- PrintChain verification / watermark embedding (Phase 3+)
- Frontend UI updates (deferred)
