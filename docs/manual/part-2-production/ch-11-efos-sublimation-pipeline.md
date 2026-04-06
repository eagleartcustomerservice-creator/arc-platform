---
chapter: 11
title: "EFOS Sublimation Pipeline"
part: "2 — Production"
cluster: "Production"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 11 — EFOS Sublimation Pipeline

**Part:** 2 — Production | **Cluster:** Production | **Last updated:** 2026-04-05

---

## 1. Overview

EFOS (Eagle Fulfillment Operating System) is the backend subsystem that manages the end-to-end sublimation print pipeline within the ARC platform. It is not a standalone portal — it is a set of backend services, database tables, and API routes that power the sublimation workflows in the Eagle Portal (port 3700).

EFOS handles five concerns:

1. **Material catalog** — substrate definitions with linked press profiles and ink density profiles
2. **Job creation** — creating `efos_print_jobs` + `efos_sublimation_jobs` record pairs with deterministic hashing
3. **Garment templates** — layout definitions for printable products (panels, zones, geometry)
4. **Transport profiles** — RIP configuration binding a printer model, media type, and DPI settings
5. **Colorimetric calibration** — a closed-loop calibration workflow using spectrophotometer measurements and ΔE76 analysis

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Print Technician** | Job creation, material lookup, template lookup | Via Eagle Portal `/sublimation/submit` |
| **Lab Manager / Color Technician** | Full — calibration sessions, profile application | Via Eagle Portal `/sublimation/calibration` and `/rip/transport` |
| **Backend Developer / API** | Direct REST API access | Routes under `/eagle/sublimation/*` and `/eagle/sublimation/calibration/*` |

No ARC capability checks are defined at the route level for most EFOS routes — they rely on network-level access control (internal only) and the Eagle Portal's shell auth.

---

## 3. Architecture

```
Backend (src/routes/)
  eagleSublimation.ts       — Material catalog, job creation, garment templates
  eagleCalibration.ts       — Colorimetric calibration sessions
  eagleProduction.ts        — Unified job monitor (ch-07)

DB tables
  efos_print_jobs           — All print jobs (aqueous + sublimation)
  efos_sublimation_jobs     — Sublimation-specific settings, linked to efos_print_jobs
  efos_sublimation_materials        — Material definitions
  efos_sublimation_press_profiles   — Press settings per material
  efos_ink_density_profiles         — Ink channel limits per material
  efos_garment_templates            — Product panel layouts
  efos_calibration_sessions         — Colorimetric calibration records
  efos_calibration_patches          — Per-patch LAB measurements

Frontend (web/eagle-portal/)
  app/sublimation/submit/   — Job submission form (ch-07)
  app/sublimation/calibration/ — Calibration workflow UI
  app/rip/transport/        — Transport profile management
  app/rip/[jobId]/          — RIP job detail (redirects to /print)
```

**API route map:**

| Route | Purpose |
|-------|---------|
| `GET /eagle/sublimation/materials` | All active materials with linked press profile + ink density profile |
| `POST /eagle/sublimation/jobs` | Create a sublimation job (print_job + sublimation_job records) |
| `GET /eagle/sublimation/templates` | All active garment templates (optional `?product_type=` filter) |
| `GET /eagle/sublimation/templates/:id` | Single garment template with panels and size chart |
| `GET /eagle/sublimation/calibration/sessions` | Last 20 calibration sessions |
| `POST /eagle/sublimation/calibration/sessions` | Create a new calibration session |
| `GET /eagle/sublimation/calibration/sessions/:id` | Single session detail with patches |
| `POST /eagle/sublimation/calibration/sessions/:id/chart` | Generate the LAB target chart |
| `POST /eagle/sublimation/calibration/sessions/:id/printed` | Mark chart as physically printed |
| `POST /eagle/sublimation/calibration/sessions/:id/import` | Import spectrophotometer CSV measurements |
| `POST /eagle/sublimation/calibration/sessions/:id/analyze` | Compute ΔE76 per patch and avg ΔE |
| `POST /eagle/sublimation/calibration/sessions/:id/apply` | Apply the correction profile to the material |

---

## 4. Interface Walkthrough

### Sublimation Calibration Page (`/sublimation/calibration`)

The calibration page exposes the complete EFOS calibration workflow:

**Session history table** — last 20 sessions with material name, grid size, avg ΔE, and status badge:

