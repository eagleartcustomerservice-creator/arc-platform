# Sublimation RIP Phase 3: Novelty Templates — Design Spec

**Date:** 2026-03-14
**Scope:** Populate the Novelties tab with 20 products across Drinkware, Home & Décor, and Accessories with geometry-aware templates and flat preview
**Status:** Draft
**Series:** Sublimation RIP (Phase 3 of 5)

---

## Overview

Activate the "Novelties" tab in the sublimation submit page with three category sub-tabs: Drinkware (8 products), Home & Décor (7 products), and Accessories (5 products). Each product has a unique geometry template (flat, cylindrical wrap, round, tapered) with defined print area, safe zone, bleed, and press profile. Preview shows flat unwrapped print area with geometry-aware guides.

**Builds on:** Phase 1 (ChromaLux submit page) and Phase 2 (Fabric tab with shared components, garment template table, template API).

---

## Database Changes

### Migration: Add geometry columns to `efos_garment_templates`

```sql
ALTER TABLE efos_garment_templates ADD COLUMN product_type TEXT NOT NULL DEFAULT 'garment' CHECK (product_type IN ('garment', 'novelty'));
ALTER TABLE efos_garment_templates ADD COLUMN geometry_type TEXT DEFAULT 'flat' CHECK (geometry_type IN ('flat', 'cylindrical_wrap', 'round', 'tapered'));
ALTER TABLE efos_garment_templates ADD COLUMN print_area_width_in REAL;
ALTER TABLE efos_garment_templates ADD COLUMN print_area_height_in REAL;
ALTER TABLE efos_garment_templates ADD COLUMN safe_zone_inset_in REAL DEFAULT 0.125;
ALTER TABLE efos_garment_templates ADD COLUMN bleed_in REAL DEFAULT 0.125;
ALTER TABLE efos_garment_templates ADD COLUMN wrap_circumference_in REAL;
```

Existing garment templates get `product_type = 'garment'` (the default). New novelty templates use `product_type = 'novelty'`.

### 20 Novelty Product Seeds

Each product gets:
- A template row in `efos_garment_templates` with `product_type = 'novelty'`
- A material row in `efos_sublimation_materials` (substrate-appropriate)
- A press profile in `efos_sublimation_press_profiles`
- An ink density profile in `efos_ink_density_profiles`

**Novelty templates use `print_area_width_in` / `print_area_height_in` instead of `panels_json` / `size_chart_json`** (no sizing — novelties are fixed dimensions). `panels_json` set to `'[]'`, `size_chart_json` set to `'{}'`.

#### Material Groups

Products share materials by substrate type:

| Material | Substrate | Products |
|----------|-----------|----------|
| Ceramic White | ceramic_white | 11oz mug, 15oz mug, ceramic tiles, ornaments |
| Stainless Steel | stainless_coated | 20oz tumbler, 30oz tumbler, wine tumbler, water bottle |
| Plastic Polymer | polymer_coated | kids cup, pint glass, phone case, keychain |
| Polyester Fabric | fabric_polyester (existing) | mouse pad, pillow cover, garden flag |
| Hardboard | hardboard_coated | coasters (round + square), puzzle, license plate |

5 material groups → 5 material rows (reuse existing polyester), 5 press profiles, 5 ink density profiles.

#### Drinkware (8 products)

| Template ID | Product | Category | Geometry | Print Area | Wrap Circ. | Safe Zone | Bleed | Material |
|-------------|---------|----------|----------|-----------|------------|-----------|-------|----------|
| `tmpl-mug-11oz` | 11oz Coffee Mug | drinkware | cylindrical_wrap | 9.5 × 3.75" | 9.5" | 0.125" | 0.125" | Ceramic White |
| `tmpl-mug-15oz` | 15oz Coffee Mug | drinkware | cylindrical_wrap | 9.5 × 4.5" | 9.5" | 0.125" | 0.125" | Ceramic White |
| `tmpl-tumbler-20oz` | 20oz Skinny Tumbler | drinkware | cylindrical_wrap | 9.3 × 8.25" | 9.3" | 0.25" | 0.25" | Stainless Steel |
| `tmpl-tumbler-30oz` | 30oz Tumbler | drinkware | cylindrical_wrap | 10.3 × 8.75" | 10.3" | 0.25" | 0.25" | Stainless Steel |
| `tmpl-kids-cup` | 12oz Kids Cup | drinkware | cylindrical_wrap | 8.5 × 3.5" | 8.5" | 0.125" | 0.125" | Plastic Polymer |
| `tmpl-pint-glass` | 16oz Pint Glass | drinkware | tapered | 9.0 × 5.5" | 9.0" | 0.25" | 0.25" | Plastic Polymer |
| `tmpl-wine-tumbler` | Wine Tumbler | drinkware | cylindrical_wrap | 8.25 × 4.0" | 8.25" | 0.125" | 0.125" | Stainless Steel |
| `tmpl-water-bottle` | Water Bottle | drinkware | tapered | 10.0 × 7.0" | 10.0" | 0.25" | 0.25" | Stainless Steel |

