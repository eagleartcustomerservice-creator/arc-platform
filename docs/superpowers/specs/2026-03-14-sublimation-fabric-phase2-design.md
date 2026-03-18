# Sublimation RIP Phase 2: Fabric Substrates — Design Spec

**Date:** 2026-03-14
**Scope:** Populate the Fabric tab in the sublimation RIP with three print modes (Cut Piece, Roll to Roll, AOP) for polyester substrates with 10 garment templates
**Status:** Draft
**Series:** Sublimation RIP (Phase 2 of 5)

---

## Overview

Activate the "Fabric" tab in the sublimation submit page with three sub-tabs for distinct fabric workflows: Cut Piece (garment panels with size chart), Roll to Roll (continuous yardage with tiling), and All-Over Print (seamless repeat patterns on garment silhouettes). Ships with polyester as the only fabric type and 10 garment templates covering tops, bottoms, activewear, and accessories.

**Builds on:** Phase 1 (ChromaLux submit page, sublimation API routes, 6-channel ink density, material/press profile infrastructure).

---

## Fabric Material

### Polyester Substrate

New seed row in `efos_sublimation_materials`:

| Field | Value |
|-------|-------|
| `material_name` | Polyester Fabric |
| `material_mode` | transfer_print |
| `transfer_paper` | TexPrintXP |
| `final_substrate` | 100% Polyester |
| `substrate_surface` | fabric_polyester |
| `dot_gain_factor` | 1.08 |
| `thermal_absorption` | medium |
| `release_rate` | 0.92 |

### Press Profile

| Field | Value |
|-------|-------|
| `press_temp_f` | 400 |
| `press_time_seconds` | 60 |
| `press_pressure` | medium |
| `cooling_time_seconds` | 90 |
| `thermal_shift_r` | 0.2 |
| `thermal_shift_g` | -0.05 |
| `thermal_shift_b` | 0.15 |

### 6-Channel Ink Density Profile

| Channel | Limit |
|---------|-------|
| Cyan | 0.90 |
| Magenta | 0.92 |
| Yellow | 0.88 |
| Black | 0.85 |
| Light Cyan | 0.82 |
| Light Magenta | 0.84 |
| Total Ink | 3.10 |
| Shadow Threshold | 0.65 |
| Shadow Compression | 0.80 |

---

## Garment Template System

### Database Table

```sql
CREATE TABLE efos_garment_templates (
  template_id TEXT PRIMARY KEY,
  garment_type TEXT NOT NULL,
  garment_label TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('tops', 'bottoms', 'activewear', 'accessories')),
  panels_json TEXT NOT NULL,
  size_chart_json TEXT NOT NULL,
  material_id TEXT REFERENCES efos_sublimation_materials(material_id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deprecated')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
```

### 10 Garment Templates

**Tops (4):**

| Type | Label | Panels |
|------|-------|--------|
| `t_shirt` | T-Shirt | front, back, left_sleeve, right_sleeve |
| `long_sleeve` | Long Sleeve Tee | front, back, left_sleeve, right_sleeve |
| `hoodie` | Hoodie | front, back, hood, left_sleeve, right_sleeve, kangaroo_pocket |
| `tank_top` | Tank Top | front, back |

**Bottoms (3):**

| Type | Label | Panels |
|------|-------|--------|
| `leggings` | Leggings | left_leg, right_leg, waistband |
| `shorts` | Shorts | front_left, front_right, back_left, back_right |
| `joggers` | Joggers | left_leg, right_leg, waistband, left_cuff, right_cuff |

**Activewear (1):**

| Type | Label | Panels |
|------|-------|--------|
| `sports_bra` | Sports Bra | front, back, left_strap, right_strap |

**Accessories (2):**

| Type | Label | Panels |
|------|-------|--------|
| `socks` | Socks | left_sock, right_sock |
| `tote_bag` | Tote Bag | front, back, gusset |

### Size Chart

Each template includes dimensions for 7 sizes (XS through 3XL) plus support for custom dimensions.

Example (T-Shirt, inches):

