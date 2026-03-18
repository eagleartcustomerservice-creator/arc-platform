# Sublimation Novelties Phase 3 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Populate the Novelties tab with 20 products (drinkware, home décor, accessories) with geometry-aware templates, 4 new materials, flat preview with safe zone/bleed/seam guides, and 20 SVG product silhouettes.

**Architecture:** Migration adds geometry columns to `efos_garment_templates`, seeds 4 new materials with press/ink profiles, and 20 novelty product templates. Backend template endpoint extended with `product_type` filter and geometry fields. Frontend adds `NoveltyPanel` (single component with category sub-tabs) and `NoveltySilhouettes` (20 SVG icons). Integrates into the existing sublimation submit page replacing the "Coming soon" placeholder.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite

**Spec:** `docs/superpowers/specs/2026-03-14-sublimation-novelties-phase3-design.md`

---

### Task 1: Migration — geometry columns + materials + 20 novelty seeds

**Files:**
- Create: `db/migrations/427_efos_novelty_templates.sql`

- [ ] **Step 1: Create the migration**

The migration must:

1. Add columns to `efos_garment_templates`:
```sql
ALTER TABLE efos_garment_templates ADD COLUMN product_type TEXT NOT NULL DEFAULT 'garment';
ALTER TABLE efos_garment_templates ADD COLUMN geometry_type TEXT DEFAULT 'flat';
ALTER TABLE efos_garment_templates ADD COLUMN print_area_width_in REAL;
ALTER TABLE efos_garment_templates ADD COLUMN print_area_height_in REAL;
ALTER TABLE efos_garment_templates ADD COLUMN safe_zone_inset_in REAL DEFAULT 0.125;
ALTER TABLE efos_garment_templates ADD COLUMN bleed_in REAL DEFAULT 0.125;
ALTER TABLE efos_garment_templates ADD COLUMN wrap_circumference_in REAL;
```

2. Seed 4 new materials in `efos_sublimation_materials`:
- `mat-ceramic-001` — Ceramic White (substrate_surface: ceramic_white, dot_gain: 1.02, absorption: high, release: 0.96)
- `mat-stainless-001` — Stainless Steel (stainless_coated, 1.04, medium, 0.93)
- `mat-polymer-001` — Plastic Polymer (polymer_coated, 1.06, low, 0.90)
- `mat-hardboard-001` — Hardboard (hardboard_coated, 1.03, high, 0.95)

3. Seed press profiles per material (values from spec):
- Ceramic: 400°F/60s/medium/120s, shifts r:0.3 g:-0.1 b:0.2
- Stainless: 385°F/55s/medium/90s, shifts r:0.25 g:-0.08 b:0.18
- Polymer: 375°F/45s/light/60s, shifts r:0.15 g:-0.05 b:0.1
- Hardboard: 400°F/60s/heavy/120s, shifts r:0.35 g:-0.12 b:0.25

4. Seed 6-channel ink density profiles per material (values from spec)

5. Seed 20 novelty templates with `product_type='novelty'`, category set to `drinkware`/`home_decor`/`accessories`, geometry fields, `panels_json='[]'`, `size_chart_json='{}'`. Use template IDs and dimensions from the spec.

**NOTE:** The `category` CHECK constraint on `efos_garment_templates` currently only allows `tops/bottoms/activewear/accessories`. Extend it to also allow `drinkware` and `home_decor`. Since SQLite can't ALTER CHECK constraints, you need to either:
- Drop and recreate the table (complex with existing data), OR
- Simply not add the CHECK constraint on the new column (product_type has its own CHECK), OR
- The simplest: the `category` CHECK may not exist if the migration just used a TEXT column. Check the existing migration `426_efos_fabric_templates.sql` to see if there's a CHECK constraint on `category`.

If the CHECK constraint exists and blocks the new category values, add a workaround by recreating the table with an expanded CHECK. If no CHECK constraint, just INSERT directly.

- [ ] **Step 2: Commit**

