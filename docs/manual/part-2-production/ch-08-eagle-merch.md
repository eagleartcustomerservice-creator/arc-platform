---
chapter: 08
title: "Eagle Merch"
part: "2 — Production"
cluster: "Production"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 08 — Eagle Merch

**Part:** 2 — Production | **Cluster:** Production | **Last updated:** 2026-04-05

---

## 1. Overview

Eagle Merch Studio is the public-facing custom merchandise storefront at port 3850. Customers browse a catalog of over 150 product types across four categories — apparel, drinkware, home & décor, and accessories — and use a built-in design studio to upload artwork or create designs using text and template tools. Products are printed using dye-sublimation and shipped in 2–3 business days.

The storefront is partially public: the catalog, product pages, and design studio are accessible without an account. Checkout, order history, saved designs, and quote requests require authentication.

Eagle Merch also supports B2B workflows: bulk pricing tiers, quote requests for large orders, and roster-based personalization for team apparel with per-item customization.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Unauthenticated visitor** | Browse catalog, use design studio | Can add to cart; checkout requires login |
| **Customer (authenticated)** | Full — checkout, order history, saved designs, quotes | Standard buyer account |
| **B2B / Business account** | Full + bulk pricing tiers, Net 30 terms, quote requests | Unlocks B2B pricing when account type is verified |

Authentication uses the standard ARC JWT via `localStorage['arc_access_token']`. The checkout page auto-fills the address form from the authenticated user's profile. No capabilities are required beyond a valid login for buyer features.

---

## 3. Architecture

```
Browser (port 3850)
  layout.tsx              — Providers wrapper; no sidebar (public storefront)
  app/page.tsx            — Catalog home: hero, category highlights, product grid, how it works
  app/product/[id]/       — Product detail + design studio
  app/cart/               — Cart (localStorage-backed)
  app/checkout/           — Checkout form and order review
  app/order/[id]/         — Order confirmation and status
  app/account/            — Profile (auth-gated)
  app/account/orders/     — Order history (auth-gated)
  app/account/orders/[id]/— Order detail with timeline (auth-gated)
  app/account/quotes/     — Quote requests (auth-gated)
  app/account/designs/    — Saved designs (auth-gated)
  app/account/settings/   — Account settings (auth-gated)
  app/login/              — Login page
```

**Backend dependencies:**

| Route | Purpose |
|-------|---------|
| `GET /eagle/merch/catalog` | Full product catalog (template list with sizes and pricing) |
| `GET /eagle/merch/catalog/:id` | Single product/template detail |
| `GET /eagle/merch/pricing-tiers` | Bulk/B2B pricing tier thresholds |
| `POST /eagle/merch/quotes` | Submit a quote request |
| `POST /eagle/merch/orders` | Place an order (checkout) |
| `GET /eagle/merch/orders/:id` | Order status and detail |
| `GET /eagle/merch/account/orders` | Authenticated user's order history |
| `GET /eagle/merch/account/quotes` | Authenticated user's quote requests |
| `GET /eagle/merch/account/designs` | Authenticated user's saved designs |
| `POST /eagle/merch/account/designs` | Save a design |
| `GET /eagle/merch/account/designs/:id` | Load a saved design |
| `DELETE /eagle/merch/account/designs/:id` | Delete a saved design |
| `GET /eagle/merch/account/profile` | Authenticated user's profile (used for checkout pre-fill) |
| `PATCH /eagle/merch/account/profile` | Update profile |
| `GET /eagle/merch/account/settings` | Account settings |
| `PATCH /eagle/merch/account/settings` | Update account settings |
| `GET /api/eagle/merch/templates` | Design template library |
| `GET /api/eagle/merch/templates/:id` | Single design template |

The cart is entirely **client-side** — stored in `localStorage` via `lib/cart.ts` (`getCart`, `addToCart`, `updateQuantity`, `removeFromCart`, `getCartTotal`). No server state is involved until checkout.

---

## 4. Interface Walkthrough

### Header (MerchHeader)

