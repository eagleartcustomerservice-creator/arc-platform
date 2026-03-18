# Merch Accounts Phase 4 — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add customer accounts to Eagle Merch Studio — login/signup, profile with saved shipping, order history with production tracking timeline, saved designs library, reorder, and email notification preferences.

**Architecture:** Migration adds saved_designs table + person_id on orders + profile columns. New `eagleMerchAccount.ts` route file with 10 auth-required endpoints. Portal layout wrapped in `<Providers>` for JWT auth. 6 new pages (login, profile, orders, order detail, designs, settings) with shared AccountNav tabs. Design studio updated with "Save Design" button. Checkout updated to auto-fill from saved profile.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite, @arc/shared/auth

**Spec:** `docs/superpowers/specs/2026-03-15-merch-accounts-phase4-design.md`

---

### Task 1: Migration — saved designs + account columns

**Files:**
- Create: `db/migrations/433_merch_accounts.sql`

- [ ] **Step 1: Create the migration**

```sql
CREATE TABLE IF NOT EXISTS merch_saved_designs (
  design_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  template_id TEXT NOT NULL,
  design_name TEXT NOT NULL,
  design_json TEXT NOT NULL,
  thumbnail_data_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_merch_designs_person ON merch_saved_designs(person_id);

ALTER TABLE merch_orders ADD COLUMN person_id TEXT;
CREATE INDEX IF NOT EXISTS idx_merch_orders_person ON merch_orders(person_id);

ALTER TABLE people ADD COLUMN shipping_address_json TEXT;
ALTER TABLE people ADD COLUMN notification_prefs_json TEXT;
```

Check existing migration numbers — use next available.

- [ ] **Step 2: Commit**

```bash
git add db/migrations/433_merch_accounts.sql
git commit -m "feat(merch): migration — saved designs + account columns"
```

---

### Task 2: Create account API routes

**Files:**
- Create: `src/routes/eagleMerchAccount.ts`
- Modify: `src/server.ts`

- [ ] **Step 1: Create the route file**

Create `src/routes/eagleMerchAccount.ts` — Fastify plugin with 10 auth-required endpoints.

All endpoints use `request.actor.actor_person_id` for the logged-in user. Require auth via the existing auth plugin (routes registered inside the auth-protected scope).

**Profile:**
- `GET /eagle/merch/account/profile` — query `people` by person_id, return name, email, phone, shipping_address_json (parsed)
- `PUT /eagle/merch/account/profile` — update full_name, phone (optional), shipping_address_json on people table

**Orders:**
- `GET /eagle/merch/account/orders` — query `merch_orders WHERE person_id = ?` ORDER BY created_at DESC, LIMIT 20. Return list with item counts.
- `GET /eagle/merch/account/orders/:id` — query order + items. For each item with production_job_ids, look up job statuses from `efos_print_jobs` LEFT JOIN `efos_sublimation_jobs`. Return order with items + per-item job statuses.

**Designs:**
- `GET /eagle/merch/account/designs` — query `merch_saved_designs WHERE person_id = ?` ORDER BY created_at DESC
- `POST /eagle/merch/account/designs` — body: { template_id, design_name, design_json, thumbnail_data_url }. Insert new row. Return { ok: true, design_id }.
- `GET /eagle/merch/account/designs/:id` — single design with full design_json (for loading into studio). Verify person_id matches.
- `DELETE /eagle/merch/account/designs/:id` — delete if person_id matches. Return { ok: true }.

**Settings:**
- `GET /eagle/merch/account/settings` — return notification_prefs_json from people (default all-on if null)
- `PUT /eagle/merch/account/settings` — update notification_prefs_json on people

Register in `src/server.ts` — this needs to be inside the auth-protected scope (after the auth plugin). Read server.ts to find where auth-protected routes are registered.

- [ ] **Step 2: Commit**

```bash
git add src/routes/eagleMerchAccount.ts src/server.ts
git commit -m "feat(merch): account API — 10 auth-required endpoints"
```

---

### Task 3: Add account API to client + update checkout API

**Files:**
- Modify: `web/shared/lib/api-client.ts`
- Modify: `src/routes/eagleMerch.ts`

- [ ] **Step 1: Add eagleMerchAccount namespace to API client**

Add to the `api` object:

