# Merch B2B Phase 7 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add B2B capabilities — quantity pricing tiers, quote requests for 100+ units, org profiles with Net 30 invoicing, and team roster CSV upload with batch design personalization.

**Architecture:** Migration creates pricing tiers + quote requests + rosters tables + org columns. New B2B route file for quotes + rosters. Frontend adds tier pricing display, quote modal, roster editor/preview, and org profile fields. Checkout updated for Net 30.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite

**Spec:** `docs/superpowers/specs/2026-03-16-merch-b2b-phase7-design.md`

---

### Task 1: Migration — B2B tables + org fields

**Files:**
- Create: `db/migrations/436_merch_b2b.sql`

- [ ] **Step 1: Create migration**

```sql
-- Pricing tiers
CREATE TABLE IF NOT EXISTS merch_pricing_tiers (
  tier_id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  min_qty INTEGER NOT NULL,
  max_qty INTEGER,
  discount_pct REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO merch_pricing_tiers VALUES ('tier-standard', 'Standard', 1, 9, 0, 'active', 1, datetime('now'));
INSERT INTO merch_pricing_tiers VALUES ('tier-bulk-10', 'Bulk 10+', 10, 24, 10, 'active', 2, datetime('now'));
INSERT INTO merch_pricing_tiers VALUES ('tier-bulk-25', 'Bulk 25+', 25, 49, 15, 'active', 3, datetime('now'));
INSERT INTO merch_pricing_tiers VALUES ('tier-bulk-50', 'Bulk 50+', 50, 99, 20, 'active', 4, datetime('now'));

-- Quote requests
CREATE TABLE IF NOT EXISTS merch_quote_requests (
  quote_id TEXT PRIMARY KEY,
  person_id TEXT,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT,
  org_name TEXT,
  template_id TEXT,
  product_name TEXT,
  quantity INTEGER NOT NULL,
  design_data_url TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','quoted','accepted','declined','expired')),
  quoted_price_cents INTEGER,
  quoted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Rosters
CREATE TABLE IF NOT EXISTS merch_rosters (
  roster_id TEXT PRIMARY KEY,
  person_id TEXT,
  roster_name TEXT NOT NULL,
  template_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS merch_roster_entries (
  entry_id TEXT PRIMARY KEY,
  roster_id TEXT NOT NULL REFERENCES merch_rosters(roster_id),
  name TEXT NOT NULL,
  number TEXT,
  size TEXT NOT NULL DEFAULT 'M',
  sort_order INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Org profile fields
ALTER TABLE people ADD COLUMN org_name TEXT;
ALTER TABLE people ADD COLUMN tax_id TEXT;
ALTER TABLE people ADD COLUMN billing_address_json TEXT;
ALTER TABLE people ADD COLUMN payment_terms TEXT DEFAULT 'pay_now';

-- Add invoiced status to merch_orders
-- (SQLite can't alter CHECK, but the column is TEXT so we just use it)
```

Check existing migration numbers — use next available.

- [ ] **Step 2: Commit**

```bash
git add db/migrations/436_merch_b2b.sql
git commit -m "feat(merch): migration — B2B tables (tiers, quotes, rosters, org fields)"
```

---

### Task 2: Create B2B API routes

**Files:**
- Create: `src/routes/eagleMerchB2b.ts`
- Modify: `src/server.ts`
- Modify: `src/routes/routeMap.ts`
- Modify: `web/shared/lib/api-client.ts`

- [ ] **Step 1: Create B2B route file**

`src/routes/eagleMerchB2b.ts` — Fastify plugin with:

**Public:**
- `GET /merch/pricing-tiers` — list active tiers ordered by sort_order
- `POST /merch/quotes` — create quote request (public — guests can submit)

**Auth required:**
- `GET /merch/account/quotes` — list my quote requests by person_id
- `GET /merch/account/rosters` — list saved rosters
- `POST /merch/account/rosters` — save roster with entries (body: { roster_name, template_id, entries: [{ name, number, size }] })
- `GET /merch/account/rosters/:id` — roster with entries
- `DELETE /merch/account/rosters/:id` — delete roster + entries

Register in server.ts alongside other eagle merch routes.

- [ ] **Step 2: Add to route map**

```typescript
// Public
{ method: 'GET', path: '/eagle/merch/pricing-tiers', auth: { type: 'public' } },
{ method: 'POST', path: '/eagle/merch/quotes', auth: { type: 'public' } },
// Auth
{ method: 'GET', path: '/eagle/merch/account/quotes', auth: { type: 'bearer' } },
{ method: 'GET', path: '/eagle/merch/account/rosters', auth: { type: 'bearer' } },
{ method: 'POST', path: '/eagle/merch/account/rosters', auth: { type: 'bearer' } },
{ method: 'GET', path: '/eagle/merch/account/rosters/:id', auth: { type: 'bearer' } },
{ method: 'DELETE', path: '/eagle/merch/account/rosters/:id', auth: { type: 'bearer' } },
```

- [ ] **Step 3: Add to API client**

Add `eagleMerchB2b` namespace with: `getPricingTiers()`, `submitQuote(data)`, `getMyQuotes()`, `getMyRosters()`, `saveRoster(data)`, `getRoster(id)`, `deleteRoster(id)`.

- [ ] **Step 4: Commit**

```bash
git add src/routes/eagleMerchB2b.ts src/server.ts src/routes/routeMap.ts web/shared/lib/api-client.ts
git commit -m "feat(merch): B2B API — pricing tiers, quotes, rosters"
```

---

### Task 3: Create PricingTiers + QuoteRequestForm components

