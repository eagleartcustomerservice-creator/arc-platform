# Eagle Merch Studio Phase 1 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create a new customer-facing portal (`web/eagle-merch/`, port 3850) with a light consumer theme, product catalog grid, single-page product configurator with image upload and 2D mockup preview, and sessionStorage shopping cart.

**Architecture:** New portal scaffolded from `eagle-customer` pattern (Next.js 15, React 19, @arc/shared). Migration adds customer-facing fields to existing template tables. New public API route serves the catalog. Frontend is 3 pages: catalog grid, product configurator, cart.

**Tech Stack:** Next.js 15, React 19, TypeScript, Tailwind CSS

**Spec:** `docs/superpowers/specs/2026-03-14-merch-studio-phase1-design.md`

---

## Chunk 1: Backend + Portal Scaffold

### Task 1: Migration — customer-facing catalog fields

**Files:**
- Create: `db/migrations/430_merch_catalog_fields.sql`

- [ ] **Step 1: Create the migration**

Add display fields to `efos_garment_templates` and seed prices for all 30 products:

```sql
ALTER TABLE efos_garment_templates ADD COLUMN display_price_cents INTEGER DEFAULT 1299;
ALTER TABLE efos_garment_templates ADD COLUMN customer_description TEXT;
ALTER TABLE efos_garment_templates ADD COLUMN display_image_url TEXT;

-- Seed prices for garment templates (apparel)
UPDATE efos_garment_templates SET display_price_cents = 2499, customer_description = 'Premium all-over sublimation t-shirt on 100% polyester' WHERE garment_type = 't_shirt';
UPDATE efos_garment_templates SET display_price_cents = 2799, customer_description = 'Full-print long sleeve tee on soft polyester' WHERE garment_type = 'long_sleeve';
UPDATE efos_garment_templates SET display_price_cents = 3999, customer_description = 'Custom sublimation hoodie with kangaroo pocket' WHERE garment_type = 'hoodie';
UPDATE efos_garment_templates SET display_price_cents = 1999, customer_description = 'Lightweight sublimation tank top' WHERE garment_type = 'tank_top';
UPDATE efos_garment_templates SET display_price_cents = 2999, customer_description = 'Full-print sublimation leggings' WHERE garment_type = 'leggings';
UPDATE efos_garment_templates SET display_price_cents = 2499, customer_description = 'Custom sublimation athletic shorts' WHERE garment_type = 'shorts';
UPDATE efos_garment_templates SET display_price_cents = 2999, customer_description = 'Full-print sublimation joggers with cuffs' WHERE garment_type = 'joggers';
UPDATE efos_garment_templates SET display_price_cents = 2499, customer_description = 'Sublimation sports bra with custom print' WHERE garment_type = 'sports_bra';
UPDATE efos_garment_templates SET display_price_cents = 1499, customer_description = 'Custom sublimation socks' WHERE garment_type = 'socks';
UPDATE efos_garment_templates SET display_price_cents = 1999, customer_description = 'Full-print sublimation tote bag' WHERE garment_type = 'tote_bag';

-- Seed prices for novelty templates
UPDATE efos_garment_templates SET display_price_cents = 1299, customer_description = 'Classic white ceramic mug with full wrap print' WHERE template_id = 'tmpl-mug-11oz';
UPDATE efos_garment_templates SET display_price_cents = 1499, customer_description = 'Large ceramic mug with full wrap print' WHERE template_id = 'tmpl-mug-15oz';
UPDATE efos_garment_templates SET display_price_cents = 2499, customer_description = 'Stainless steel skinny tumbler with full wrap' WHERE template_id = 'tmpl-tumbler-20oz';
UPDATE efos_garment_templates SET display_price_cents = 2999, customer_description = 'Large stainless steel tumbler with full wrap' WHERE template_id = 'tmpl-tumbler-30oz';
UPDATE efos_garment_templates SET display_price_cents = 1299, customer_description = 'Kids sippy cup with custom wrap print' WHERE template_id = 'tmpl-kids-cup';
UPDATE efos_garment_templates SET display_price_cents = 1699, customer_description = 'Custom printed pint glass' WHERE template_id = 'tmpl-pint-glass';
UPDATE efos_garment_templates SET display_price_cents = 1999, customer_description = 'Stemless wine tumbler with custom print' WHERE template_id = 'tmpl-wine-tumbler';
UPDATE efos_garment_templates SET display_price_cents = 2499, customer_description = 'Custom printed stainless water bottle' WHERE template_id = 'tmpl-water-bottle';
UPDATE efos_garment_templates SET display_price_cents = 999, customer_description = 'Custom printed mouse pad' WHERE template_id = 'tmpl-mouse-pad';
UPDATE efos_garment_templates SET display_price_cents = 899, customer_description = 'Round hardboard coaster with custom print' WHERE template_id = 'tmpl-coaster-round';
UPDATE efos_garment_templates SET display_price_cents = 899, customer_description = 'Square hardboard coaster with custom print' WHERE template_id = 'tmpl-coaster-square';
UPDATE efos_garment_templates SET display_price_cents = 999, customer_description = 'Decorative ceramic tile with your image' WHERE template_id = 'tmpl-tile-4';
UPDATE efos_garment_templates SET display_price_cents = 1499, customer_description = 'Large decorative ceramic tile' WHERE template_id = 'tmpl-tile-6';
UPDATE efos_garment_templates SET display_price_cents = 999, customer_description = 'Custom round ceramic ornament' WHERE template_id = 'tmpl-ornament';
UPDATE efos_garment_templates SET display_price_cents = 2499, customer_description = '252-piece custom jigsaw puzzle' WHERE template_id = 'tmpl-puzzle-252';
UPDATE efos_garment_templates SET display_price_cents = 1299, customer_description = 'Custom printed phone case' WHERE template_id = 'tmpl-phone-case';
UPDATE efos_garment_templates SET display_price_cents = 799, customer_description = 'Custom round keychain' WHERE template_id = 'tmpl-keychain';
UPDATE efos_garment_templates SET display_price_cents = 1999, customer_description = 'Custom printed license plate' WHERE template_id = 'tmpl-license-plate';
UPDATE efos_garment_templates SET display_price_cents = 2499, customer_description = 'Custom 16" throw pillow cover' WHERE template_id = 'tmpl-pillow-16';
UPDATE efos_garment_templates SET display_price_cents = 1499, customer_description = 'Custom printed 12x18" garden flag' WHERE template_id = 'tmpl-garden-flag';
```