| Status | Badge Color | Meaning |
|--------|-------------|---------|
| `chart_generated` | Blue "Chart Ready" | LAB chart generated; ready to print |
| `printed` / `pending_scan` | Yellow "Pending Scan" | Chart printed; awaiting spectrophotometer scan |
| `analyzed` | Green "Analyzed" | Measurements analyzed; ΔE scores computed |
| `correction_applied` | Orange "Applied" | Correction profile applied to the material |

**CalibrationWizard** — a step-by-step wizard component (`components/calibration/CalibrationWizard.tsx`) that drives the operator through each session step. The session state is managed by `useCalibrationSession`.

### Transport Profiles Page (`/rip/transport`)

Manages EFOS transport profiles — RIP configurations that bind a printer model to a media type and DPI resolution. Each profile can be in one of four states:

| Status | Color |
|--------|-------|
| draft | Gray |
| active | Green |
| deprecated | Amber |
| revoked | Red |

Filter tabs: All, Draft, Active, Deprecated. Profiles can be tested via preflight checks (`api.efosRip.listTransportProfiles`, preflight results stored per-profile in the page state).

---

## 5. Key Workflows

### Workflow 1 — Submitting a Sublimation Job

Covered fully in Chapter 07 — Eagle Production. The `POST /eagle/sublimation/jobs` endpoint creates two linked records:

1. `efos_print_jobs` — core job metadata: source_file_path, input_sha256, job_spec_hash, dpi_x, dpi_y, width_px, height_px, engine_build_id, status
2. `efos_sublimation_jobs` — sublimation-specific settings: material_id, press_profile_id, device_profile_id (printer), mirror_applied, thermal_compensation_applied, production_state

Job dimensions are computed from physical dimensions and DPI: `width_px = round(panelWidthIn × dpiX)`. Valid DPI values are 300, 360, and 600; any other value is clamped to 300.

A SHA-256 **spec hash** is computed from the full job specification (source file path, material, press profile, printer, DPI, dimensions, fit mode, and timestamp). This provides a deterministic fingerprint for the job configuration.

### Workflow 2 — Colorimetric Calibration Session

The calibration workflow closes the color loop between what the material profile expects and what the press actually produces.

**Step 1 — Create session**

```http
POST /eagle/sublimation/calibration/sessions
Content-Type: application/json

{
  "materialId": "mat-uuid",
  "gridSize": 5
}
```

`gridSize` controls the density of the LAB test grid (default 5 → 5³ = 125 patches; use 3 for quick checks, 7 for high-precision calibration).

**Step 2 — Generate chart**

```http
POST /eagle/sublimation/calibration/sessions/:id/chart
```

Generates `gridSize³` evenly-spaced LAB target patches. Lightness (L) ranges 10–90; chroma (a, b) each range −50 to +50. The chart file path is returned in the response and should be printed on the target substrate.

**Step 3 — Print chart**

Take the generated chart file to the press. Print it using the target material, press profile, and ink limits — the same settings that will be used for production jobs.

**Step 4 — Mark printed**

```http
POST /eagle/sublimation/calibration/sessions/:id/printed
```

Sets session status to `pending_scan`.

**Step 5 — Scan with spectrophotometer**

Using a spectrophotometer, measure each printed patch and export the results as a CSV file with columns: L, a, b (one row per patch, in the same order as the target chart).

**Step 6 — Import CSV**

```http
POST /eagle/sublimation/calibration/sessions/:id/import
Content-Type: text/plain

L,a,b
50.2,12.3,-8.1
...
```

The CSV is parsed server-side. Non-numeric header rows are skipped automatically. Each measurement row is stored as an `efos_calibration_patches` record.

**Step 7 — Analyze**

```http
POST /eagle/sublimation/calibration/sessions/:id/analyze
```

For each patch, computes ΔE76 = √(ΔL² + Δa² + Δb²) between the target LAB and the measured LAB. Stores individual patch scores and computes avg_delta_e across all patches.

**ΔE76 quality thresholds:**

| avg ΔE | Assessment | Display |
|--------|------------|---------|
| < 2.0 | Excellent | Green |
| 2.0 – 3.0 | Acceptable | Yellow |
| ≥ 3.0 | Needs correction | Red |

**Step 8 — Apply correction**

```http
POST /eagle/sublimation/calibration/sessions/:id/apply
```