#### Home & Décor (7 products)

| Template ID | Product | Category | Geometry | Print Area | Safe Zone | Bleed | Material |
|-------------|---------|----------|----------|-----------|-----------|-------|----------|
| `tmpl-mouse-pad` | Mouse Pad | home_decor | flat | 9.0 × 7.0" | 0.125" | 0.125" | Polyester Fabric |
| `tmpl-coaster-round` | Coaster (Round) | home_decor | round | 4.0" dia | 0.125" | 0.125" | Hardboard |
| `tmpl-coaster-square` | Coaster (Square) | home_decor | flat | 4.0 × 4.0" | 0.125" | 0.125" | Hardboard |
| `tmpl-tile-4` | Ceramic Tile 4" | home_decor | flat | 4.25 × 4.25" | 0" | 0" | Ceramic White |
| `tmpl-tile-6` | Ceramic Tile 6" | home_decor | flat | 6.0 × 6.0" | 0" | 0" | Ceramic White |
| `tmpl-ornament` | Ornament (Round) | home_decor | round | 3.0" dia | 0.125" | 0.125" | Ceramic White |
| `tmpl-puzzle-252` | Jigsaw Puzzle 252pc | home_decor | flat | 14.0 × 20.0" | 0.25" | 0.25" | Hardboard |

#### Accessories (5 products)

| Template ID | Product | Category | Geometry | Print Area | Safe Zone | Bleed | Material |
|-------------|---------|----------|----------|-----------|-----------|-------|----------|
| `tmpl-phone-case` | Phone Case | accessories | flat | 3.0 × 5.5" | 0.125" | 0.125" | Plastic Polymer |
| `tmpl-keychain` | Keychain (Round) | accessories | round | 2.25" dia | 0.125" | 0.125" | Plastic Polymer |
| `tmpl-license-plate` | License Plate | accessories | flat | 6.0 × 12.0" | 0.25" | 0.25" | Hardboard |
| `tmpl-pillow-16` | Pillow Cover 16" | accessories | flat | 16.0 × 16.0" | 0.5" | 0.5" | Polyester Fabric |
| `tmpl-garden-flag` | Garden Flag | accessories | flat | 12.0 × 18.0" | 0.5" | 0.5" | Polyester Fabric |

#### Press Profiles by Material

| Material | Temp °F | Dwell (s) | Pressure | Cooling (s) | Thermal Shifts (R/G/B) |
|----------|---------|-----------|----------|-------------|----------------------|
| Ceramic White | 400 | 60 | medium | 120 | +0.3 / -0.1 / +0.2 |
| Stainless Steel | 385 | 55 | medium | 90 | +0.25 / -0.08 / +0.18 |
| Plastic Polymer | 375 | 45 | light | 60 | +0.15 / -0.05 / +0.1 |
| Polyester Fabric | (existing) 400 / 60 / medium / 90 | +0.2 / -0.05 / +0.15 |
| Hardboard | 400 | 60 | heavy | 120 | +0.35 / -0.12 / +0.25 |

#### 6-Channel Ink Density by Material

| Material | C | M | Y | K | Lc | Lm | Total | Shadow Thresh. | Shadow Comp. |
|----------|---|---|---|---|----|----|-------|----------------|-------------|
| Ceramic White | 0.94 | 0.96 | 0.92 | 0.90 | 0.87 | 0.88 | 3.30 | 0.70 | 0.85 |
| Stainless Steel | 0.88 | 0.90 | 0.86 | 0.82 | 0.80 | 0.82 | 3.00 | 0.65 | 0.80 |
| Plastic Polymer | 0.85 | 0.87 | 0.83 | 0.80 | 0.78 | 0.80 | 2.90 | 0.60 | 0.78 |
| Polyester Fabric | (existing) 0.90/0.92/0.88/0.85/0.82/0.84 | 3.10 | 0.65 | 0.80 |
| Hardboard | 0.92 | 0.94 | 0.90 | 0.88 | 0.85 | 0.86 | 3.20 | 0.68 | 0.82 |

