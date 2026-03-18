# Eagle Merch Accounts Phase 4 — Design Spec

**Date:** 2026-03-15
**Scope:** Customer accounts, order tracking, saved designs, email preferences for the Merch Studio
**Status:** Draft
**Series:** Merch Studio (Phase 4 of 4 — final phase)

---

## Overview

Add customer authentication, profile management, order history with production tracking timeline, saved designs library, reorder, and email notification preferences to the Eagle Merch Studio. Uses the existing ARC platform auth infrastructure (`@arc/shared/auth`) with `collector` identity type for merch customers.

**Builds on:** Phase 1 (catalog), Phase 2 (design studio), Phase 3A (checkout), Phase 3B (production routing).

---

## Authentication

### Infrastructure

- Use existing `@arc/shared/auth`: `LoginPage`, `useAuth`, `Providers`, `RouteGuard`
- Wrap portal layout in `<Providers>` for JWT token management
- Login page at `/login` with merch-specific theming (orange accent, "Eagle Merch" portal name)

### Signup

Extend the login page with a "Create Account" tab:
- Fields: full name, email, password, confirm password
- Calls `POST /v1/auth/register` with `identity_type: 'collector'`
- On success: auto-login + redirect to catalog

### Auth Requirements

| Page | Auth Required |
|------|--------------|
| Catalog (`/`) | No |
| Product configurator (`/product/[id]`) | No |
| Cart (`/cart`) | No |
| Checkout (`/checkout`) | No (guest or logged in) |
| Account (`/account/*`) | Yes |
| Save Design | Yes (prompt to login if guest) |

---

## Profile Page (`/account`)

Tab navigation at top: **Profile** / Orders / Designs / Settings

**Profile tab content:**
- Full name (editable)
- Email (read-only)
- Phone (editable)
- Saved shipping address:
  - Street, City, State, ZIP, Country
  - "Save Address" button
  - Auto-fills checkout form when logged in
- "Change Password" link → existing auth password change flow

**Data storage:** `shipping_address_json` and `notification_prefs_json` columns on `people` table.

---

## Order History (`/account/orders`)

Tab navigation: Profile / **Orders** / Designs / Settings

**Order list:**
- Newest first, paginated (20 per page)
- Each row: order # (first 8 chars), date, item count, total, status badge
- Status badges color-coded:
  - Confirmed: gray
  - Processing: orange
  - Shipped: blue
  - Delivered: green
  - Cancelled: red
- Click → order detail

---

## Order Detail (`/account/orders/[id]`)

Same info as confirmation page plus:

### Order Tracking Timeline

**Default: 4-stage simple view**
```
● Confirmed     Mar 15, 2:30 PM
● Processing    Mar 15, 2:31 PM
○ Shipped       —
○ Delivered     —
```

Past stages: filled green circle + timestamp
Current stage: pulsing orange circle
Future stages: empty gray circle + dash

**"Show production details" toggle → expanded view:**

Per-item breakdown showing each unit's production state:
```
Custom T-Shirt (M) — 3 units
  Unit 1: ● Queued → ● Transfer Print → ● Heat Press → ◉ Cooling → ○ QC → ○ Complete
  Unit 2: ● Queued → ◉ Transfer Print → ○ Heat Press → ○ Cooling → ○ QC → ○ Complete
  Unit 3: ● Queued → ○ Transfer Print → ○ Heat Press → ○ Cooling → ○ QC → ○ Complete
```

Uses `production_job_ids` JSON from `merch_order_items` → looks up each job's `production_state` from `efos_sublimation_jobs` (or `efos_print_jobs.status` for non-sublimation).

### Order Detail Actions

- **Reorder** button — adds same items back to cart with saved design data URLs, redirects to `/cart`
- **Print Receipt** — `window.print()`

---

## Saved Designs (`/account/designs`)

Tab navigation: Profile / Orders / **Designs** / Settings

### Design Library Grid

- 3-column grid of saved design cards
- Each card: design thumbnail (from `thumbnail_data_url`), design name, product name, date saved
- Actions per card: "Load" (opens in studio) / "Delete" (with confirmation)
- Empty state: "No saved designs yet. Start designing!" with link to catalog

### Save Design Flow

On the product configurator page (`/product/[id]`):
- New "Save Design" button alongside "Add to Cart"
- If not logged in: shows "Log in to save designs" prompt with login link
- If logged in: prompts for a design name → calls `POST /v1/eagle/merch/account/designs` with:
  - `template_id`
  - `design_name`
  - `design_json` (from `canvasHandle.serializeDesign()`)
  - `thumbnail_data_url` (from `canvasHandle.exportDesign()` at low resolution)
- Success toast: "Design saved!"

### Load Design Flow

From the saved designs grid, click "Load":
- Navigate to `/product/[templateId]?design=[designId]`
- Configurator page detects `?design=` query param
- Fetches design JSON via `GET /v1/eagle/merch/account/designs/:id`
- Calls `canvasHandle.loadDesign(json)` to restore the canvas state

---

## Email Notification Preferences (`/account/settings`)

Tab navigation: Profile / Orders / Designs / **Settings**

Toggle checkboxes:
- Order confirmation emails (default on)
- Production status updates (default on)
- Shipping notifications (default on)
- Marketing & promotions (default off)