Locks the correction into the material's profile. Sets session status to `correction_applied`. After this step, new jobs submitted with this material will use the updated ICC adjustment.

### Workflow 3 — Reading a Material Profile

```http
GET /eagle/sublimation/materials
```

Returns all active materials, each with a nested `press_profile` and `ink_density` object:

**Material fields:**
- `material_id`, `material_name`, `material_mode`
- `transfer_paper`, `final_substrate`, `substrate_surface`
- `transfer_icc_profile_id`, `substrate_icc_profile_id`
- `dot_gain_factor`, `thermal_absorption`, `release_rate`

**Nested press_profile:**
- `press_temp_f` — heat press temperature in °F
- `press_time_seconds` — dwell time
- `pressure_setting` — pressure level
- `pre_press_temp_f` — pre-heat temperature
- `cooling_mode` — cooling method after press

**Nested ink_density:**
- Per-channel limits: `cyan_limit`, `magenta_limit`, `yellow_limit`, `black_limit`, `light_cyan_limit`, `light_magenta_limit`
- `total_ink_limit` — maximum combined ink coverage
- `shadow_threshold`, `shadow_compression` — shadow linearization controls

### Workflow 4 — Looking Up a Garment Template

```http
GET /eagle/sublimation/templates?product_type=garment
```

Returns active garment templates grouped by category and label. Each template includes:
- `template_id`, `garment_type`, `garment_label`, `category`, `product_type`
- `geometry_type` — flat, wrapped, or aop (all-over print)
- `print_area_width_in`, `print_area_height_in` — printable dimensions in inches
- `safe_zone_inset_in`, `bleed_in` — print safety margins
- `wrap_circumference_in` — for cylindrical products
- `panels` — parsed array of zone definitions (from `panels_json`)

For a single template with full size chart:

```http
GET /eagle/sublimation/templates/:id
```

Returns the same fields plus `size_chart` (parsed from `size_chart_json`) — a per-size mapping of panel dimensions.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| Valid DPI values | `src/routes/eagleSublimation.ts` (`validDpi`) | [300, 360, 600] | DPI values accepted for job creation; others are clamped to 300 |
| Default engine build ID | `POST /eagle/sublimation/jobs` | `eagle-sublimation-v1.0` | Stored in `efos_print_jobs.engine_build_id`; override via `engineBuildId` field |
| Calibration grid size | `POST /eagle/sublimation/calibration/sessions` (`gridSize`) | 5 (125 patches) | Controls calibration density. 3 = 27 patches (fast); 7 = 343 patches (precise) |
| ΔE76 L range | `eagleCalibration.ts` `generateGridPatches` | L: 10–90 | Range for generated test patch lightness values |
| ΔE76 a/b range | `eagleCalibration.ts` `generateGridPatches` | a, b: −50 to +50 | Range for generated test patch chroma values |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `400 MISSING_FIELDS: sourceFilePath, materialId, pressProfileId, and printerId are required` | Job creation request missing required fields | Include all four required fields in the POST body. |
| `400 MISSING_FIELDS: panelWidthIn, panelHeightIn, dpiX, and dpiY are required` | Job creation missing dimension or DPI fields | Provide physical dimensions in inches and DPI values in the job body. |
| `GET /eagle/sublimation/materials` returns empty array | No materials with `status='active'` in `efos_sublimation_materials` | Seed materials via the calibration admin or database migration. |
| `GET /eagle/sublimation/templates` returns empty array | No templates with `status='active'` in `efos_garment_templates` | Seed garment templates. See migration files in `db/migrations/`. |
| Calibration CSV import returns parse error | CSV has no numeric data rows | Ensure the spectrophotometer export is L,a,b format. The importer skips non-numeric header rows but fails if no valid data rows exist. |
| Calibration analyze returns `avg_delta_e: null` | No patches were imported before analyze was called | Import spectrophotometer measurements via `/import` before calling `/analyze`. |
| Press profile shows `null` on material | No `efos_sublimation_press_profiles` row with `status='active'` for this material_id | Add or activate a press profile for the material. |
| Ink density shows `null` on material | No `efos_ink_density_profiles` row with `status='active'` for this material_id | Add or activate an ink density profile for the material. |
| Transport profile page shows no profiles | `api.efosRip.listTransportProfiles()` returns empty | Seed transport profiles or confirm the route is registered in `src/server.ts`. |

---

## 8. Troubleshooting