```bash
git add db/migrations/427_efos_novelty_templates.sql
git commit -m "feat(efos): migration 427 — novelty templates + 4 materials + 20 product seeds"
```

---

### Task 2: Extend template API with product_type filter and geometry fields

**Files:**
- Modify: `src/routes/eagleSublimation.ts`

- [ ] **Step 1: Update the GET /eagle/sublimation/templates endpoint**

Read the current file. The existing template list endpoint queries `efos_garment_templates`. Extend it to:

1. Accept optional `product_type` query parameter:
```typescript
const q = request.query as any;
const productType = q.product_type as string | undefined;
```

2. Add WHERE clause if product_type is provided:
```sql
WHERE status = 'active'
${productType ? 'AND product_type = ?' : ''}
```

3. Include the new geometry fields in the response:
```typescript
product_type: r.product_type,
geometry_type: r.geometry_type,
print_area_width_in: r.print_area_width_in,
print_area_height_in: r.print_area_height_in,
safe_zone_inset_in: r.safe_zone_inset_in,
bleed_in: r.bleed_in,
wrap_circumference_in: r.wrap_circumference_in,
```

- [ ] **Step 2: Commit**

```bash
git add src/routes/eagleSublimation.ts
git commit -m "feat(efos): template API — product_type filter + geometry fields"
```

---

### Task 3: Create NoveltySilhouettes — 20 SVG product outlines

**Files:**
- Create: `web/eagle-portal/components/sublimation/NoveltySilhouettes.tsx`

- [ ] **Step 1: Create 20 SVG product outlines**

Each is a simple wireframe SVG — thin stroke (1.5), no fill, `currentColor` stroke. Each accepts `className?` and `style?`. Use appropriate viewBox per product shape.

**Drinkware (8):** mug with handle (11oz + 15oz share same icon), tall skinny tumbler, wide tumbler, kids cup with lid outline, pint glass (tapered), wine tumbler (stemless), water bottle with cap

**Home & Décor (7):** mouse pad (rounded rect), coaster round (circle), coaster square, ceramic tile (square with inset border), ornament (circle with hanging loop + ribbon), puzzle (rectangle with jigsaw edge pattern)

**Accessories (5):** phone case (rounded rect with camera bump), keychain (circle with ring), license plate (wide rect with corner screw dots), pillow (square with gathered corners), garden flag (rectangle with pole sleeve)

Export a lookup:
```typescript
export const NOVELTY_ICONS: Record<string, React.FC<{ className?: string; style?: React.CSSProperties }>>
```

Keyed by template ID: `'tmpl-mug-11oz'`, `'tmpl-mug-15oz'`, `'tmpl-tumbler-20oz'`, etc.

For items that share the same icon shape (11oz and 15oz mugs), reuse the same SVG component.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/sublimation/NoveltySilhouettes.tsx
git commit -m "feat(eagle): 20 SVG novelty product silhouettes"
```

---

### Task 4: Create NoveltyPanel component

**Files:**
- Create: `web/eagle-portal/components/sublimation/NoveltyPanel.tsx`

- [ ] **Step 1: Create the component**

`'use client'` component that handles all three novelty category sub-tabs.

```typescript
interface NoveltyTemplate {
  template_id: string;
  garment_type: string;
  garment_label: string;
  category: string;
  product_type: string;
  geometry_type: string;
  print_area_width_in: number | null;
  print_area_height_in: number | null;
  safe_zone_inset_in: number;
  bleed_in: number;
  wrap_circumference_in: number | null;
  material_id: string;
}

