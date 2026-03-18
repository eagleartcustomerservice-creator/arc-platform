# Sublimation RIP Phase 1: Job Submission — Design Spec

**Date:** 2026-03-14
**Scope:** Enterprise-grade sublimation job submission page in the Eagle Production portal for ChromaLux substrates
**Status:** Draft
**Series:** Sublimation RIP (Phase 1 of 5)

---

## Overview

Add a "Sublimation" page to the Eagle Production portal (`/sublimation/submit`) that provides a full sublimation RIP interface for ChromaLux aluminum panels. The page follows the same pattern as the existing print job page (`/print/submit`) but is tailored to the sublimation workflow: substrate/material selection, 6-channel ink density display, thermal compensation preview, mirror control, transfer paper setup, and dual preview (substrate surface vs transfer paper output).

**Backend already built:** `SublimationPipelineService`, `STCCEngine`, `SpectralInkDensityService`, `SublimationDriverAdapter`, `FSMAEngine`, 4 ChromaLux materials, 8-state production machine.

**This spec covers:** the frontend page + one small DB migration (6-channel ink density) + new API endpoints for sublimation materials/profiles.

---

## Page Structure

Two-column layout within the Eagle Production portal shell:

### Left Column
1. **TIFF Upload Zone** — drag-and-drop with embedded ICC auto-detection (same TIFF parser as print page)
2. **Dual Preview** — toggle between Substrate view and Transfer Paper view
3. **File Metadata** — filename, dimensions, DPI, ICC profile, bit depth, color space

### Right Column
1. **Substrate Picker** — tabbed category browser (ChromaLux / Fabric / Novelties) with rich material cards
2. **Print Setup** — panel size, transfer paper roll width, border/bleed, DPI, printer, quantity
3. **Sublimation Controls** — mirror toggle, STCC status, 6-channel ink density bars, press profile summary
4. **Submit Button**

---

## Substrate & Material Picker

### Category Tabs

Three tabs at the top of the substrate section:
- **ChromaLux** (active) — 4 material cards populated from DB
- **Fabric** — "Coming soon" placeholder
- **Novelties** — "Coming soon" placeholder

### Material Cards

Each card displays:

| Field | Source |
|-------|--------|
| Material swatch | CSS gradient simulating `substrate_surface` (gloss, matte, clear, brushed) |
| Name | `material_name` from `efos_sublimation_materials` |
| Finish | `substrate_surface` value |
| Press profile | `press_temp_f` °F / `press_time_seconds`s / `press_pressure` from `efos_sublimation_press_profiles` |
| Ink limit | `total_ink_limit` % from `efos_ink_density_profiles` |
| Dot gain | `dot_gain_factor` from `efos_sublimation_materials` |
| Thermal absorption | `thermal_absorption` (low/medium/high) |
| Release rate | `release_rate` |
| Transfer paper | `transfer_paper` (e.g., "TexPrintXP") |

### On Material Select

1. Press profile auto-loads → displayed read-only in press profile summary
2. Ink density limits auto-load → displayed as 6-channel visual bars
3. STCC thermal shifts auto-load → displayed in preview overlay
4. Panel sizes filter to sizes compatible with the substrate
5. ICC profiles auto-load (transfer + substrate)

### API Endpoint

**`GET /v1/eagle/sublimation/materials`**

Returns all active materials with their matched press profiles and ink density profiles in a single response:

```json
{
  "ok": true,
  "materials": [
    {
      "material_id": "...",
      "material_name": "ChromaLuxe Gloss White",
      "substrate_surface": "gloss_white",
      "dot_gain_factor": 1.05,
      "thermal_absorption": "high",
      "release_rate": 0.98,
      "transfer_paper": "TexPrintXP",
      "press_profile": {
        "press_temp_f": 400,
        "press_time_seconds": 70,
        "press_pressure": "medium",
        "cooling_time_seconds": 120,
        "thermal_shift_r": 0.3,
        "thermal_shift_g": -0.1,
        "thermal_shift_b": 0.2,
        "gamma_correction": 1.0,
        "saturation_boost": 0.0
      },
      "ink_density": {
        "cyan_limit": 0.92,
        "magenta_limit": 0.94,
        "yellow_limit": 0.90,
        "black_limit": 0.88,
        "light_cyan_limit": 0.85,
        "light_magenta_limit": 0.86,
        "total_ink_limit": 3.20,
        "shadow_threshold": 0.70,
        "shadow_compression": 0.85
      }
    }
  ]
}
```