---

## Frontend

### Novelties Tab — Three Category Sub-Tabs

The Novelties tab content mirrors the Fabric tab pattern with three sub-tabs:
- **Drinkware** (8 products)
- **Home & Décor** (7 products)
- **Accessories** (5 products)

### NoveltyPanel Component

A single `NoveltyPanel` component handles all three sub-tabs (unlike Fabric which has 3 separate components). This is because all novelty products follow the same workflow: pick product → upload → preview → submit. The sub-tabs just filter the product list.

Props:
```typescript
interface NoveltyPanelProps {
  templates: Array<NoveltyTemplate>;
  imageUrl: string | null;
  onConfigChange: (config: {
    templateId: string;
    productType: string;
    printAreaWidthIn: number;
    printAreaHeightIn: number;
    bleedIn: number;
    geometryType: string;
    wrapCircumferenceIn?: number;
  }) => void;
}
```

**Renders:**
1. Category sub-tab buttons (Drinkware / Home & Décor / Accessories)
2. Product card grid (2-column) filtered by active sub-tab
3. Each card: SVG product icon + product name + print area dimensions + geometry badge
4. Flat preview with geometry-aware guides:
   - `flat`: rectangle with safe zone (dashed inner) + bleed (dashed outer)
   - `cylindrical_wrap`: wide rectangle with vertical dashed seam line + "Wraps × circumference" label
   - `round`: circular container via `border-radius: 50%` with safe zone ring
   - `tapered`: rectangle with narrower top via CSS `clip-path: polygon(5% 0, 95% 0, 100% 100%, 0 100%)`
5. Image fitted into the print area shape
6. Print area dimensions + safe zone + bleed displayed as overlay badge

### NoveltySilhouettes — 20 SVG Product Outlines

Simple wireframe SVGs for each product. Grouped:

**Drinkware:** mug (with handle), tall tumbler, wide tumbler, kids cup (with lid/straw), pint glass (tapered), wine tumbler (stemless), water bottle (with cap)

**Home & Décor:** mouse pad (rounded rectangle), coaster round (circle), coaster square, tile (square with border), ornament (circle with hanging loop), puzzle (rectangle with piece edge pattern)

**Accessories:** phone case (rounded rectangle with camera cutout), keychain (circle with ring), license plate (wide rectangle with screw holes), pillow (square with corner gathers), garden flag (rectangle with pole sleeve)

### Updated Template API

The existing `GET /v1/eagle/sublimation/templates` endpoint already returns all active templates. Add a `product_type` filter:

```
GET /v1/eagle/sublimation/templates?product_type=novelty
```

The response includes the new geometry fields for novelty templates.

---

## Files

### New Files (2)

| File | Purpose |
|------|---------|
| `web/eagle-portal/components/sublimation/NoveltySilhouettes.tsx` | 20 SVG product outlines |
| `web/eagle-portal/components/sublimation/NoveltyPanel.tsx` | Product picker + geometry-aware flat preview |

### New Migration (1)

| File | Purpose |
|------|---------|
| `db/migrations/427_efos_novelty_templates.sql` | Add geometry columns + 4 new materials + 4 press profiles + 4 ink density profiles + 20 novelty product seeds |

### Modified Files (2)

| File | Change |
|------|--------|
| `web/eagle-portal/app/sublimation/submit/page.tsx` | Replace "Coming soon" Novelties tab with NoveltyPanel |
| `src/routes/eagleSublimation.ts` | Add `product_type` filter to template list endpoint, include geometry fields in response |

---

## What We're NOT Building

- No 3D product mockups (flat preview only — enhance later)
- No product-specific camera cutout zones (phone case just shows safe area)
- No multi-sided printing (mug handle area, etc.)
- No quantity pricing / cost calculator
- No inventory tracking for blank products
- No barcode/QR code auto-placement
- No additional fabric types (stays polyester-only)

---

## Testing Strategy

**Backend:**
- Unit test: template list with `?product_type=novelty` returns 20 templates
- Unit test: novelty templates have valid geometry fields
- Unit test: 4 new material + press profile + ink density seeds are queryable

**Frontend:**
- Novelties tab shows 3 sub-tabs (Drinkware / Home & Décor / Accessories)
- Product cards render with correct SVG icons and dimensions
- Selecting a cylindrical product shows unwrapped rectangle preview with seam line
- Selecting a round product shows circular preview
- Image uploads fit into the geometry-appropriate preview shape
- SublimationControls update with the selected product's material press profile and ink density
- Submit works for each product type