**Files:**
- Create: `web/eagle-merch/components/PricingTiers.tsx`
- Create: `web/eagle-merch/components/QuoteRequestForm.tsx`

- [ ] **Step 1: Create PricingTiers**

Props: `{ basePriceCents: number; quantity: number; onQuantityChange?: (qty: number) => void }`

Fetches tiers from `/api/eagle/merch/pricing-tiers` on mount. Renders a horizontal row showing each tier with calculated price. Active tier (matching current quantity) highlighted in orange. 100+ shows "Request Quote" instead of a price.

- [ ] **Step 2: Create QuoteRequestForm**

Props: `{ productName: string; templateId: string; quantity: number; designDataUrl?: string; onClose: () => void; onSuccess: () => void }`

Modal overlay. Form fields: name, email, phone, org name, quantity (pre-filled), notes textarea. Optional design attachment toggle (sends current canvas export). Submit → POST /api/eagle/merch/quotes. Success toast + close.

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/PricingTiers.tsx web/eagle-merch/components/QuoteRequestForm.tsx
git commit -m "feat(merch): PricingTiers display + QuoteRequestForm modal"
```

---

### Task 4: Create RosterEditor + RosterPreview

**Files:**
- Create: `web/eagle-merch/components/RosterEditor.tsx`
- Create: `web/eagle-merch/components/RosterPreview.tsx`

- [ ] **Step 1: Create RosterEditor**

Props: `{ onEntriesChange: (entries: Array<{ name: string; number: string; size: string }>) => void }`

Renders:
1. CSV upload drop zone (accepts .csv). Parse: detect Name/Number/Size columns from header. Populate entries.
2. Inline spreadsheet: rows of Name (text input) | Number (text input) | Size (select XS-3XL) | Delete X button. "Add Row" button at bottom.
3. Row count display: "12 entries"
4. "Clear All" button

State: `entries: Array<{ name, number, size }>`. Calls `onEntriesChange` on every change.

- [ ] **Step 2: Create RosterPreview**

Props: `{ entries: Array<{ name, number, size }>; productName: string; unitPriceCents: number; discountPct: number; onAddAllToCart: () => void }`

Renders a grid of cards — one per entry. Each card shows: name, number, size, unit price (with discount applied). Total at bottom. "Add All to Cart (N items)" button.

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/RosterEditor.tsx web/eagle-merch/components/RosterPreview.tsx
git commit -m "feat(merch): RosterEditor CSV/spreadsheet + RosterPreview grid"
```

---

### Task 5: Create quotes page + update org profile

**Files:**
- Create: `web/eagle-merch/app/account/quotes/page.tsx`
- Modify: `web/eagle-merch/app/account/page.tsx`
- Modify: `web/eagle-merch/components/AccountNav.tsx`

- [ ] **Step 1: Create quotes page**

List of quote requests. Fetch from `/api/eagle/merch/account/quotes`. Each row: product name, quantity, date, status badge (color-coded), quoted price (if quoted). AccountNav + MerchHeader + MerchFooter.

- [ ] **Step 2: Update AccountNav**

Add "Quotes" tab between "Orders" and "Designs": link to `/account/quotes`.

- [ ] **Step 3: Update profile page with org fields**

Add "Organization" section: org name, tax ID, billing address (street/city/state/zip/country), payment terms radio (Pay Now / Net 30 Invoice). Save via PUT profile.

- [ ] **Step 4: Commit**

```bash
git add web/eagle-merch/app/account/quotes/page.tsx web/eagle-merch/app/account/page.tsx web/eagle-merch/components/AccountNav.tsx
git commit -m "feat(merch): quotes page + org profile fields"
```

---

### Task 6: Integrate B2B into product page + checkout

**Files:**
- Modify: `web/eagle-merch/app/product/[id]/page.tsx`
- Modify: `web/eagle-merch/app/checkout/page.tsx`

- [ ] **Step 1: Add pricing tiers + roster + quote to product page**

1. Add `PricingTiers` component below quantity selector
2. When qty >= 100: replace "Add to Cart" with "Request Quote →" button that opens `QuoteRequestForm` modal
3. Add "Team Roster" toggle below the design area (garments only): when active, show `RosterEditor` + `RosterPreview`
4. "Add All to Cart" from roster: for each entry, export the design with personalized text, create a cart item with the entry's size

- [ ] **Step 2: Update checkout with Net 30**

Read profile on mount. If `payment_terms === 'net_30'`: show "Invoice Net 30" badge, change button to "Place Order (Net 30 Invoice)", set order status to 'invoiced' in the payload.

- [ ] **Step 3: Verify build**

```bash
cd web/eagle-merch && npx next build 2>&1 | tail -20
```

- [ ] **Step 4: Commit**

```bash
git add web/eagle-merch/app/product/[id]/page.tsx web/eagle-merch/app/checkout/page.tsx
git commit -m "feat(merch): integrate B2B — pricing tiers, roster, quote request, Net 30"
```

---

### Task 7: Final verification

- [ ] **Step 1: Visual smoke test**

1. Open a product → verify tier pricing display below quantity
2. Set qty to 15 → price updates with 10% discount
3. Set qty to 100 → "Request Quote" button appears
4. Click "Request Quote" → form modal → submit → success
5. Toggle "Team Roster" → CSV upload zone + spreadsheet appears
6. Add 3 roster rows → preview shows 3 personalized cards → "Add All to Cart"
7. Cart shows 3 items at bulk pricing
8. Profile → Organization section → fill org name + Net 30
9. Checkout → shows "Place Order (Net 30 Invoice)" → order status = invoiced
10. Account → Quotes → see submitted quote request