Route added to `src/routes/eagleCustomer.ts` or a new `src/routes/eagleSublimation.ts`.

---

## Print Setup Controls

### Panel Sizes

Static catalog of ChromaLux panel sizes:

```
5×7, 8×10, 8×12, 11×14, 12×16, 16×20, 16×24, 18×24, 20×24, 20×30, 24×30, 24×36
Squares: 8×8, 12×12, 16×16, 20×20, 24×24
```

Auto-matched to uploaded image aspect ratio using the same `normalizedAspect` + diff scoring as the print page. Grouped by fit: Best Fit (<5% diff) / Slight Crop (<20%) / Needs Crop.

### Transfer Paper Controls

| Control | Options | Default |
|---------|---------|---------|
| Roll width | 17" / 24" / 36" / 44" / 64" | Auto-selected: smallest roll that fits panel + bleed |
| Border/bleed | 0.25" to 2.0" in 0.125" increments | 0.5" |
| DPI | 360 / 720 | 360 (or from TIFF metadata if embedded) |
| Printer | Dropdown filtered to `efos_sublimation_device_profiles` where `status='active'` | First active device |
| Quantity | 1-100 with +/- buttons | 1 |

### Auto-Configuration on Upload

1. TIFF metadata parsed (same parser as print page — dimensions, ICC, bit depth)
2. Orientation auto-detected from width > height
3. Panel size auto-matched to closest aspect ratio
4. DPI read from embedded TIFF metadata (default 360 if absent)
5. Roll width auto-selected based on panel size + bleed margins

---

## Dual Preview

### Substrate Preview (Default View)

- Image composited on a simulated ChromaLux surface
- Surface simulation via CSS gradient per `substrate_surface`:
  - `gloss_white`: bright reflective gradient with specular highlight
  - `matte_white`: soft diffuse gradient, no specular
  - `clear_aluminum`: semi-transparent image over metallic base
  - `brushed_aluminum`: directional grain texture via repeating gradient
- Overlay badge: panel dimensions, DPI, STCC status with ΔR/ΔG/ΔB values

### Transfer Paper Preview (Toggle)

- **Mirrored** image on white paper background
- Bleed margins visualized as dashed lines around the image area
- "MIRRORED" text overlay so operator knows this is the flipped output
- Roll width boundary shown if image doesn't fill the full roll

### Toggle Mechanism

Two tab buttons above the preview: "Substrate" (default) and "Transfer Paper". Client-side toggle, no re-fetch. The mirror transform is applied via CSS `transform: scaleX(-1)` for preview purposes only (actual mirroring happens in the backend pipeline).

---

## Sublimation Controls

### Mirror Toggle

- Checkbox, auto-ON when selected material has `mirror_required = 1`
- Operator can override (uncheck) for edge cases
- Changing this updates the transfer paper preview in real-time (CSS flip)
- State sent in job submission payload

### STCC Indicator

Read-only display:
- Status: "Active" (green) or "Inactive" (gray)
- Thermal shift values: ΔR, ΔG, ΔB from the press profile's `thermal_shift_r/g/b`
- Gamma correction value if ≠ 1.0
- Saturation boost value if ≠ 0.0

### Ink Density Bars

6 horizontal bars showing per-channel limits:

```
C  ████████████████████░░  92%
M  █████████████████████░  94%
Y  ████████████████████░░░ 90%
K  ███████████████████░░░░ 88%
Lc ██████████████████░░░░░ 85%
Lm ██████████████████░░░░░ 86%

Total ink: 320% · Shadow compression: 85%
```

Color-coded: C=cyan, M=magenta, Y=yellow, K=gray, Lc=light cyan, Lm=light magenta.

All values read-only from `efos_ink_density_profiles` for the selected material.

### Press Profile Summary

Read-only card:
- Temperature: `press_temp_f` °F
- Dwell time: `press_time_seconds` seconds
- Pressure: `press_pressure` (light/medium/heavy)
- Cooling: `cooling_time_seconds` seconds

---

## Job Submission

### Payload

