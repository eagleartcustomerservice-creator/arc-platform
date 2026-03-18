# Merch Design Templates Phase 5 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 25 pre-built design templates (8 layout + 17 themed) with a modal picker on configurator entry and a sidebar Templates tab for ongoing access.

**Architecture:** Migration seeds 25 templates as Fabric.js JSON blobs. API serves template list (without JSON) and individual templates (with JSON). Frontend adds TemplatePicker modal + TemplatesTab sidebar component. Canvas extended to render placeholder images with dashed borders.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fabric.js, SQLite

**Spec:** `docs/superpowers/specs/2026-03-16-merch-design-templates-phase5-design.md`

---

### Task 1: Migration — templates table + 25 seeds

**Files:**
- Create: `db/migrations/434_merch_design_templates.sql`

- [ ] **Step 1: Create the migration**

Create the table + seed 25 templates. Each template has a `design_json` column containing a Fabric.js canvas JSON blob.

For the Fabric.js JSON, create realistic template presets using `i-text` objects (with placeholder text) and image objects (with `data.placeholder: true`). Use the 15 Google Fonts from the design studio.

**Layout templates (8)** — structural layouts with placeholder image + text objects:
- Centered Logo: image center + "YOUR BRAND" text below
- Full Bleed Photo: single placeholder image filling canvas (width/height matching canvas)
- Text Header + Image: "YOUR TEXT" large at top + placeholder image in bottom 2/3
- Split Left/Right: placeholder image left half + text block right half
- Circle Frame: circular placeholder image centered (use clipPath if supported, or just a centered square)
- Bottom Banner: placeholder image full + colored rectangle at bottom + white text
- Diagonal Split: placeholder image top-left + colored shape bottom-right + text
- Photo Grid 2x2: 4 small placeholder images in a grid

**Themed templates (17)** — pre-styled designs with fonts, colors, and placeholder content:
Each themed template should use appropriate fonts (e.g., Pacifico for wedding, Bebas Neue for sports, Playfair Display for memorial) and colors matching the theme.

Use `product_types = 'all'` for most templates. Sports Team template can be `garment` specific.

`sort_order`: layouts 1-8, themed 9-25.

`thumbnail_data_url`: leave as NULL for now (can be generated later).

- [ ] **Step 2: Commit**

```bash
git add db/migrations/434_merch_design_templates.sql
git commit -m "feat(merch): migration — design templates table + 25 seeds"
```

---

### Task 2: Add template API endpoints + route map

**Files:**
- Modify: `src/routes/eagleMerch.ts`
- Modify: `src/routes/routeMap.ts`

- [ ] **Step 1: Add template endpoints**

In `src/routes/eagleMerch.ts`, add:

**GET /merch/templates** — list active templates WITHOUT design_json (too large for list):
```sql
SELECT template_id, name, category, subcategory, description, thumbnail_data_url, product_types, sort_order
FROM merch_design_templates WHERE status = 'active' ORDER BY sort_order
```
Optional `?category=` and `?product_type=` filters. For product_type, filter where `product_types = 'all' OR product_types LIKE '%' || ? || '%'`.

**GET /merch/templates/:id** — single template WITH design_json.

- [ ] **Step 2: Add to route map**

In `src/routes/routeMap.ts`, add in the EAGLE / Merch section:
```typescript
{ method: 'GET', path: '/eagle/merch/templates', auth: { type: 'public' } },
{ method: 'GET', path: '/eagle/merch/templates/:id', auth: { type: 'public' } },
```

- [ ] **Step 3: Commit**

```bash
git add src/routes/eagleMerch.ts src/routes/routeMap.ts
git commit -m "feat(merch): template API — list + detail endpoints"
```

---

### Task 3: Create TemplatePicker modal

**Files:**
- Create: `web/eagle-merch/components/design/TemplatePicker.tsx`

- [ ] **Step 1: Create the component**

`'use client'` component.

Props: `{ productType: string; geometryType: string; onSelect: (designJson: string) => void; onSkip: () => void }`