- [ ] **Step 2: Commit**

```bash
git add db/migrations/430_merch_catalog_fields.sql
git commit -m "feat(merch): migration 430 — catalog display fields + price seeds"
```

---

### Task 2: Create catalog API route

**Files:**
- Create: `src/routes/eagleMerch.ts`
- Modify: `src/server.ts`

- [ ] **Step 1: Create the route file**

Create `src/routes/eagleMerch.ts` — public endpoints (no auth):

**`GET /eagle/merch/catalog`** — product list

Query params: `category` (optional)

```sql
SELECT t.template_id, t.garment_type, t.garment_label, t.category, t.product_type,
       t.geometry_type, t.print_area_width_in, t.print_area_height_in,
       t.display_price_cents, t.customer_description,
       t.panels_json, t.size_chart_json,
       m.material_name
FROM efos_garment_templates t
LEFT JOIN efos_sublimation_materials m ON m.material_id = t.material_id
WHERE t.status = 'active'
ORDER BY t.category, t.garment_label
```

Filter by category if provided. Return `{ ok: true, products: [...] }` with sizes derived from `size_chart_json` keys for garments, "One Size" for novelties.

**`GET /eagle/merch/catalog/:id`** — single product detail

Full template with parsed `size_chart_json`, `panels_json`, material info, geometry fields.

Register in `src/server.ts`.

- [ ] **Step 2: Commit**

```bash
git add src/routes/eagleMerch.ts src/server.ts
git commit -m "feat(merch): public catalog API — list + detail"
```

---

### Task 3: Scaffold eagle-merch portal

**Files:**
- Create: `web/eagle-merch/package.json`
- Create: `web/eagle-merch/next.config.ts`
- Create: `web/eagle-merch/tsconfig.json`
- Create: `web/eagle-merch/app/globals.css`
- Create: `web/eagle-merch/app/layout.tsx`
- Create: `web/eagle-merch/app/loading.tsx`

- [ ] **Step 1: Create package.json**

Copy from `web/eagle-customer/package.json`, change:
- `name`: `@arc/eagle-merch`
- `dev` script: `next dev -p 3850`
- `start` script: `node ../scripts/start-standalone.mjs eagle-merch 3850`

- [ ] **Step 2: Create next.config.ts**

Same as `eagle-customer` but `NEXT_PUBLIC_PORTAL: 'eagle-merch'`.

- [ ] **Step 3: Create tsconfig.json**

Exact copy from `eagle-customer`.

- [ ] **Step 4: Create globals.css**