Persistent sticky header present on all pages:
- **Brand** — "EAGLE" wordmark in orange with "Merch Studio" pill badge
- **Desktop nav** (centered) — four category links: Apparel, Drinkware, Home & Décor, Accessories (each links to `/?category=...`)
- **Auth/Cart area** (right):
  - When unauthenticated: "Sign In" link
  - When authenticated: avatar button (user's initial) → dropdown with Profile, Orders, Designs, Sign Out
  - Cart icon with badge showing item count (updates live from localStorage)
- **Mobile**: hamburger menu collapses nav and auth links; cart icon always visible

### Home / Catalog (`/`)

Five sections:

**Hero** — EAGLE Merch Studio headline with tagline "Premium dye-sublimation printing on apparel, drinkware, home décor, and accessories." Stats row: 10K+ Products Printed, 99.4% Quality Rating, 48hr Avg Turnaround, 150+ Product Types. CTAs: "Browse Products" (scrolls to product grid) and "How It Works" (scrolls to steps section).

**Category Highlights** — Four cards: Apparel (60+ styles), Drinkware (25+ styles), Home & Décor (40+ styles), Accessories (30+ styles). Each card links to the catalog filtered by that category.

**Product Catalog** — Filterable product grid. Filter pills: All, Apparel, Drinkware, Home & Décor, Accessories. Active filter is highlighted in orange. Product count shown. The grid loads from `GET /eagle/merch/catalog`; filtering is applied client-side. Each `ProductCard` shows the product name, starting price, and category. Clicking navigates to `/product/[template_id]`.

**How It Works** — Three-step process: (1) Choose Your Product, (2) Upload Your Design (PNG, PSD, TIFF), (3) We Print & Ship (2–3 business days).

**Why Eagle** (Features grid) — Six feature cards: Dye-Sublimation Printing, No Minimums, Design Studio, B2B & Bulk Pricing, Color Accuracy (ICC-profiled workflow), Premium Blanks (Bella+Canvas, Next Level).

### Product Detail + Design Studio (`/product/[id]`)

The product page is also the design studio. Layout:

**Left — Design Canvas**
- `DesignCanvas` renders the artwork preview with a live preview of the customer's design applied to the product shape.
- `ZoneSwitcher` — for multi-panel products (e.g., front/back/sleeve), switches which zone the customer is editing.
- `ZoneActions` — alignment, flip, delete, and other actions for the active zone.
- `ProductViewer` — optional 3D viewer (loaded dynamically from `@arc/shared/lib/product3d/ProductViewer`) showing a 3D mockup of the product with the applied design.
- `TemplatePicker` — browse and apply pre-built templates from `GET /api/eagle/merch/templates`.

**Right — Design Sidebar (DesignSidebar)**
Five tabs:
- **Upload** — drag-and-drop or browse for PNG, PSD, TIFF files to apply as the print design
- **Text** — add text layers with font, size, color, and style controls
- **Templates** — browse template library and apply a starting template
- **Layers** — layer list with visibility and reorder controls
- **Properties** — transform, position, and style settings for the selected layer

**Product configurator (below canvas):**
- Product details: name, material, print area dimensions (displayed in inches)
- Size selection: sizes with price per size (from `sizes[]` array on the product template)
- Placement mode: fit (scale to fit print area) or fill (crop to fill print area)
- Quantity
- "Add to Cart" button — adds the item to the localStorage cart with design metadata

**Pricing Tiers** — `PricingTiers` component loaded from `GET /eagle/merch/pricing-tiers`. Displays volume discount table for bulk orders.

**Quote Request** — `QuoteRequestForm` for B2B quote requests: quantity, notes, contact info. Submits to `POST /eagle/merch/quotes`.

**Roster Editor** — `RosterEditor` + `RosterPreview` for team/bulk orders. Customers can upload a roster of names and sizes; each entry gets an individually customized item.

**Design persistence** — authenticated users can save designs to `POST /eagle/merch/account/designs` and reload from `GET /eagle/merch/account/designs/:id`.

### Cart (`/cart`)

Cart items are read from localStorage. Each `CartItemCard` shows: product name, size, quantity, price, and delete button. Quantity can be updated inline. Subtotal computed from `getCartTotal()`. "Proceed to Checkout" link navigates to `/checkout`.

### Checkout (`/checkout`)

- **CheckoutForm** — shipping address fields auto-filled from `GET /eagle/merch/account/profile` when authenticated. Payment terms selector: pay_now or Net 30 (for eligible business accounts).
- **OrderReview** — summary of cart items, subtotal, shipping estimate, and total.
- Submitting places the order via `POST /eagle/merch/orders` (sends cart items, shipping address, payment terms). On success, redirects to `/order/[id]` and clears the cart (`clearCart()`).

### Order Confirmation (`/order/[id]`)

Loaded from `GET /eagle/merch/orders/:id`. Shows order number, status, items, shipping address, and estimated delivery. Uses an `OrderTimeline` component for status visualization.

### Account Section (auth-gated)

All account pages use the `AccountNav` tab bar: Profile, Orders, Quotes, Designs, Settings.

| Tab | Route | Content |
|-----|-------|---------|
| Profile | `/account` | Edit display name, contact info; synced with `GET/PATCH /eagle/merch/account/profile` |
| Orders | `/account/orders` | Order history list from `GET /eagle/merch/account/orders` |
| Order Detail | `/account/orders/[id]` | Full order detail with `OrderTimeline` status steps |
| Quotes | `/account/quotes` | Quote requests from `GET /eagle/merch/account/quotes` |
| Designs | `/account/designs` | Saved designs (via `DesignCard`) from `GET /eagle/merch/account/designs` |
| Settings | `/account/settings` | Account preferences via `GET/PATCH /eagle/merch/account/settings` |

---

## 5. Key Workflows

### Workflow 1 — Designing and Ordering a Custom Product

1. Navigate to Eagle Merch Studio at `http://localhost:3850`.
2. Browse the catalog — filter by category or scroll the full product grid.
3. Click a product card to open the design studio at `/product/[template_id]`.
4. In the **Upload** tab of the sidebar, drag your design file (PNG, PSD, or TIFF) into the upload area.
5. Use the canvas handles to position and scale your design within the print area. Switch zones if the product has multiple panels.
6. Select the size and quantity in the configurator panel.
7. Click **Add to Cart**. The item is saved to the cart (localStorage).
8. Click the cart icon to review the cart at `/cart`.
9. Click **Proceed to Checkout**. Sign in if prompted.
10. Confirm the shipping address (auto-filled from your profile), review the order, and submit.
11. After order placement, you are redirected to `/order/[id]` with the order confirmation.

### Workflow 2 — Using a Design Template

1. Open the design studio for a product.
2. In the **Templates** tab, browse the pre-built template gallery (loaded from `GET /api/eagle/merch/templates`).
3. Click a template to apply it to the active zone. The canvas updates with the template artwork.
4. Customize the template: swap text using the **Text** tab, adjust layers using **Layers**, or upload a logo using **Upload**.
5. Add to cart when satisfied.

### Workflow 3 — B2B Quote Request

1. Open a product page.
2. Enter the desired quantity in the **Pricing Tiers** section to see the volume price.
3. Fill in the **Quote Request Form**: quantity, product details, notes, and contact information.
4. Submit the form. The quote request is created via `POST /eagle/merch/quotes` and appears in your account under **Quotes**.
5. The lab will respond to the quote via the account quotes tab.

### Workflow 4 — Team/Roster Order

1. Open the product page (e.g., a custom jersey or team shirt).
2. In the **Roster Editor**, add rows for each team member: name and size.
3. The **Roster Preview** shows the personalized layout for each entry.
4. Add the roster to the cart. Each roster entry is processed as an individually customized item.

### Workflow 5 — Saving and Loading Designs

1. Open the design studio for a product and create or upload a design.
2. Sign in if not already authenticated.
3. Click **Save Design**. The design is saved to `POST /eagle/merch/account/designs`.
4. To reload a saved design: go to **Account → Designs** (`/account/designs`).
5. Click the saved design card. The design metadata is loaded back into the design studio for that product.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `web/eagle-merch/.env.local` | `http://localhost:3000` | Backend API base URL |
| Portal port | `web/eagle-merch/package.json` `dev` script | `3850` | Eagle Merch Studio port |
| Accepted design file types | `web/eagle-merch/components/ProductConfigurator.tsx` (hardcoded) | PNG, JPEG, SVG, WebP | File types accepted in the simple upload configurator |
| Design studio accepted types | `web/eagle-merch/components/design/UploadTab.tsx` | PNG, PSD, TIFF | Full studio upload types |
| Cart storage | `web/eagle-merch/lib/cart.ts` | `localStorage['eagle_merch_cart']` | Cart is entirely client-side; clears on `clearCart()` call at checkout completion |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Product grid shows "Could not load products" | `GET /eagle/merch/catalog` failed or returned an error | Start the backend with `npm run dev:api`. Confirm the merch catalog routes are registered in `src/server.ts`. |
| Design studio shows empty Templates tab | `GET /api/eagle/merch/templates` returning empty or error | Seed design templates in the database or confirm the route is registered. |
| "Add to Cart" does nothing | Design has no size selected or quantity is 0 | Select a size in the configurator before adding to cart. |
| Cart shows items but checkout redirects to login | User is not authenticated | The checkout auto-fills profile data and requires authentication to submit an order. Sign in at `/login`. |
| Checkout fails with "Failed to create order" | `POST /eagle/merch/orders` returned an error | Check the order payload — all required fields (items, shipping address) must be present. |
| Order confirmation page shows "Order not found" | The order ID in the URL does not match a record | The order may not have been created successfully. Check the network tab for the POST response at checkout. |
| Saved designs not appearing in account | User is not authenticated or `GET /eagle/merch/account/designs` returning an error | Sign in and confirm the backend is running. Designs require a valid JWT in the Authorization header. |
| Pricing Tiers panel does not load | `GET /eagle/merch/pricing-tiers` unavailable | If the endpoint is not yet implemented, the PricingTiers component renders empty. Confirm the route is registered. |
| 3D ProductViewer renders a blank square | Three.js or the geometry file failed to load | The ProductViewer is loaded dynamically. A blank `animate-pulse` placeholder shows until it loads. If it never loads, check the browser console for WebGL or fetch errors. |

---

## 8. Troubleshooting

**Problem:** Product catalog loads but all items show $0.00
**Check:** Does the `sizes` array on each catalog product contain `price_cents` values?
**Fix:** The catalog template must include `sizes` with `size_code`, `label`, and `price_cents`. If `price_cents` is 0 or missing, check the template records in the database — the pricing is stored per-size on the template.

---

**Problem:** Design file uploaded but the canvas shows a blank white preview
**Check:** Is the file a supported format (PNG, PSD, TIFF)? Is the file larger than expected?
**Fix:** The design canvas renders the upload as a data URL or blob URL. Very large files (>20MB) may fail to render in-browser. Resize to a smaller file before uploading for studio preview purposes.

---

**Problem:** "Proceed to Checkout" button is missing on the cart page
**Check:** Is the cart empty? The checkout button only renders when `items.length > 0`.
**Fix:** Add at least one item to the cart from a product page.

---

**Problem:** Checkout address form does not auto-fill even when signed in
**Check:** Is `GET /eagle/merch/account/profile` returning a profile with address fields?
**Fix:** The auto-fill calls the profile endpoint on mount using `localStorage['arc_access_token']`. If the token is expired or the profile has no address saved, the form renders empty. Fill in the address manually and save it to the profile via `/account`.

---

**Problem:** Roster editor shows empty table after uploading a roster file
**Check:** Is the roster file in the expected format (CSV with name and size columns)?
**Fix:** The `RosterEditor` component expects a specific column structure. Confirm the file format matches the expected roster template. The roster is parsed client-side — download the template from the Roster Editor if available.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Eagle Merch Studio** | The public-facing custom merchandise storefront at port 3850. Sells custom sublimation-printed products direct to customers. |
| **Product template** | A catalog entry representing a blank product (e.g., "Classic T-Shirt", "11oz Mug"). Defines the product type, category, print area dimensions, and available sizes with pricing. |
| **Design zone** | A printable area on a product (e.g., front, back, left sleeve). Multi-zone products allow separate designs per zone. |
| **Design canvas** | The interactive editor surface where customers position, scale, and customize artwork on the product shape. |
| **DesignSidebar** | The right-side tab panel in the design studio: Upload, Text, Templates, Layers, Properties. |
| **Design layer** | A single element in the design: an image, text string, or shape. Layers can be reordered, toggled visible/hidden, and independently transformed. |
| **Placement mode** | How the uploaded image is sized relative to the print area: `fit` (scale to fit within bounds) or `fill` (scale and crop to fill bounds). |
| **ProductViewer** | A 3D mockup viewer that renders the product with the applied design. Loaded dynamically from `@arc/shared/lib/product3d`. |
| **Cart** | The customer's pending order. Stored entirely in `localStorage` — no server state until checkout is submitted. |
| **Pricing Tiers** | Volume-based discount thresholds for bulk orders. Displayed on the product page. Loaded from `GET /eagle/merch/pricing-tiers`. |
| **Quote Request** | A B2B inquiry for a large or custom order. Submitted via `POST /eagle/merch/quotes`; tracked in the customer's account under Quotes. |
| **Roster** | A list of team members with individual name and size specifications. Used for bulk team apparel orders with per-item personalization. |
| **Dye-sublimation** | The print technology used by Eagle Merch. Ink is infused into the substrate using heat and pressure, producing permanent, vibrant color. |
| **No minimums** | Eagle Merch allows single-unit orders at the same quality as bulk runs. There is no minimum order quantity. |
| **B2B pricing** | Volume discount pricing available for business accounts. Unlocks Net 30 payment terms and tiered pricing at qualifying order quantities. |
| **MerchHeader** | The sticky header component present on all Eagle Merch pages. Contains the brand, category nav, auth state, and cart icon. |
| **AccountNav** | The tab navigation used on all `/account/*` pages: Profile, Orders, Quotes, Designs, Settings. |