On mount: fetch templates from `/api/eagle/merch/templates` (uses the Next.js rewrite proxy).

Layout:
- Full-screen overlay: `fixed inset-0 z-50 bg-black/60 flex items-center justify-center`
- Modal: `bg-arc-bg-1 rounded-2xl max-w-[900px] w-full max-h-[80vh] overflow-y-auto p-6 border border-arc-border-1`
- Header: "Choose a Starting Point" + close X button
- "Start from Scratch" button: `w-full py-3 border-2 border-dashed border-arc-border-1 rounded-xl text-arc-text-2 hover:border-[#f77f00] hover:text-[#f77f00] mb-6`
- Sections: "Layouts" and "Themed Designs" headings
- Template grid: `grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4`
- Each card: thumbnail area (aspect-ratio 1, bg-arc-bg-2 with template name centered as placeholder), name text, "Use This" button on hover
- Filter templates by product compatibility

On "Use This":
1. Fetch full template: `/api/eagle/merch/templates/${id}`
2. Call `onSelect(template.design_json)`

On "Start from Scratch" or close: call `onSkip()`

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/components/design/TemplatePicker.tsx
git commit -m "feat(merch): TemplatePicker modal — choose starting point or start from scratch"
```

---

### Task 4: Create TemplatesTab sidebar component

**Files:**
- Create: `web/eagle-merch/components/design/TemplatesTab.tsx`

- [ ] **Step 1: Create the component**

`'use client'` component.

Props: `{ productType: string; geometryType: string; onApplyTemplate: (designJson: string) => void }`

Fetches templates on mount. Shows:
- Category filter pills: All / Layouts / Themed
- 2-column grid of template cards (smaller than modal)
- Each card: thumbnail placeholder + name + "Apply" button
- On "Apply": `window.confirm('This will replace your current design. Continue?')` → fetch full template → call `onApplyTemplate(json)`

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/components/design/TemplatesTab.tsx
git commit -m "feat(merch): TemplatesTab sidebar component"
```

---

### Task 5: Add Templates tab to sidebar + integrate modal into page

**Files:**
- Modify: `web/eagle-merch/components/design/DesignSidebar.tsx`
- Modify: `web/eagle-merch/app/product/[id]/page.tsx`

- [ ] **Step 1: Add 5th tab to DesignSidebar**

Import `TemplatesTab`. Add a 5th tab button (grid icon, label "Templates"). Render `TemplatesTab` when active. Pass `onApplyTemplate` that resets canvas then loads design.

- [ ] **Step 2: Add modal to product page**

In the product configurator page:
1. Add state: `const [showTemplatePicker, setShowTemplatePicker] = useState(true);`
2. Check sessionStorage: if `templatePickerDismissed_${productId}` exists, set to false
3. Render `TemplatePicker` when `showTemplatePicker` is true
4. On select: `canvasHandle.current.loadDesign(json)`, set `showTemplatePicker = false`, store in sessionStorage
5. On skip: set `showTemplatePicker = false`, store in sessionStorage

- [ ] **Step 3: Verify build**

```bash
cd web/eagle-merch && npx next build 2>&1 | tail -10
```

- [ ] **Step 4: Commit**

```bash
git add web/eagle-merch/components/design/DesignSidebar.tsx web/eagle-merch/app/product/[id]/page.tsx
git commit -m "feat(merch): integrate template picker modal + sidebar Templates tab"
```

---

### Task 6: Final verification

- [ ] **Step 1: Visual smoke test**

1. Open a product → template picker modal appears
2. See "Start from Scratch" + layout templates + themed templates
3. Click a template → canvas loads with placeholder objects
4. Placeholder images show as dashed rectangles with labels
5. Close modal → design on canvas
6. Open sidebar Templates tab → browse templates
7. Apply a template mid-design → confirm dialog → canvas updates
8. "Start from Scratch" → blank canvas, modal doesn't reappear on refresh