**Problem:** Sublimation job created but does not appear in Production Monitor
**Check:** Was the job created in `efos_print_jobs`? Does the Production Monitor's technology filter include "sublimation"?
**Fix:** The Production Monitor at `/print` derives technology from the presence of an `efos_sublimation_jobs` row. Confirm the `POST /eagle/sublimation/jobs` call returned a 201 with both `job_id` and `sublimation_job_id`. If only `job_id` is returned, the sublimation record was not created — check the backend log for SQLite constraint errors.

---

**Problem:** ΔE76 scores are all very high (>5) on a known-good material
**Check:** Is the spectrophotometer measurement order matching the chart generation order?
**Fix:** The import assumes one measurement per row, in the same sequence as `generateGridPatches` (L outer loop → a middle → b inner). If the spectrophotometer exports in a different order, the patches will not match and ΔE will be artificially inflated. Re-export the measurement file in the correct order.

---

**Problem:** Calibration session stuck at `chart_generated` — cannot advance
**Check:** Was the `/printed` step called after physically printing the chart?
**Fix:** The workflow requires explicitly marking the chart as printed before the import step becomes available. Call `POST /eagle/sublimation/calibration/sessions/:id/printed` after printing.

---

**Problem:** Press profile not loading in sublimation submit form
**Check:** Does `GET /eagle/sublimation/materials` return a non-null `press_profile` for the selected material?
**Fix:** The sublimation submit form loads press profiles from the material object. If `press_profile` is null, no active press profile exists for that material. Add one in the database or select a different material that has an active press profile.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **EFOS** | Eagle Fulfillment Operating System — the backend subsystem managing the sublimation print pipeline. Not a portal; a set of routes, tables, and calibration services. |
| **efos_print_jobs** | The root job table for all print jobs (aqueous and sublimation). Contains source file path, DPI, pixel dimensions, spec hash, and status. |
| **efos_sublimation_jobs** | Sublimation-specific job record linked one-to-one with `efos_print_jobs`. Contains material_id, press_profile_id, device_profile_id, mirror and thermal compensation flags, and production_state. |
| **Material** | A substrate definition in `efos_sublimation_materials`. Defines the transfer paper, final substrate, surface type, ICC profiles, dot gain factor, thermal absorption, and release rate. |
| **Press profile** | Thermal press settings (`efos_sublimation_press_profiles`) for a specific material: temperature (°F), dwell time (seconds), pressure, pre-heat temperature, and cooling mode. |
| **Ink density profile** | Per-channel ink limits (`efos_ink_density_profiles`) for a material: C/M/Y/K/Lc/Lm limits, total ink limit, shadow threshold, and shadow compression. |
| **Garment template** | A product layout definition in `efos_garment_templates`. Contains panel zones, geometry type, print area dimensions, safe zone, bleed, and wrap circumference. |
| **Transport profile** | An EFOS RIP configuration binding a printer model, media key, and DPI resolution. Status: draft, active, deprecated, revoked. |
| **Spec hash** | A SHA-256 hash of the full job specification (source path, material, press profile, printer, DPI, dimensions, fit mode, timestamp). Stored in `efos_print_jobs.job_spec_hash` for deduplication. |
| **ΔE76** | The 1976 CIE color difference formula: ΔE76 = √(ΔL² + Δa² + Δb²). Measures the perceptual distance between a target LAB color and a measured LAB color. Used for calibration analysis. |
| **Calibration session** | A closed-loop colorimetric calibration run: generate chart → print → scan → import measurements → analyze ΔE → apply correction. Tracked in `efos_calibration_sessions`. |
| **Grid size** | The calibration chart density parameter. A grid size of N produces N³ test patches (e.g., 5 → 125 patches). |
| **avg ΔE** | The average ΔE76 across all patches in a calibration session. < 2.0 = excellent; 2.0–3.0 = acceptable; ≥ 3.0 = needs correction. |
| **STCC** | Sublimation Thermal Color Compensation — per-channel RGB delta corrections applied to pre-compensate for color shift during the heat transfer process. Stored in the material profile's stcc_delta fields. |
| **Mirror** | The mirror_applied flag on an `efos_sublimation_jobs` record. Required for dye-sub transfer paper printing — the design must be horizontally mirrored so it reads correctly after pressing. |
| **Thermal compensation** | The thermal_compensation_applied flag. When enabled, the RIP applies additional linearization to compensate for uneven heat distribution across the press platen. |