Light consumer theme:
```css
@import '@arc/shared/theme/arc-theme.css';

:root {
  --merch-bg: #ffffff;
  --merch-bg-secondary: #f9fafb;
  --merch-text: #111827;
  --merch-text-secondary: #6b7280;
  --merch-accent: #f77f00;
  --merch-accent-hover: #e06f00;
  --merch-border: #e5e7eb;
  --merch-card-shadow: 0 1px 3px rgba(0,0,0,0.08);
  --merch-card-shadow-hover: 0 4px 12px rgba(0,0,0,0.12);
}

body {
  background: var(--merch-bg);
  color: var(--merch-text);
  font-family: 'Inter', system-ui, sans-serif;
}
```

- [ ] **Step 5: Create layout.tsx**

Root layout with font imports (Inter), metadata (title: "Eagle Merch — Design Your Own Custom Products"), and `<body>` with the light theme class.

No auth provider — this is a public portal. No shell wrapper — the header/footer are rendered per-page.

- [ ] **Step 6: Create loading.tsx**

Standard loading spinner.

- [ ] **Step 7: Run npm install + verify build**

```bash
cd web/eagle-merch && npm install && npx next build 2>&1 | tail -10
```

- [ ] **Step 8: Commit**

```bash
git add web/eagle-merch/
git commit -m "feat(merch): scaffold eagle-merch portal — port 3850, light consumer theme"
```

---

## Chunk 2: Components + Pages

### Task 4: Create MerchHeader + MerchFooter

**Files:**
- Create: `web/eagle-merch/components/MerchHeader.tsx`
- Create: `web/eagle-merch/components/MerchFooter.tsx`

- [ ] **Step 1: Create MerchHeader**

Light theme header:
- Left: "EAGLE MERCH" in orange `#f77f00` bold text
- Center: nav links — Apparel / Drinkware / Home & Décor / Accessories (gray-500, orange on hover/active). These are anchor links that scroll or filter the catalog — implemented as buttons that call `onCategoryChange`.
- Right: Cart icon (SVG shopping bag) with item count badge (orange circle with white text). Links to `/cart`.
- Sticky top, white background, subtle bottom border `#e5e7eb`.

- [ ] **Step 2: Create MerchFooter**

Minimal footer: "© 2026 Eagle Fine Art" + placeholder links (Terms, Privacy, Contact). Gray-100 background.

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/MerchHeader.tsx web/eagle-merch/components/MerchFooter.tsx
git commit -m "feat(merch): MerchHeader + MerchFooter — light consumer theme"
```

---

### Task 5: Create cart helpers + ProductCard

**Files:**
- Create: `web/eagle-merch/lib/cart.ts`
- Create: `web/eagle-merch/components/ProductCard.tsx`

- [ ] **Step 1: Create cart.ts**

sessionStorage cart helpers:

```typescript
export interface CartItem {
  templateId: string;
  productName: string;
  size: string;
  quantity: number;
  unitPriceCents: number;
  imageDataUrl: string | null;
  placementMode: 'fit' | 'fill';
  addedAt: string;
}

export function getCart(): CartItem[]
export function addToCart(item: CartItem): void
export function updateQuantity(templateId: string, size: string, quantity: number): void
export function removeFromCart(templateId: string, size: string): void
export function clearCart(): void
export function getCartCount(): number
export function getCartTotal(): number
```

All read/write `sessionStorage` key `eagle_merch_cart`. JSON parse/stringify.

- [ ] **Step 2: Create ProductCard**

Consumer-styled product card:
- Aspect-ratio square image area with gray-100 background + product SVG silhouette icon (import from eagle-portal sublimation silhouettes via relative path, or create simple inline placeholders)
- Product name (gray-900, semibold)
- Starting price (orange, "From $X.XX")
- Category badge (small pill, gray-100 bg)
- "Customize →" link to `/product/[templateId]`
- White card, rounded-xl, subtle border, hover shadow + slight scale

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/lib/cart.ts web/eagle-merch/components/ProductCard.tsx
git commit -m "feat(merch): cart helpers + ProductCard component"
```

---

### Task 6: Create catalog homepage

**Files:**
- Modify: `web/eagle-merch/app/page.tsx`

- [ ] **Step 1: Create the catalog page**

`'use client'` page that:

1. Fetches products from `GET /v1/eagle/merch/catalog` on mount
2. Hero section: "Design Your Own Custom Products" heading, subtitle, CTA button
3. Category filter pills: All / Apparel / Drinkware / Home & Décor / Accessories
4. Product grid: 4 columns (responsive) of `ProductCard` components, filtered by active category
5. Includes `MerchHeader` (with cart count from `getCartCount()`) + `MerchFooter`