Stored as JSON in `people.notification_prefs_json`:
```json
{
  "order_confirmation": true,
  "production_updates": true,
  "shipping_notifications": true,
  "marketing": false
}
```

No actual email sending — just stores preferences for when email infrastructure is wired.

---

## Updated Checkout

When a logged-in user reaches `/checkout`:
1. Auto-fill shipping fields from `shipping_address_json` on their profile
2. Link the order to their `person_id` (new column on `merch_orders`)
3. Order appears in their `/account/orders` history

Guest checkout continues to work unchanged.

---

## Updated Header

`MerchHeader` updated:
- If not logged in: "Sign In" link (right side, next to cart icon)
- If logged in: user avatar/initial circle + dropdown (Profile / Orders / Designs / Sign Out)

---

## Database Migration

```sql
-- Saved designs table
CREATE TABLE IF NOT EXISTS merch_saved_designs (
  design_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(person_id),
  template_id TEXT NOT NULL,
  design_name TEXT NOT NULL,
  design_json TEXT NOT NULL,
  thumbnail_data_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_merch_designs_person ON merch_saved_designs(person_id);

-- Link orders to accounts
ALTER TABLE merch_orders ADD COLUMN person_id TEXT;
CREATE INDEX IF NOT EXISTS idx_merch_orders_person ON merch_orders(person_id);

-- Profile extensions
ALTER TABLE people ADD COLUMN shipping_address_json TEXT;
ALTER TABLE people ADD COLUMN notification_prefs_json TEXT;
```

---

## Backend API

### New Route File: `src/routes/eagleMerchAccount.ts`

All endpoints require auth (JWT). Uses `request.actor.actor_person_id` for the logged-in user.

| Method | Path | Purpose |
|--------|------|---------|
| `GET` | `/eagle/merch/account/profile` | Get profile + shipping address |
| `PUT` | `/eagle/merch/account/profile` | Update name, phone, shipping address |
| `GET` | `/eagle/merch/account/orders` | Order history (linked by person_id) |
| `GET` | `/eagle/merch/account/orders/:id` | Order detail + per-item job statuses |
| `GET` | `/eagle/merch/account/designs` | Saved designs list |
| `POST` | `/eagle/merch/account/designs` | Save a design |
| `GET` | `/eagle/merch/account/designs/:id` | Single design (for loading into studio) |
| `DELETE` | `/eagle/merch/account/designs/:id` | Delete a saved design |
| `GET` | `/eagle/merch/account/settings` | Get notification prefs |
| `PUT` | `/eagle/merch/account/settings` | Update notification prefs |

---

## Files

### New Files (12)

| File | Purpose |
|------|---------|
| `db/migrations/433_merch_accounts.sql` | saved_designs table + person_id on orders + people columns |
| `src/routes/eagleMerchAccount.ts` | 10 auth-required account API endpoints |
| `web/eagle-merch/app/login/page.tsx` | Login/signup page |
| `web/eagle-merch/app/account/page.tsx` | Profile page |
| `web/eagle-merch/app/account/orders/page.tsx` | Order history |
| `web/eagle-merch/app/account/orders/[id]/page.tsx` | Order detail + tracking timeline |
| `web/eagle-merch/app/account/designs/page.tsx` | Saved designs library |
| `web/eagle-merch/app/account/settings/page.tsx` | Notification preferences |
| `web/eagle-merch/components/AccountNav.tsx` | Tab nav (Profile/Orders/Designs/Settings) |
| `web/eagle-merch/components/OrderTimeline.tsx` | 4-stage + expandable production detail |
| `web/eagle-merch/components/DesignCard.tsx` | Saved design thumbnail card |
| `web/shared/lib/api-client.ts` | Add eagleMerchAccount namespace (10 methods) |

### Modified Files (4)

| File | Change |
|------|--------|
| `web/eagle-merch/app/layout.tsx` | Add Providers wrapper for auth |
| `web/eagle-merch/components/MerchHeader.tsx` | Add Sign In / user dropdown |
| `web/eagle-merch/app/product/[id]/page.tsx` | Add "Save Design" button |
| `web/eagle-merch/app/checkout/page.tsx` | Auto-fill from saved profile + link person_id |

---

## What We're NOT Building

- No social login (Google/Apple/etc.)
- No email verification on signup
- No actual email sending (preferences stored only)
- No design sharing / public design links
- No design collaboration
- No order cancellation by customer
- No return/refund flow
- No wishlist / favorites

---

## Testing Strategy

**Backend:**
- Unit test: register creates collector account
- Unit test: profile CRUD works
- Unit test: orders list filtered by person_id
- Unit test: order detail includes job statuses from production_job_ids
- Unit test: design save/load/delete CRUD
- Unit test: settings JSON stored and retrieved correctly

**Frontend:**
- Login/signup flow works
- Profile page saves shipping address
- Order history shows past orders
- Order detail shows tracking timeline (4-stage)
- "Show production details" expands per-unit states
- Save Design saves and appears in library
- Load Design restores canvas state
- Reorder adds items back to cart
- Header shows Sign In / user dropdown based on auth state
- Checkout auto-fills from saved profile