```typescript
{
  // Image
  sourceFilePath: string;       // from upload response
  title: string;                // filename

  // Substrate
  materialId: string;           // selected material
  pressProfileId: string;       // auto-matched from material

  // Print setup
  panelWidthIn: number;
  panelHeightIn: number;
  rollWidthIn: number;
  borderSizeIn: number;
  dpiX: number;
  dpiY: number;
  printerId: string;            // device_profile_id
  quantity: number;

  // Sublimation options
  mirrorEnabled: boolean;
  thermalCompensation: boolean;  // always true if STCC has shifts

  // Fixed
  fitMode: 'fit';
  renderingIntent: 'relative_colorimetric';
  engineBuildId: 'eagle-sublimation-v1.0';
}
```

### API Endpoint

**`POST /v1/eagle/sublimation/jobs`**

1. Creates an `efos_print_jobs` record (base print job)
2. Creates an `efos_sublimation_jobs` record linked to it
3. Routes through `SublimationPipelineService.processSublimationBuffer()` for STCC + ink density processing
4. Enqueues via `SublimationDriverAdapter.enqueueSublimationJob()`
5. Returns `{ ok: true, job_id, sublimation_job_id }`

### Post-Submit

After successful submission, the page shows:
- Green success banner with job ID
- Link to view job in the production monitor
- "Submit Another" button to reset the form

---

## Database Migration

### Migration 402: 6-Channel Ink Density

Add `light_cyan_limit` and `light_magenta_limit` columns to `efos_ink_density_profiles`:

```sql
ALTER TABLE efos_ink_density_profiles ADD COLUMN light_cyan_limit REAL NOT NULL DEFAULT 0.85;
ALTER TABLE efos_ink_density_profiles ADD COLUMN light_magenta_limit REAL NOT NULL DEFAULT 0.86;

-- Update total_ink_limit default for 6-channel (was 2.60 for 4-channel)
-- Existing rows keep their values; new rows get 3.20
```

Update seed data to set appropriate Lc/Lm limits per material.

---

## Files

### New Files

| File | Purpose |
|------|---------|
| `web/eagle-portal/app/sublimation/submit/page.tsx` | Sublimation job submission page |
| `web/eagle-portal/app/sublimation/submit/loading.tsx` | Loading skeleton |
| `src/routes/eagleSublimation.ts` | API routes: `GET /materials`, `POST /jobs` |
| `db/migrations/402_efos_ink_6channel.sql` | Add Lc/Lm columns to ink density profiles |

### Modified Files

| File | Change |
|------|--------|
| `web/eagle-portal/components/EagleNav.tsx` | Add "Sublimation" nav item under Production |
| `src/server.ts` | Register eagleSublimation routes |
| `src/services/spectralInkDensityService.ts` | Support 6-channel ink limits |
| `src/types/stccEngine.ts` | Add `light_cyan_limit`, `light_magenta_limit` to `InkDensityProfile` |
| `web/shared/lib/api-client.ts` | Add `eagleSublimation` namespace with `listMaterials()` and `createJob()` |

---

## What We're NOT Building (Phase 1)

- No job queue / monitoring page (Phase 2)
- No calibration UI (Phase 3)
- No device/material management CRUD (Phase 4)
- No fabric or novelty substrates (future phases)
- No template system for novelties (Phase 5)
- No live printer telemetry polling (can add later)
- No color-managed preview (CSS simulation only, not ICC-accurate)
- No multi-image batch submission
- No operator-editable ink density or thermal shifts

---

## Testing Strategy

**Backend:**
- Unit test: `GET /v1/eagle/sublimation/materials` returns materials with press profiles and ink density
- Unit test: `POST /v1/eagle/sublimation/jobs` creates linked print + sublimation job records
- Unit test: 6-channel ink density limits are returned correctly after migration
- Unit test: `SpectralInkDensityService` handles Lc/Lm channels

**Frontend:**
- Material cards render all 4 ChromaLux finishes
- Selecting a material updates press profile, ink density, and STCC displays
- TIFF upload parses metadata and auto-configures panel size + DPI
- Dual preview toggles between substrate and transfer paper views
- Mirror toggle updates transfer paper preview
- Form validation prevents submission without required fields
- Successful submission shows job ID and success state