Map categories: garment `tops/bottoms/activewear/accessories` → display as "Apparel" or "Accessories". Novelty `drinkware/home_decor/accessories` → display directly.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/app/page.tsx
git commit -m "feat(merch): catalog homepage with hero + category filters + product grid"
```

---

### Task 7: Create ProductPreview + ProductConfigurator

**Files:**
- Create: `web/eagle-merch/components/ProductPreview.tsx`
- Create: `web/eagle-merch/components/ProductConfigurator.tsx`

- [ ] **Step 1: Create ProductPreview**

Shows the customer's uploaded image on a product mockup:

- Container styled by geometry type:
  - `flat` → rectangle with `aspect-ratio: width/height`
  - `cylindrical_wrap` → wide rectangle with rounded corners
  - `round` → circle via `border-radius: 50%`
  - `tapered` → rectangle with `clip-path` trapezoid
  - garments (no geometry) → rectangle matching front panel aspect ratio
- Background: light gray-100
- If image uploaded: display via `background-image` with `background-size: contain` (fit) or `cover` (fill)
- If no image: show "Upload your design" placeholder text with upload icon
- Product name overlay at bottom

- [ ] **Step 2: Create ProductConfigurator**

Right-side configuration panel:

1. Product name + description
2. Size selector: button group (from size_chart_json keys for garments, "One Size" for novelties). Orange active state.
3. Upload zone: drag-and-drop area accepting JPEG/PNG/SVG/WebP (max 25MB). After upload: shows filename + "Change" link. Stores as data URL via `FileReader.readAsDataURL()`.
4. Placement: Fit / Fill toggle
5. Quantity: +/- buttons (1-500) + direct input
6. Price: `$X.XX × qty = $total` live updating
7. "Add to Cart" button (full-width orange, disabled until image uploaded). Calls `addToCart()` + shows success toast.
8. Product details accordion: material, print area, care instructions placeholder

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/ProductPreview.tsx web/eagle-merch/components/ProductConfigurator.tsx
git commit -m "feat(merch): ProductPreview mockup + ProductConfigurator panel"
```

---

### Task 8: Create product configurator page

**Files:**
- Create: `web/eagle-merch/app/product/[id]/page.tsx`

- [ ] **Step 1: Create the configurator page**

`'use client'` page that:

1. Reads `params.id` (template ID)
2. Fetches product detail from `GET /v1/eagle/merch/catalog/[id]`
3. State: `selectedSize`, `uploadedImage` (data URL), `placementMode`, `quantity`
4. Two-column layout: `ProductPreview` (60% left) + `ProductConfigurator` (40% right)
5. Includes `MerchHeader` + `MerchFooter`
6. After add to cart: show success toast + update header cart badge

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/app/product/[id]/page.tsx
git commit -m "feat(merch): product configurator page — preview + controls"
```

---

### Task 9: Create cart page + CartItem

**Files:**
- Create: `web/eagle-merch/components/CartItem.tsx`
- Create: `web/eagle-merch/app/cart/page.tsx`

- [ ] **Step 1: Create CartItem**

Each cart item row:
- Small product mockup thumbnail (if image data URL available, otherwise placeholder)
- Product name + size
- Quantity: +/- buttons with live update to sessionStorage
- Unit price + line total
- Remove button (X)
- Light styling: white card, subtle border, consistent with consumer theme

- [ ] **Step 2: Create cart page**

`'use client'` page:
1. Load cart items from `getCart()`
2. List of `CartItem` components
3. Empty state: "Your cart is empty" + "Browse Products" link
4. Cart summary: subtotal, shipping "Calculated at checkout", total
5. "Proceed to Checkout" button (orange, large — disabled with "Coming soon" tooltip)
6. "Continue Shopping" link back to catalog
7. Includes `MerchHeader` + `MerchFooter`

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/CartItem.tsx web/eagle-merch/app/cart/page.tsx
git commit -m "feat(merch): cart page with items, totals, and checkout placeholder"
```

---

### Task 10: Final verification

- [ ] **Step 1: Verify build**

```bash
cd web/eagle-merch && npx next build 2>&1 | tail -10
```

- [ ] **Step 2: Visual smoke test**

Open `http://localhost:3850`:
1. Light consumer theme — white background, clean typography
2. Header with "EAGLE MERCH" logo + category nav + cart icon
3. Hero section with heading
4. Product grid shows 30 products with names and prices
5. Category filter pills work
6. Click "Customize →" on a t-shirt → opens configurator page
7. Two-column layout: preview left, controls right
8. Select size M → highlighted in orange
9. Upload an image → see it on the product preview
10. Toggle Fit/Fill → preview changes
11. Set quantity to 3 → price updates
12. Click "Add to Cart" → success toast, cart badge updates
13. Click cart icon → cart page shows the item
14. Update quantity, verify total changes
15. Remove item, verify empty state