```typescript
  eagleMerchAccount: {
    getProfile: async (): Promise<any> => { return request('/eagle/merch/account/profile', { unwrapData: false }); },
    updateProfile: async (data: any): Promise<any> => { return request('/eagle/merch/account/profile', { method: 'PUT', body: data, unwrapData: false }); },
    getOrders: async (): Promise<any> => { return request('/eagle/merch/account/orders', { unwrapData: false }); },
    getOrder: async (orderId: string): Promise<any> => { return request(`/eagle/merch/account/orders/${encodeURIComponent(orderId)}`, { unwrapData: false }); },
    getDesigns: async (): Promise<any> => { return request('/eagle/merch/account/designs', { unwrapData: false }); },
    saveDesign: async (data: any): Promise<any> => { return request('/eagle/merch/account/designs', { method: 'POST', body: data, unwrapData: false }); },
    getDesign: async (id: string): Promise<any> => { return request(`/eagle/merch/account/designs/${encodeURIComponent(id)}`, { unwrapData: false }); },
    deleteDesign: async (id: string): Promise<any> => { return request(`/eagle/merch/account/designs/${encodeURIComponent(id)}`, { method: 'DELETE', unwrapData: false }); },
    getSettings: async (): Promise<any> => { return request('/eagle/merch/account/settings', { unwrapData: false }); },
    updateSettings: async (data: any): Promise<any> => { return request('/eagle/merch/account/settings', { method: 'PUT', body: data, unwrapData: false }); },
  },
```

- [ ] **Step 2: Update POST /orders to accept person_id**

In `src/routes/eagleMerch.ts`, update the POST /orders handler: if the request has an `actor` (authenticated), set `person_id = request.actor.actor_person_id` on the order. If guest, leave person_id null.

- [ ] **Step 3: Commit**

```bash
git add web/shared/lib/api-client.ts src/routes/eagleMerch.ts
git commit -m "feat(merch): account API client + person_id on orders"
```

---

### Task 4: Add auth to portal layout + login page

**Files:**
- Modify: `web/eagle-merch/app/layout.tsx`
- Create: `web/eagle-merch/app/login/page.tsx`

- [ ] **Step 1: Wrap layout in Providers**

Read the current layout.tsx. Add `<Providers>` wrapper from `@arc/shared/auth/Providers` around the children. This enables `useAuth()` across all pages.

```typescript
import { Providers } from '@arc/shared/auth/Providers';
```

Wrap `{children}` in `<Providers>`.

- [ ] **Step 2: Create login page**

Create `web/eagle-merch/app/login/page.tsx`:

```typescript
'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LoginPage } from '@arc/shared/auth';
import useAuth from '@arc/shared/hooks/useAuth';

export default function MerchLoginPage() {
  const router = useRouter();
  const { login, isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) router.push('/account');
  }, [isLoading, isAuthenticated, router]);

  async function handleLogin(identifier: string, password: string) {
    await login(identifier, password);
    router.push('/account');
  }

  return (
    <LoginPage
      portal="Eagle Merch"
      onLogin={handleLogin}
      theme="orange"
      identifierLabel="Email"
      identifierPlaceholder="you@example.com"
    />
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/app/layout.tsx web/eagle-merch/app/login/page.tsx
git commit -m "feat(merch): auth Providers + login page"
```

---

### Task 5: Create AccountNav + profile page

**Files:**
- Create: `web/eagle-merch/components/AccountNav.tsx`
- Create: `web/eagle-merch/app/account/page.tsx`

- [ ] **Step 1: Create AccountNav**

Tab navigation component. Props: `{ activeTab: 'profile' | 'orders' | 'designs' | 'settings' }`

4 tabs linking to: `/account` (Profile), `/account/orders` (Orders), `/account/designs` (Designs), `/account/settings` (Settings). Orange active state.

- [ ] **Step 2: Create profile page**

`'use client'` page. Requires auth (redirect to /login if not authenticated via `useAuth()`).

Fetches profile on mount. Editable fields: name, phone, shipping address (street/city/state/zip/country). "Save" button calls PUT /profile. Success toast.