| Size | Front | Back | Left Sleeve | Right Sleeve |
|------|-------|------|-------------|--------------|
| XS | 16×25 | 16×25 | 7×16 | 7×16 |
| S | 17×26 | 17×26 | 7.5×17 | 7.5×17 |
| M | 18×28 | 18×28 | 8×18 | 8×18 |
| L | 20×29 | 20×29 | 8.5×19 | 8.5×19 |
| XL | 22×30 | 22×30 | 9×20 | 9×20 |
| 2XL | 24×31 | 24×31 | 9.5×21 | 9.5×21 |
| 3XL | 26×32 | 26×32 | 10×22 | 10×22 |

Custom mode: operator enters width/height per panel manually.

---

## Three Fabric Sub-Tabs

### Sub-Tab 1: Cut Piece

**Workflow:** Upload artwork → select garment template → select size → preview panels → submit

**Controls:**
1. **Garment selector** — visual cards grouped by category (Tops / Bottoms / Activewear / Accessories). Each card shows garment silhouette SVG icon + name + panel count.
2. **Size selector** — dropdown: XS / S / M / L / XL / 2XL / 3XL / Custom. Selecting a size auto-populates panel dimensions from `size_chart_json`. "Custom" enables manual width/height inputs per panel.
3. **Panel list** — shows each panel with its dimensions. Single uploaded image applied to all panels by default. Each panel shows a mini-preview of the image fitted to that panel's aspect ratio.
4. **Registration marks** — auto-added to output: crop lines + panel ID label + garment type + size for sewing alignment.

**Preview:** Shows the selected garment's primary panel (front) with the image fitted. Panel switcher to preview other panels (back, sleeves, etc.).

**Job submission payload additions:**
```typescript
{
  garmentType: string;          // 't_shirt', 'hoodie', etc.
  garmentSize: string;          // 'M', 'XL', 'Custom'
  panels: Array<{
    panelId: string;
    widthIn: number;
    heightIn: number;
  }>;
  registrationMarks: boolean;   // default true
}
```

### Sub-Tab 2: Roll to Roll

**Workflow:** Upload artwork → configure repeat settings → set total yardage → submit

**Controls:**
1. **Repeat settings:**
   - Tile width (inches) — defaults to uploaded image width at selected DPI
   - Tile height (inches) — defaults to uploaded image height at selected DPI
   - Repeat type: Straight / Half-Drop / Brick (radio buttons with visual icons showing the pattern)
2. **Total length** — yards to print (1-100), decimal input for partial yards
3. **Preview** — shows 3×3 tile grid in the selected repeat pattern. Seam lines shown between tiles. Operator verifies the pattern repeats correctly.

**Job submission payload additions:**
```typescript
{
  printMode: 'roll_to_roll';
  tileWidthIn: number;
  tileHeightIn: number;
  repeatType: 'straight' | 'half_drop' | 'brick';
  totalLengthYards: number;
}
```

### Sub-Tab 3: All-Over Print (AOP)

**Workflow:** Upload seamless tile → select repeat type → select garment → preview on silhouette → submit

**Controls:**
1. **Tile upload** — same upload zone, but labeled "Upload Seamless Tile"
2. **Repeat type** — Straight / Half-Drop / Brick (same as roll-to-roll)
3. **Garment selector** — same 10 garments as cut-piece mode
4. **Size selector** — XS-3XL + Custom
5. **Tile scale slider** — adjusts the size of the repeat tile relative to the garment (0.5x to 3x, default 1x). Lets operator fine-tune how large the pattern appears on the body.
6. **Garment overlay preview** — SVG garment silhouette filled with the tiled pattern via CSS `background-image` with `background-repeat` and `background-size`. Pattern previewed directly on the garment shape.

**Job submission payload additions:**
```typescript
{
  printMode: 'aop';
  tileWidthIn: number;
  tileHeightIn: number;
  repeatType: 'straight' | 'half_drop' | 'brick';
  tileScale: number;
  garmentType: string;
  garmentSize: string;
  panels: Array<{ panelId: string; widthIn: number; heightIn: number }>;
}
```

---

## Shared Components (Extracted)

These controls are shared across ChromaLux and all three Fabric sub-tabs:

| Component | Purpose |
|-----------|---------|
| `InkDensityBars.tsx` | 6-channel CMYK+Lc/Lm horizontal bar display |
| `PressProfileCard.tsx` | Read-only card: temp, dwell, pressure, cooling |
| `SublimationControls.tsx` | Mirror toggle + STCC indicator + ink density + press profile |
| `TransferPaperSetup.tsx` | Roll width, border/bleed, DPI, printer, quantity |

Extracting these from the main page into reusable components prevents duplication across ChromaLux and Fabric modes.

---

## SVG Garment Silhouettes

10 simple wireframe SVG outlines (not photorealistic). Used for:
- Garment selector cards (small icon, ~40×60px)
- AOP garment overlay preview (full-size, pattern-filled)
- Cut-piece panel identification

Stored as React components in `GarmentSilhouettes.tsx`. Each exports a named component: `TShirtSilhouette`, `HoodieSilhouette`, `LeggingsSilhouette`, etc.

Style: thin stroke, no fill (AOP fills with pattern), neutral gray `#888` stroke color, consistent proportions.

---

## API Endpoints

### New

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/v1/eagle/sublimation/templates` | List all active garment templates |
| `GET` | `/v1/eagle/sublimation/templates/:id` | Single template with full size chart |

### Extended

| Method | Path | Change |
|--------|------|--------|
| `GET` | `/v1/eagle/sublimation/materials` | Now returns polyester alongside ChromaLux |
| `POST` | `/v1/eagle/sublimation/jobs` | Accepts `printMode`, `garmentType`, `garmentSize`, `panels`, `repeatType`, `tileScale`, `totalLengthYards` |

---

## Files

### New Files (8)

| File | Purpose |
|------|---------|
| `db/migrations/403_efos_fabric_templates.sql` | Garment templates table + polyester material + 10 template seeds |
| `web/eagle-portal/components/sublimation/CutPiecePanel.tsx` | Cut-piece workflow component |
| `web/eagle-portal/components/sublimation/RollToRollPanel.tsx` | Roll-to-roll workflow component |
| `web/eagle-portal/components/sublimation/AopPanel.tsx` | AOP workflow component |
| `web/eagle-portal/components/sublimation/GarmentSilhouettes.tsx` | 10 SVG garment outlines |
| `web/eagle-portal/components/sublimation/InkDensityBars.tsx` | Shared 6-channel ink display |
| `web/eagle-portal/components/sublimation/PressProfileCard.tsx` | Shared press profile card |
| `web/eagle-portal/components/sublimation/SublimationControls.tsx` | Shared controls (mirror + STCC + ink + press) |

### Modified Files (3)

| File | Change |
|------|--------|
| `web/eagle-portal/app/sublimation/submit/page.tsx` | Replace "Coming soon" Fabric tab with 3 sub-tabs, extract shared components |
| `src/routes/eagleSublimation.ts` | Add template endpoints, extend job creation for fabric modes |
| `web/shared/lib/api-client.ts` | Add `listTemplates()`, `getTemplate()` to `eagleSublimation` |

---

## What We're NOT Building

- No additional fabric types beyond polyester (future expansion)
- No 3D garment mockup rendering (SVG silhouettes only)
- No per-panel image upload (single image applied to all panels)
- No seam allowance calculator
- No pattern grading (size interpolation between standard sizes)
- No fabric cost calculator
- No Novelties tab (Phase 3)

---

## Testing Strategy

**Backend:**
- Unit test: `GET /templates` returns 10 templates with valid panel/size chart JSON
- Unit test: `GET /templates/:id` returns full size chart for all 7 sizes
- Unit test: `POST /jobs` with `printMode: 'roll_to_roll'` creates job with repeat settings
- Unit test: `POST /jobs` with `printMode: 'aop'` creates job with tile scale + garment ref
- Unit test: polyester material has correct press profile and ink density

**Frontend:**
- Fabric tab shows 3 sub-tabs (Cut Piece / Roll to Roll / AOP)
- Cut Piece: garment cards render in category groups, size selector populates dimensions
- Roll to Roll: 3×3 tile preview updates with repeat type changes
- AOP: garment silhouette fills with tiled pattern, scale slider works
- Custom size enables manual dimension inputs
- All three modes share the same sublimation controls (mirror, STCC, ink density, press profile)
- Job submission works from each sub-tab
