# Merch B2B Features Phase 7 — Design Spec

**Date:** 2026-03-16
**Scope:** Bulk pricing tiers, quote request system, organization profiles, and team roster batch personalization
**Status:** Draft
**Series:** Merch Studio (Phase 7)

---

## Overview

Add B2B capabilities to the Eagle Merch Studio: automatic quantity pricing tiers (10-99 units), quote request system for 100+ units, organization billing profiles with Net 30 invoicing, and team roster CSV upload with batch design personalization.

**Builds on:** Phase 4 (customer accounts), Phase 6 (multi-zone design).

---

## 1. Quantity Pricing Tiers

### Tier Structure

| Tier | Quantity | Discount | Example ($24.99 base) |
|------|----------|----------|----------------------|
| Standard | 1-9 | 0% | $24.99 |
| Bulk 10+ | 10-24 | 10% | $22.49 |
| Bulk 25+ | 25-49 | 15% | $21.24 |
| Bulk 50+ | 50-99 | 20% | $19.99 |
| Enterprise | 100+ | Custom | Request Quote |

### Database Table

```sql
CREATE TABLE merch_pricing_tiers (
  tier_id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  min_qty INTEGER NOT NULL,
  max_qty INTEGER,
  discount_pct REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

Seeded with 4 tiers. `max_qty = NULL` for the last tier (50-99 has max 99, 100+ triggers quote).

### Frontend Display

**Product configurator:** below the quantity selector, show tier pricing table:
```
1-9: $24.99  ·  10+: $22.49  ·  25+: $21.24  ·  50+: $19.99  ·  100+: Request Quote
```
Active tier highlighted in orange based on current quantity.

**Cart + checkout:** unit price reflects the tier discount. Subtotal updated.

**100+ quantity:** "Add to Cart" button changes to "Request Quote →" which opens the quote request form.

---

## 2. Quote Request System

### Database Table

```sql
CREATE TABLE merch_quote_requests (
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
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'quoted', 'accepted', 'declined', 'expired')),
  quoted_price_cents INTEGER,
  quoted_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### Quote Request Form (`QuoteRequestForm.tsx`)

Modal that appears when customer sets quantity to 100+:
- Pre-filled: product name, quantity, customer info (if logged in)
- Additional fields: organization name, phone, special requirements (textarea)
- Optional: attach current design (exports canvas PNG)
- Submit → `POST /eagle/merch/quotes`
- Success: "Quote request submitted! We'll contact you within 24 hours."

### Quote History (`/account/quotes`)

List of quote requests with status badges:
- Pending (gray), Quoted (orange), Accepted (green), Declined (red), Expired (gray)
- Each shows: product, quantity, date, status, quoted price (if quoted)

