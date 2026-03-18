# Merch Checkout Phase 3A — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add guest checkout flow to Eagle Merch Studio — shipping form, order review, order creation in DB, and confirmation page with printable receipt.

**Architecture:** Migration creates orders + order_items tables. Existing eagleMerch route file extended with POST /orders and GET /orders/:id. Frontend adds checkout page (single-page with shipping form + order review) and order confirmation page. Cart page's checkout button becomes active.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite

**Spec:** `docs/superpowers/specs/2026-03-15-merch-checkout-phase3a-design.md`

---

### Task 1: Migration — orders + order items tables

**Files:**
- Create: `db/migrations/431_merch_orders.sql`

- [ ] **Step 1: Create the migration**

```sql
CREATE TABLE IF NOT EXISTS merch_orders (
  order_id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT,
  shipping_address TEXT NOT NULL,
  shipping_city TEXT NOT NULL,
  shipping_state TEXT NOT NULL,
  shipping_zip TEXT NOT NULL,
  shipping_country TEXT NOT NULL DEFAULT 'US',
  subtotal_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed'
    CHECK (status IN ('confirmed','processing','shipped','delivered','cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_merch_orders_email ON merch_orders(customer_email);
CREATE INDEX IF NOT EXISTS idx_merch_orders_status ON merch_orders(status);

CREATE TABLE IF NOT EXISTS merch_order_items (
  item_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES merch_orders(order_id),
  template_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  size TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  line_total_cents INTEGER NOT NULL,
  design_data_url TEXT,
  placement_mode TEXT DEFAULT 'custom',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_merch_order_items_order ON merch_order_items(order_id);
```

- [ ] **Step 2: Commit**

```bash
git add db/migrations/431_merch_orders.sql
git commit -m "feat(merch): migration 431 — orders + order items tables"
```

---

### Task 2: Add order API endpoints + API client

**Files:**
- Modify: `src/routes/eagleMerch.ts`
- Modify: `web/shared/lib/api-client.ts`

- [ ] **Step 1: Add order endpoints to eagleMerch.ts**

Read the existing file. Add two endpoints:

**POST /eagle/merch/orders** — create order. Validate required fields (name, email, address, city, state, zip). Generate order_id + item_ids via randomUUID. Compute subtotal from items. Insert order + items. Return `{ ok: true, order_id }`.

**GET /eagle/merch/orders/:id** — order detail. Query order + items. Return `{ ok: true, order: { ...orderFields, items: [...] } }`. 404 if not found.

- [ ] **Step 2: Add to API client**

Add to `eagleMerch` namespace in `web/shared/lib/api-client.ts` (read the file to find where eagleMerch methods are):

```typescript
    createOrder: async (payload: any): Promise<any> => {
      return request('/eagle/merch/orders', { method: 'POST', body: payload, unwrapData: false });
    },
    getOrder: async (orderId: string): Promise<any> => {
      return request(`/eagle/merch/orders/${encodeURIComponent(orderId)}`, { unwrapData: false });
    },
```

- [ ] **Step 3: Commit**

```bash
git add src/routes/eagleMerch.ts web/shared/lib/api-client.ts
git commit -m "feat(merch): order API — POST create + GET detail"
```

---

### Task 3: Create CheckoutForm + OrderReview components

**Files:**
- Create: `web/eagle-merch/components/CheckoutForm.tsx`
- Create: `web/eagle-merch/components/OrderReview.tsx`

- [ ] **Step 1: Create CheckoutForm**

`'use client'` component. Props: `{ onSubmit: (data: ShippingData) => void; isSubmitting: boolean }`

Renders shipping form with all fields (name, email, phone, address, city, state, zip, country). Country as `<select>` with "United States" default. Inline validation on submit — required field errors shown in red below each field. Email format validated.

Consumer light theme styling: white bg inputs, gray-200 borders, rounded-lg, focus:border-orange-400.

- [ ] **Step 2: Create OrderReview**

`'use client'` component. Props: `{ items: CartItem[] }`

Reads from props (not from sessionStorage — parent passes items). Shows each item: thumbnail (if imageDataUrl), product name, size, qty, line total. Subtotal. Shipping "Free". Total in bold. "Edit Cart" link to `/cart`.

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/components/CheckoutForm.tsx web/eagle-merch/components/OrderReview.tsx
git commit -m "feat(merch): CheckoutForm + OrderReview components"
```

---

### Task 4: Create checkout page

**Files:**
- Create: `web/eagle-merch/app/checkout/page.tsx`

- [ ] **Step 1: Create the page**

`'use client'` page with MerchHeader + MerchFooter.

1. Load cart from `getCart()` on mount
2. If empty cart → show "Your cart is empty" with link to catalog
3. Three sections on one page: CheckoutForm + OrderReview + "Place Order" button
4. On submit:
   - Validate form
   - Build payload (customer + items from cart)
   - Call `api.eagleMerch.createOrder(payload)` (use raw fetch since portal has no api-client configured with auth)
   - On success: `clearCart()`, redirect to `/order/${orderId}`
   - On error: show error message
5. "Place Order" button disabled + spinner while submitting

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/app/checkout/page.tsx
git commit -m "feat(merch): checkout page — shipping + review + place order"
```

---

### Task 5: Create order confirmation page

**Files:**
- Create: `web/eagle-merch/app/order/[id]/page.tsx`

- [ ] **Step 1: Create the page**

`'use client'` page. Fetches order from API on mount.

Renders:
- Green check SVG icon + "Order Confirmed!" heading
- Order number in large mono text
- "We'll send updates to [email]" message
- Order details: items (name, size, qty, line total), shipping address, subtotal, shipping, total
- "Design Another" button → `/`
- "Print Receipt" link → `window.print()`
- Error state if order not found
- MerchHeader + MerchFooter

Print CSS: hide header/footer, show clean receipt layout.

- [ ] **Step 2: Commit**

```bash
git add web/eagle-merch/app/order/[id]/page.tsx
git commit -m "feat(merch): order confirmation page with printable receipt"
```

---

### Task 6: Enable checkout button on cart page

**Files:**
- Modify: `web/eagle-merch/app/cart/page.tsx`

- [ ] **Step 1: Enable the checkout button**

Read the current cart page. Find the "Proceed to Checkout" button (currently disabled with "Coming soon" tooltip). Change it to:
- Active link to `/checkout`
- Full orange styling (remove opacity-50 and cursor-not-allowed)
- Remove the "Coming soon" title/tooltip

- [ ] **Step 2: Verify build**

```bash
cd web/eagle-merch && npx next build 2>&1 | tail -10
```

- [ ] **Step 3: Commit**

```bash
git add web/eagle-merch/app/cart/page.tsx
git commit -m "feat(merch): enable Proceed to Checkout button on cart page"
```

---

### Task 7: Final verification

- [ ] **Step 1: Visual smoke test**

Open Merch Studio:
1. Add a product to cart (design something, add to cart)
2. Go to cart → click "Proceed to Checkout"
3. Fill in shipping form (name, email, address, etc.)
4. Verify order review shows correct items + totals
5. Click "Place Order" → verify redirect to confirmation page
6. Verify order number, items, shipping address on confirmation
7. Verify cart is empty after order
8. Click "Print Receipt" → verify print dialog
9. Click "Design Another" → back to catalog