Uses MerchHeader + MerchFooter + AccountNav.

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/AccountNav.tsx web/eagle-merch/app/account/page.tsx
git commit -m "feat(merch): AccountNav + profile page with saved shipping"
```

---

### Task 6: Create order history + order detail pages

**Files:**
- Create: `web/eagle-merch/app/account/orders/page.tsx`
- Create: `web/eagle-merch/app/account/orders/[id]/page.tsx`
- Create: `web/eagle-merch/components/OrderTimeline.tsx`

- [ ] **Step 1: Create OrderTimeline component**

Props: `{ orderStatus: string; items: Array<{ productName, size, quantity, productionJobIds, jobStatuses: Array<{ jobId, state }> }> }`

Renders:
1. Default 4-stage timeline (Confirmed → Processing → Shipped → Delivered)
2. "Show production details" toggle
3. Expanded: per-item, per-unit production state (queued → transfer_printing → heat_press → cooling → inspection → authentication → completed)

Reuse the visual pattern from `ProductionTimeline.tsx` in the eagle-portal (dots + lines + pulsing current state).

- [ ] **Step 2: Create order history page**

List of orders. Fetches via API. Each row: order #, date, items count, total, status badge. Click → /account/orders/[id].

- [ ] **Step 3: Create order detail page**

Fetches order with job statuses. Shows items, shipping, totals + OrderTimeline + Reorder button + Print Receipt.

Reorder: reads items, adds each back to cart via `addToCart()`, redirects to `/cart`.

- [ ] **Step 4: Commit**

```bash
git add web/eagle-merch/components/OrderTimeline.tsx web/eagle-merch/app/account/orders/page.tsx web/eagle-merch/app/account/orders/[id]/page.tsx
git commit -m "feat(merch): order history + detail with production tracking timeline"
```

---

### Task 7: Create saved designs page + DesignCard

**Files:**
- Create: `web/eagle-merch/components/DesignCard.tsx`
- Create: `web/eagle-merch/app/account/designs/page.tsx`

- [ ] **Step 1: Create DesignCard**

Props: `{ design: { design_id, template_id, design_name, thumbnail_data_url, created_at }; onLoad: () => void; onDelete: () => void }`

Card with thumbnail (or placeholder), design name, date, "Load" button (orange), "Delete" button (red text, with confirm).

- [ ] **Step 2: Create designs page**

Grid of DesignCards. Fetches via API. "Load" navigates to `/product/[templateId]?design=[designId]`. "Delete" calls API + removes from list. Empty state.

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/DesignCard.tsx web/eagle-merch/app/account/designs/page.tsx
git commit -m "feat(merch): saved designs library with load + delete"
```

---

### Task 8: Create settings page

**Files:**
- Create: `web/eagle-merch/app/account/settings/page.tsx`

- [ ] **Step 1: Create settings page**

Fetches notification prefs on mount. 4 toggle checkboxes. "Save" button. Defaults: order_confirmation=true, production_updates=true, shipping_notifications=true, marketing=false.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/app/account/settings/page.tsx
git commit -m "feat(merch): notification preferences page"
```

---

### Task 9: Update header, configurator, and checkout

**Files:**
- Modify: `web/eagle-merch/components/MerchHeader.tsx`
- Modify: `web/eagle-merch/app/product/[id]/page.tsx`
- Modify: `web/eagle-merch/app/checkout/page.tsx`

- [ ] **Step 1: Update MerchHeader with auth state**

Import `useAuth` from `@arc/shared/hooks/useAuth`. If authenticated: show user initial circle + dropdown (Profile, Orders, Designs, Sign Out). If not: show "Sign In" link to `/login`.

- [ ] **Step 2: Add "Save Design" button to configurator**

On the product page, add a "Save Design" button next to "Add to Cart". If not logged in: show prompt "Log in to save designs" with login link. If logged in: prompt for design name → call API → success toast.

Also: check for `?design=` query param on mount. If present, fetch design JSON and load into canvas via `canvasHandle.current.loadDesign(json)`.

- [ ] **Step 3: Update checkout to auto-fill from profile**

If logged in (`useAuth().isAuthenticated`): fetch profile on mount, auto-fill shipping fields from `shipping_address_json`. Also pass `person_id` in the order creation payload (the backend handler already supports it from Task 3).

- [ ] **Step 4: Verify build**

```bash
cd web/eagle-merch && npx next build 2>&1 | tail -20
```

- [ ] **Step 5: Commit**

```bash
git add web/eagle-merch/components/MerchHeader.tsx web/eagle-merch/app/product/[id]/page.tsx web/eagle-merch/app/checkout/page.tsx
git commit -m "feat(merch): header auth state + save design + checkout auto-fill"
```

---

### Task 10: Final verification

- [ ] **Step 1: Visual smoke test**

1. Visit catalog (not logged in) — should work, no auth required
2. Click "Sign In" → login page with orange theme
3. Create account (if signup is available) or log in
4. Profile page: update name + shipping address → save
5. Design a product → click "Save Design" → enter name → saved
6. Go to /account/designs → see saved design → click "Load" → canvas restores
7. Add to cart → checkout → shipping auto-filled from profile
8. Place order → confirmation page
9. Go to /account/orders → see the order → click it
10. Order detail: tracking timeline (4-stage) → "Show production details" → per-unit states
11. Click "Reorder" → items added to cart
12. Settings page: toggle notification prefs → save
