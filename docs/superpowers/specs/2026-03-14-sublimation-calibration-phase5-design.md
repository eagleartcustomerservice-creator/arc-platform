# Sublimation Calibration UI — Design Spec

**Date:** 2026-03-14
**Scope:** Guided STCC calibration workflow UI for the Eagle Production portal
**Status:** Draft
**Series:** Sublimation RIP (Phase 5 of 5 — final phase)

---

## Overview

Add a guided calibration page at `/sublimation/calibration` in the Eagle Production portal. The 3-screen wizard walks operators through closed-loop color calibration: set up & print a color chart → scan with spectrophotometer & upload measurements → review ΔE results via heatmap and apply thermal profile correction.

Designed to be understandable by non-specialists. Every screen includes visual instructions, helper text, and no assumed color science knowledge.

**Backend already built:** `STCCEngine` with `createCalibrationSession()`, `importScanMeasurements()`, `analyzeCalibration()`, `autoUpdateProfile()`. Tables: `efos_calibration_sessions`, `efos_calibration_patches`.

---

## Three-Screen Guided Workflow

### Screen 1: "Set Up & Print"

**Step indicator at top:** `● Set Up & Print → ○ Scan & Upload → ○ Results`

**Content:**

1. **Select material** — dropdown of active sublimation materials from `efos_sublimation_materials`. Helper text: "Choose the material you want to calibrate. Each material has its own thermal profile."

2. **Select grid size** — 3 visual cards:

| Card | Grid | Patches | Scan Time | Label |
|------|------|---------|-----------|-------|
| Standard | 5×5×5 | 125 | ~15 min | "Recommended for routine checks" |
| Detailed | 7×7×7 | 343 | ~40 min | "Best for initial calibration" |
| Precision | 9×9×9 | 729 | ~90 min | "Maximum accuracy for critical work" |

3. **Create Session** button → calls API → session created with `pending_print` status

4. **Chart preview** — the generated color patch grid displayed visually + **Download Chart** button (print-ready file)

5. **Print instructions** — guided checklist with icons:
   - "Load the calibration transfer paper into your Epson sublimation printer"
   - "Print the chart at 360 DPI with no color management (printer manages colors)"
   - "Press the printed chart onto a blank substrate using the material's standard press profile"
   - "Allow the pressed chart to cool completely before scanning"

6. **Mark as Printed** button → advances session to `pending_scan` → unlocks Screen 2

### Screen 2: "Scan & Upload"

**Step indicator:** `✓ Set Up & Print → ● Scan & Upload → ○ Results`

**Content:**

1. **Scan instructions** — visual diagram:
   - "Place your spectrophotometer at patch #1 (top-left corner)"
   - "Scan all patches in order, row by row, left to right"
   - "Export measurements as CSV or CGATS (.txt) format"
   - Sample file format shown in a code block (3 columns: L, a, b)

2. **File upload zone** — drag-and-drop area accepting `.csv` and `.txt` files. Shows accepted formats and file size limit (5MB).

3. **Visual verification** — after upload, shows 8-12 sample patches in a grid:
   - Each sample: target color swatch | measured color swatch | ΔE value
   - Green check if ΔE < 2.0, yellow warning if 2.0-4.0, red X if > 4.0
   - Helper text: "Does this look correct? If the measured colors look wildly different from the targets, your scan may need to be redone."

4. **Confirm & Analyze** button → calls import + analyze APIs → advances to `analyzing` then `completed`

### Screen 3: "Results & Apply"

**Step indicator:** `✓ Set Up & Print → ✓ Scan & Upload → ● Results`

#### Summary (always visible)

- **Large ΔE score** — "Average ΔE: 1.4" with color-coded badge:
  - Green: < 2.0 "Excellent — within professional tolerance"
  - Yellow: 2.0-3.0 "Acceptable — minor drift detected"
  - Red: > 3.0 "Needs correction — significant color shift"
- **Max ΔE** value
- **Pass/fail ratio** — "118/125 patches within tolerance (ΔE < 2.0)"
- **Drift summary** — plain English: "Colors are shifting slightly warm (+R) and cool (-G)"
- **Correction preview** — current thermal shifts vs recommended new shifts in a before/after comparison

#### ΔE Heatmap (always visible)

- Color patch grid matching the calibration chart layout (5×5, 7×7, or 9×9 per layer)
- Each cell colored: green (<1.0) → yellow-green (1.0-2.0) → yellow (2.0-3.0) → orange (3.0-4.0) → red (>4.0)
- Hover tooltip per patch: "Patch #42 — Target: L=65.2 a=12.1 b=-8.3 | Measured: L=64.8 a=12.5 b=-8.0 | ΔE: 0.7"
- Visual legend bar below the heatmap

#### Detailed Analysis (collapsible, default collapsed)

**"Show Detailed Analysis" toggle expands:**

- **Drift vector diagram** — arrow visualization showing the direction and magnitude of thermal drift in LAB space. R/G/B shift shown as colored arrows. Helper text: "The arrows show which direction your colors are drifting. The correction will compensate in the opposite direction."
- **Scatter plots** — three small charts (target L vs measured L, target a vs measured a, target b vs measured b). Perfect calibration = points on the diagonal line. Drift shows as systematic offset.
- **Per-patch data table** — sortable columns: patch index, target L/a/b, measured L/a/b, ΔE, pass/fail. Filterable: show all / failures only / worst 10%.