interface NoveltyPanelProps {
  templates: NoveltyTemplate[];
  imageUrl: string | null;
  onConfigChange: (config: {
    templateId: string;
    garmentType: string;
    printAreaWidthIn: number;
    printAreaHeightIn: number;
    bleedIn: number;
    geometryType: string;
    wrapCircumferenceIn?: number;
    materialId: string;
  }) => void;
}
```

**Renders:**

1. **Category sub-tab buttons:** Drinkware / Home & Décor / Accessories (styled same as fabric sub-tabs — orange active state)
2. **Product card grid (2-column):** filtered by active sub-tab category. Each card shows:
   - SVG icon from `NOVELTY_ICONS`
   - Product name (`garment_label`)
   - Print area dimensions (e.g., "9.5 × 3.75 in")
   - Geometry badge (Cylindrical / Flat / Round / Tapered) — color-coded
   - Selected state: orange border
3. **Flat preview** with geometry-aware guides based on `geometry_type`:
   - `flat`: rectangle with `aspect-ratio: width/height`, dashed inner safe zone border, dashed outer bleed border
   - `cylindrical_wrap`: wide rectangle with dashed vertical line at center (seam), label "Wraps {circumference}" at bottom
   - `round`: circle via `border-radius: 50%`, inner safe zone circle, outer bleed circle
   - `tapered`: rectangle with `clip-path: polygon(5% 0, 95% 0, 100% 100%, 0 100%)` for narrower top
   - Image fitted into the shape via `object-fit: contain` (or `cover` for round with overflow hidden)
   - Overlay badge: print area dimensions + geometry type + bleed size

4. **Calls `onConfigChange`** whenever product selection changes, passing all template fields needed for job submission.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-portal/components/sublimation/NoveltyPanel.tsx
git commit -m "feat(eagle): NoveltyPanel — product picker with geometry-aware preview"
```

---

### Task 5: Integrate Novelties tab into sublimation page

**Files:**
- Modify: `web/eagle-portal/app/sublimation/submit/page.tsx`

- [ ] **Step 1: Replace "Coming soon" Novelties tab with NoveltyPanel**

Read the current sublimation submit page. Find the Novelties tab content (currently a "coming soon" placeholder). Replace with:

1. Import:
```typescript
import { NoveltyPanel } from '../../../components/sublimation/NoveltyPanel';
```

2. Add state:
```typescript
const [noveltyConfig, setNoveltyConfig] = useState<any>(null);
```

3. When fetching templates on mount, filter novelties: templates with `product_type === 'novelty'` go to a `noveltyTemplates` state variable.

4. Replace the Novelties "coming soon" content with:
```tsx
<NoveltyPanel
  templates={noveltyTemplates}
  imageUrl={uploadResult ? `${API}/v1/efos/rip/files/${encodeURIComponent(uploadResult.filePath)}/preview` : null}
  onConfigChange={setNoveltyConfig}
/>
```

5. Below the NoveltyPanel, render `SublimationControls` — the press profile and ink density should update based on the selected novelty product's material. Fetch the material data from the materials list (already loaded) by matching `noveltyConfig.materialId`.

6. Remove the "(soon)" label from the Novelties tab button.

7. Update the submit handler: when novelties tab is active, include `noveltyConfig` fields in the payload (templateId, geometryType, printAreaWidthIn, printAreaHeightIn, bleedIn, materialId).

- [ ] **Step 2: Verify build**

```bash
cd web/eagle-portal && npx next build 2>&1 | tail -10
```

- [ ] **Step 3: Commit**

```bash
git add web/eagle-portal/app/sublimation/submit/page.tsx
git commit -m "feat(eagle): integrate Novelties tab with 20 products across 3 categories"
```

---

### Task 6: Final verification

- [ ] **Step 1: Visual smoke test**

Open Eagle portal → Sublimation:
1. ChromaLux tab still works
2. Fabric tab with 3 sub-tabs still works
3. Click Novelties tab — verify 3 sub-tabs (Drinkware / Home & Décor / Accessories)
4. Drinkware: select 11oz Mug → verify cylindrical preview with seam line + wrap circumference label
5. Home & Décor: select Coaster (Round) → verify circular preview with safe zone ring
6. Accessories: select License Plate → verify flat rectangular preview with bleed guides
7. Upload an image → verify it fits into the selected product's geometry
8. Verify SublimationControls update with the correct material's press profile and ink density
9. Submit a novelty job → verify success
