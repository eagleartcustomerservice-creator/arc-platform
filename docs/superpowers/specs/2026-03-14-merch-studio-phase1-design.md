# Eagle Merch Studio Phase 1: Portal + Catalog + Configurator

**Date:** 2026-03-14
**Scope:** New customer-facing portal for sublimation merchandise design-to-order — portal scaffold, product catalog, single-page configurator, and sessionStorage cart
**Status:** Draft
**Series:** Merch Studio (Phase 1 of 4)

---

## Overview

New portal at `web/eagle-merch/` (port 3850) — a customer-facing sublimation merchandise design studio. Customers browse a product catalog (30 products from existing garment + novelty templates), click "Customize" to open a single-page configurator where they upload artwork and preview it on a 2D product mockup, then add to cart.

**Design aesthetic:** Light theme, modern e-commerce. White backgrounds, clean typography, orange `#f77f00` accent. NOT the dark production theme — this is consumer-facing.

**Target users:** D2C individual customers + B2B organizations (B2B features deferred to Phase 2+).

**Backend data:** Reuses existing `efos_garment_templates` (10 garments) + novelty templates (20 products) + materials/press profiles. One small migration adds customer-facing display fields.

---

## Portal Scaffold

### Package Setup

```
web/eagle-merch/
├── package.json         (port 3850, @arc/shared dependency)
├── next.config.ts       (transpile @arc/shared, standalone output)
├── tsconfig.json        (extends shared tsconfig)
├── app/
│   ├── layout.tsx       (light theme root layout)
│   ├── globals.css      (consumer theme — light bg, clean type)
│   ├── page.tsx          (catalog homepage)
│   ├── product/[id]/
│   │   └── page.tsx      (configurator)
│   ├── cart/
│   │   └── page.tsx      (shopping cart)
│   └── login/
│       └── page.tsx      (placeholder — Phase 2)
├── components/
│   ├── MerchHeader.tsx
│   ├── MerchFooter.tsx
│   ├── ProductCard.tsx
│   ├── ProductConfigurator.tsx
│   ├── ProductPreview.tsx
│   └── CartItem.tsx
└── lib/
    └── cart.ts           (sessionStorage cart helpers)
```

### Design Theme

**Light consumer theme** — contrasts with every other portal in the ARC ecosystem:

- Background: `#ffffff` primary, `#f9fafb` secondary (gray-50)
- Text: `#111827` primary (gray-900), `#6b7280` secondary (gray-500)
- Accent: `#f77f00` (Eagle orange — carries brand continuity)
- Cards: white with subtle `#e5e7eb` borders + shadow on hover
- Buttons: orange filled (primary), gray outlined (secondary)
- Typography: Inter (same family, lighter weight usage)
- Border radius: 12px cards, 8px buttons (softer than production portals)

### Shell Layout

**Header (`MerchHeader.tsx`):**
- Left: "EAGLE MERCH" logo text in orange
- Center: category nav links — Apparel / Drinkware / Home & Décor / Accessories (gray text, orange on active/hover)
- Right: cart icon (🛒) with item count badge (orange circle)
- Sticky top, white background with subtle bottom border
- Mobile: hamburger menu for categories

**Footer (`MerchFooter.tsx`):**
- Minimal: "© 2026 Eagle Fine Art · Terms · Privacy · Contact"
- Gray-100 background

---

## Product Catalog

### Page: `/` (homepage)

**Hero section:**
- Heading: "Design Your Own Custom Products"
- Subtitle: "Premium sublimation printing on apparel, drinkware, home décor, and accessories"
- CTA: "Browse Products" button (scrolls to grid)

**Category filter bar:**
- Pill buttons: All / Apparel / Drinkware / Home & Décor / Accessories
- "All" active by default
- Client-side filter (no page navigation)

**Product grid:**
- 4 columns desktop, 3 tablet, 2 mobile
- Products loaded from `GET /v1/eagle/merch/catalog`

### Product Card (`ProductCard.tsx`)

Each card shows:
- Product image area (Phase 1: CSS gradient placeholder simulating the product + garment/novelty SVG silhouette overlaid in gray)
- Product name (e.g., "Custom T-Shirt", "20oz Skinny Tumbler")
- Starting price (e.g., "From $12.99")
- Category badge (small pill)
- "Customize →" link to `/product/[templateId]`