#### Action Buttons

- **Apply Correction** (primary, orange) — updates `thermal_shift_r/g/b` at 0.5× weighted gain via `autoUpdateProfile()`. Shows before/after values in a confirmation dialog: "This will update the thermal profile for ChromaLuxe Gloss White. Current shifts: R+0.3, G-0.1, B+0.2 → New shifts: R+0.28, G-0.08, B+0.19. Continue?"
- **Save Without Applying** (secondary) — saves session as `completed` without modifying the profile. For review later.
- **Discard** (destructive, red text) — deletes the session with confirmation dialog.

---

## Calibration History

Below the wizard (or accessible via a tab), a **session history table** showing past calibration sessions:

| Column | Content |
|--------|---------|
| Date | Session creation timestamp |
| Material | Substrate name |
| Grid | 5×5×5 / 7×7×7 / 9×9×9 |
| Avg ΔE | Overall average |
| Max ΔE | Worst patch |
| Status | completed / applied / discarded |
| Result | pass / fail badge |
| Action | View details (reopens Screen 3 in read-only) |

Shows last 20 sessions. Helps operators track calibration drift over time.

---

## Backend API

### New Route File: `src/routes/eagleCalibration.ts`

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/eagle/sublimation/calibration/sessions` | List sessions with summary stats |
| `POST` | `/eagle/sublimation/calibration/sessions` | Create session (material_id, grid_size) |
| `GET` | `/eagle/sublimation/calibration/sessions/:id` | Full session detail + patches + analysis |
| `POST` | `/eagle/sublimation/calibration/sessions/:id/chart` | Generate chart image file |
| `POST` | `/eagle/sublimation/calibration/sessions/:id/printed` | Mark as printed → advance status |
| `POST` | `/eagle/sublimation/calibration/sessions/:id/import` | Upload CSV/CGATS → import LAB measurements |
| `POST` | `/eagle/sublimation/calibration/sessions/:id/analyze` | Run CIEDE2000 analysis |
| `POST` | `/eagle/sublimation/calibration/sessions/:id/apply` | Apply 0.5× correction to thermal profile |

All endpoints wrap existing `STCCEngine` methods. No new business logic — just HTTP wiring + file handling for the CSV upload.

### CSV/CGATS Parser

The import endpoint parses the uploaded file:
- **CSV format:** header row `L,a,b` followed by one row per patch in scan order
- **CGATS format:** standard CGATS.17 text format with `BEGIN_DATA` / `END_DATA` blocks
- Validates: correct patch count (must match grid_size³), all values numeric, L in [0,100], a/b in [-128,127]
- Returns validation errors if file is malformed

---

## Files

### New Files (11)

| File | Purpose |
|------|---------|
| `src/routes/eagleCalibration.ts` | 8 calibration API endpoints |
| `web/eagle-portal/app/sublimation/calibration/page.tsx` | Calibration page with wizard |
| `web/eagle-portal/app/sublimation/calibration/loading.tsx` | Loading skeleton |
| `web/eagle-portal/components/calibration/CalibrationWizard.tsx` | Step indicator + screen switching |
| `web/eagle-portal/components/calibration/SetupScreen.tsx` | Screen 1: material + grid + print instructions |
| `web/eagle-portal/components/calibration/ScanScreen.tsx` | Screen 2: upload + visual verification |
| `web/eagle-portal/components/calibration/ResultsScreen.tsx` | Screen 3: summary + heatmap + actions |
| `web/eagle-portal/components/calibration/DeltaEHeatmap.tsx` | Color patch grid heatmap with hover tooltips |
| `web/eagle-portal/components/calibration/DriftVector.tsx` | Arrow diagram for R/G/B shift visualization |
| `web/eagle-portal/components/calibration/PatchVerification.tsx` | Side-by-side target vs measured samples |
| `web/eagle-portal/hooks/useCalibrationSession.ts` | Multi-step workflow state management |

### Modified Files (2)

| File | Change |
|------|--------|
| `web/eagle-portal/components/EagleNav.tsx` | Add "Calibration" nav item under Production |
| `web/shared/lib/api-client.ts` | Add `eagleCalibration` namespace (8 methods) |

---

## What We're NOT Building

- No direct spectrophotometer USB/serial connection (file upload only)
- No automatic chart printing (operator prints manually)
- No 3D LAB color space visualization
- No multi-session comparison charts (track drift over time — future)
- No automatic scheduling of calibration reminders
- No calibration profiles for aqueous/solvent (sublimation only)

---

## Testing Strategy

**Backend:**
- Unit test: create session generates correct number of patches (125/343/729)
- Unit test: CSV parser handles valid/invalid files
- Unit test: CGATS parser extracts LAB values
- Unit test: analyze computes correct avg/max ΔE
- Unit test: apply updates thermal shifts at 0.5× gain

**Frontend:**
- Step indicator advances correctly through 3 screens
- Material dropdown populates from API
- Grid size cards are selectable with visual descriptions
- Chart preview displays after session creation
- CSV upload zone accepts files and shows progress
- Visual verification shows target vs measured patches with ΔE
- Heatmap renders correct colors for ΔE ranges
- Hover tooltip shows patch details
- Apply correction shows before/after confirmation
- Session history table loads and sorts