### API

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/eagle/merch/quotes` | Submit quote request (public — works for guests too) |
| `GET` | `/eagle/merch/account/quotes` | List my quote requests (auth required) |

---

## 3. Organization Profile

### Database Changes

```sql
ALTER TABLE people ADD COLUMN org_name TEXT;
ALTER TABLE people ADD COLUMN tax_id TEXT;
ALTER TABLE people ADD COLUMN billing_address_json TEXT;
ALTER TABLE people ADD COLUMN payment_terms TEXT DEFAULT 'pay_now' CHECK (payment_terms IN ('pay_now', 'net_30'));
```

### Profile Page Update

Add "Organization" section to `/account` profile:
- Organization Name (text input)
- Tax ID (text input, optional)
- Billing Address (street/city/state/zip/country — separate from shipping)
- Payment Terms: "Pay Now" (default) / "Net 30 Invoice" (B2B)

### Checkout Update

When payment terms = `net_30`:
- "Place Order" button text changes to "Place Order (Invoice Net 30)"
- Order created with `status: 'invoiced'` instead of `'confirmed'`
- Confirmation page shows "Invoice will be sent to your billing email"
- No payment collected at checkout

---

## 4. Team Roster

### Database Tables

```sql
CREATE TABLE merch_rosters (
  roster_id TEXT PRIMARY KEY,
  person_id TEXT,
  roster_name TEXT NOT NULL,
  template_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE merch_roster_entries (
  entry_id TEXT PRIMARY KEY,
  roster_id TEXT NOT NULL REFERENCES merch_rosters(roster_id),
  name TEXT NOT NULL,
  number TEXT,
  size TEXT NOT NULL DEFAULT 'M',
  sort_order INTEGER DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### Roster Editor (`RosterEditor.tsx`)

Inline spreadsheet-style editor with CSV upload:

**CSV Upload:**
- Drop zone for CSV file (columns: Name, Number, Size)
- Auto-detect column mapping (header row)
- Validate: name required, size must be valid (XS-3XL)
- Preview parsed data before importing

**Inline Editor:**
- Spreadsheet grid: Name | Number | Size columns
- "Add Row" button at bottom
- Editable cells (click to edit)
- Delete row button per row
- Drag to reorder (or up/down buttons)
- Row count display

**Save Roster:** if logged in, save roster for reuse (name + template association)

### Roster Preview (`RosterPreview.tsx`)

After roster is populated:
- Grid of design previews (one per roster entry)
- Each preview: the current canvas design with the roster name/number inserted as text
- Implementation: for each roster entry, clone the canvas JSON, find text objects marked as `data.rosterField: 'name'` or `data.rosterField: 'number'`, replace their text content, render a thumbnail
- Customer reviews all variations
- "Add All to Cart" button — adds one cart item per roster entry (each with its own personalized design export + specific size)

### Roster Integration in Product Page

Add a "Team Roster" section below the design canvas (visible for garment products only):
- Toggle: "Individual" (default) / "Team Roster" mode
- When Team Roster is active: RosterEditor appears
- Designer marks text objects as roster fields: in the Properties tab, a "Roster Field" dropdown: None / Name / Number
- "Preview Roster" button generates all variations via RosterPreview
- "Add All to Cart" replaces the normal "Add to Cart"

### API

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/eagle/merch/account/rosters` | List saved rosters |
| `POST` | `/eagle/merch/account/rosters` | Save roster |
| `GET` | `/eagle/merch/account/rosters/:id` | Get roster with entries |
| `DELETE` | `/eagle/merch/account/rosters/:id` | Delete roster |

---

## Files

### New Files (8)

| File | Purpose |
|------|---------|
| `db/migrations/436_merch_b2b.sql` | Pricing tiers + quote requests + rosters + org fields |
| `src/routes/eagleMerchB2b.ts` | Quote + roster API endpoints |
| `web/eagle-merch/components/PricingTiers.tsx` | Tier pricing display |
| `web/eagle-merch/components/QuoteRequestForm.tsx` | Quote request modal |
| `web/eagle-merch/components/RosterEditor.tsx` | CSV upload + inline spreadsheet |
| `web/eagle-merch/components/RosterPreview.tsx` | Grid preview of personalized designs |
| `web/eagle-merch/app/account/quotes/page.tsx` | Quote history page |
| `web/eagle-merch/components/design/PropertiesTab.tsx` | Add "Roster Field" dropdown |

### Modified Files (6)

| File | Change |
|------|--------|
| `src/routes/routeMap.ts` | Add B2B routes (quotes public, rosters auth) |
| `src/server.ts` | Register eagleMerchB2b routes |
| `web/shared/lib/api-client.ts` | Add quote + roster API methods |
| `web/eagle-merch/app/product/[id]/page.tsx` | Add pricing tiers + roster mode + quote request trigger |
| `web/eagle-merch/app/checkout/page.tsx` | Add Net 30 invoice option |
| `web/eagle-merch/app/account/page.tsx` | Add org profile fields |

---

## What We're NOT Building

- No admin UI for quote management (DB query for now)
- No multi-user org accounts (single user per org)
- No role-based access control
- No automated quote generation
- No payment processing (Pay Now is still placeholder, Net 30 is invoiced)
- No purchase order upload
- No contract/agreement signing
- No roster role/position fields (Name/Number/Size only)

---

## Testing Strategy

**Pricing tiers:**
- Tier lookup returns correct discount for qty 1, 15, 30, 75
- Cart total reflects tier discount
- 100+ qty triggers quote mode

**Quote requests:**
- POST creates quote with correct status
- GET returns user's quotes filtered by person_id

**Org profile:**
- PUT updates org_name, tax_id, billing_address, payment_terms
- Checkout shows Net 30 option when payment_terms = 'net_30'
- Order status = 'invoiced' for Net 30

**Roster:**
- CSV parse extracts Name/Number/Size columns
- Inline editor add/edit/delete rows work
- Preview generates correct number of design variations
- Add All to Cart creates correct number of cart items with personalized designs