Card styling: white bg, rounded-xl, subtle border, shadow on hover, transition scale 1.02 on hover.

### Data Source

Products come from existing template tables. The API endpoint joins templates with materials and returns a customer-friendly catalog view.

**New columns on `efos_garment_templates`:**
```sql
ALTER TABLE efos_garment_templates ADD COLUMN display_price_cents INTEGER DEFAULT 1299;
ALTER TABLE efos_garment_templates ADD COLUMN customer_description TEXT;
ALTER TABLE efos_garment_templates ADD COLUMN display_image_url TEXT;
```

Seed prices (cents):
- T-shirts/tanks: 1999-2499
- Hoodies: 3999
- Leggings/joggers/shorts: 2999
- Sports bra: 2499
- Socks: 1499
- Tote bag: 1999
- Mugs: 1299-1499
- Tumblers: 2499-2999
- Novelties: 999-2499

---

## Product Configurator

### Page: `/product/[id]`

Fetches template detail via `GET /v1/eagle/merch/catalog/[id]` (returns template + size chart + material + press profile).

### Two-Column Layout

**Left column (60%):** Product Preview

`ProductPreview.tsx` — shows the customer's artwork on the product:
- Container shaped to match the product geometry
- For apparel: garment SVG silhouette (from `GarmentSilhouettes.tsx`) used as a visual frame with the uploaded image filling the main panel area
- For cylindrical novelties: wide rectangle with rounded edges simulating an unwrapped surface
- For round novelties: circular container
- For flat novelties: rectangular container matching print area aspect ratio
- Uploaded image composited via CSS `background-image` with `object-fit` based on placement mode
- Before upload: shows product silhouette with "Upload your design" placeholder text

**Right column (40%):** Configuration Panel

`ProductConfigurator.tsx`:

1. **Product name + description** at top

2. **Size selector** (apparel only):
   - Button group: XS / S / M / L / XL / 2XL / 3XL
   - Selected size highlighted in orange
   - Novelties show "One Size" (non-selectable)

3. **Upload zone:**
   - Drag-and-drop area: "Drop your image here, or browse"
   - Accepts: JPEG, PNG, SVG, WebP (consumer formats, not TIFF)
   - Max: 25MB
   - After upload: shows filename + dimensions + "Change" link
   - Stores uploaded file in memory (no server upload in Phase 1 — that's for order submission in Phase 3)

4. **Placement mode:**
   - Fit (image contained, may show blank space) / Fill (image covers entire print area, may crop)
   - Toggle buttons, same pattern as Eagle Customer build page

5. **Quantity:**
   - +/- buttons, range 1-500
   - Input field for direct entry

6. **Price display:**
   - Unit price (from `display_price_cents`)
   - Quantity × unit = total
   - Formatted: "$24.99 × 3 = $74.97"

7. **"Add to Cart" button:**
   - Large, orange, full-width
   - On click: saves to sessionStorage cart, shows success toast, badge updates
   - Disabled until image is uploaded

8. **Product details accordion:**
   - Material info (substrate name, type)
   - Print area dimensions
   - Press profile summary (temp/dwell — for transparency)
   - Care instructions placeholder

---

## Cart

### Page: `/cart`

**Cart items list:**
- Each item (`CartItem.tsx`): product mockup thumbnail (small), name, size, quantity (editable), unit price, line total, remove button (X)
- Empty state: "Your cart is empty" with "Browse Products" link

**Cart summary:**
- Subtotal
- Estimated shipping: "Calculated at checkout"
- Total
- "Proceed to Checkout" button (orange, disabled in Phase 1 with tooltip "Checkout coming soon")

### Cart Storage (`lib/cart.ts`)

```typescript
interface CartItem {
  templateId: string;
  productName: string;
  size: string;
  quantity: number;
  unitPriceCents: number;
  imageDataUrl: string | null;  // base64 thumbnail for display
  placementMode: 'fit' | 'fill';
  addedAt: string;
}

function getCart(): CartItem[];
function addToCart(item: CartItem): void;
function updateQuantity(templateId: string, size: string, quantity: number): void;
function removeFromCart(templateId: string, size: string): void;
function clearCart(): void;
function getCartCount(): number;
function getCartTotal(): number;
```

All functions read/write `sessionStorage` under key `eagle_merch_cart`.

---

## Backend API

### New Route File: `src/routes/eagleMerch.ts`

Public endpoints (no auth required — customer-facing):

**`GET /v1/eagle/merch/catalog`** — product catalog

Query params: `category` (optional filter)

Joins `efos_garment_templates` with materials. Returns customer-friendly product list:
```json
{
  "ok": true,
  "products": [
    {
      "template_id": "tmpl-tshirt",
      "name": "Custom T-Shirt",
      "category": "tops",
      "product_type": "garment",
      "description": "Premium polyester sublimation t-shirt",
      "price_cents": 2499,
      "sizes": ["XS", "S", "M", "L", "XL", "2XL", "3XL"],
      "geometry_type": "flat",
      "print_area": { "width": 18, "height": 28 },
      "material_name": "Polyester Fabric"
    }
  ]
}
```

**`GET /v1/eagle/merch/catalog/:id`** — single product detail

Returns full template with size chart, material details, and press profile for display.

---

## Migration

### `db/migrations/430_merch_catalog_fields.sql`

```sql
ALTER TABLE efos_garment_templates ADD COLUMN display_price_cents INTEGER DEFAULT 1299;
ALTER TABLE efos_garment_templates ADD COLUMN customer_description TEXT;
ALTER TABLE efos_garment_templates ADD COLUMN display_image_url TEXT;
```

Seed prices for all 30 products.

---

## Files Summary

### New Files (15+)

| File | Purpose |
|------|---------|
| `web/eagle-merch/package.json` | Portal config, port 3850 |
| `web/eagle-merch/next.config.ts` | Next.js config |
| `web/eagle-merch/tsconfig.json` | TypeScript config |
| `web/eagle-merch/app/layout.tsx` | Light theme root layout |
| `web/eagle-merch/app/globals.css` | Consumer theme styles |
| `web/eagle-merch/app/page.tsx` | Catalog homepage |
| `web/eagle-merch/app/loading.tsx` | Loading skeleton |
| `web/eagle-merch/app/product/[id]/page.tsx` | Product configurator |
| `web/eagle-merch/app/cart/page.tsx` | Shopping cart |
| `web/eagle-merch/components/MerchHeader.tsx` | Header with nav + cart icon |
| `web/eagle-merch/components/MerchFooter.tsx` | Minimal footer |
| `web/eagle-merch/components/ProductCard.tsx` | Catalog grid card |
| `web/eagle-merch/components/ProductConfigurator.tsx` | Config panel |
| `web/eagle-merch/components/ProductPreview.tsx` | 2D product mockup |
| `web/eagle-merch/components/CartItem.tsx` | Cart list item |
| `web/eagle-merch/lib/cart.ts` | sessionStorage cart helpers |
| `src/routes/eagleMerch.ts` | Public catalog API |
| `db/migrations/430_merch_catalog_fields.sql` | Display fields + price seeds |

### Modified Files (1)

| File | Change |
|------|--------|
| `src/server.ts` | Register eagleMerch routes |

---

## What We're NOT Building (Phase 1)

- No user accounts / authentication
- No checkout / payment processing
- No order submission to production pipeline
- No design studio (text, shapes, layers, drag-to-reposition)
- No B2B bulk pricing
- No saved designs library
- No color/variant selector (single color per product)
- No real product photography (placeholder mockups)
- No server-side image upload (client-side only until order submission)
- No reviews / ratings
- No SEO / meta tags (can add later)

---

## Testing Strategy

**Backend:**
- Unit test: `GET /merch/catalog` returns 30 products with prices
- Unit test: category filter returns only matching products
- Unit test: `GET /merch/catalog/:id` returns full product detail

**Frontend:**
- Catalog grid renders product cards
- Category filter pills filter products
- Configurator loads product detail
- Size selector shows correct options per product type
- Image upload displays preview on product mockup
- Fit/Fill toggle changes preview
- Add to Cart saves to sessionStorage
- Cart page shows items with correct totals
- Quantity update and remove work correctly
