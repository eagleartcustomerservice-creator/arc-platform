# Eagle Merch Checkout Phase 3A — Design Spec

**Date:** 2026-03-15
**Scope:** Guest checkout flow with order creation, single-page checkout, order confirmation
**Status:** Draft
**Series:** Merch Studio (Phase 3A of 4)

---

## Overview

Add a single-page checkout flow to the Eagle Merch Studio. Guest customers fill in shipping information, review their cart, and place an order. The order is saved to the database with all items and design images. A confirmation page shows the order details with a printable receipt.

No payment processing — orders are placed as "confirmed" and invoiced separately. No account required — guest checkout only (name + email + shipping address).

**Builds on:** Phase 1 (portal + catalog + cart) and Phase 2 (design studio).

---

## Checkout Page (`/checkout`)

Single-page layout with 3 sections on one scrollable page.

### Section 1: Shipping Information

Form fields:

| Field | Type | Required | Default |
|-------|------|----------|---------|
| Full Name | text | Yes | — |
| Email | email | Yes | — |
| Phone | tel | No | — |
| Street Address | text | Yes | — |
| City | text | Yes | — |
| State/Province | text | Yes | — |
| ZIP/Postal Code | text | Yes | — |
| Country | select | Yes | United States |

Form validation: required fields checked on submit, email format validated. Inline error messages below each field.

### Section 2: Order Review

Read cart from sessionStorage (`getCart()`):
- Each item: product design thumbnail (from `imageDataUrl`), product name, size, quantity, unit price, line total
- Subtotal (sum of all line totals)
- Shipping: "Free standard shipping" (hardcoded $0 for now)
- Order total = subtotal + shipping

"Edit Cart" link back to `/cart` if customer wants to make changes.

### Section 3: Place Order

- **"Place Order"** button — large, orange, full-width
- Helper text: "You will receive an order confirmation at your email address"
- Disabled + spinner while submitting
- Empty cart guard: if cart is empty, show "Your cart is empty" + link to catalog

### On Submit

1. Validate all required shipping fields
2. Read cart items from sessionStorage
3. `POST /v1/eagle/merch/orders` with:
   ```json
   {
     "customer": {
       "name": "...",
       "email": "...",
       "phone": "...",
       "address": "...",
       "city": "...",
       "state": "...",
       "zip": "...",
       "country": "US"
     },
     "items": [
       {
         "templateId": "tmpl-tshirt",
         "productName": "Custom T-Shirt",
         "size": "M",
         "quantity": 3,
         "unitPriceCents": 2499,
         "designDataUrl": "data:image/png;base64,...",
         "placementMode": "custom"
       }
     ]
   }
   ```
4. On success: clear sessionStorage cart, redirect to `/order/[orderId]`
5. On error: show error message, keep form state

---

## Order Confirmation Page (`/order/[id]`)

Fetches order from `GET /v1/eagle/merch/orders/:id`.

**Layout:**
- Green check icon + "Order Confirmed!" heading
- Order number displayed prominently (large mono text)
- "We'll send updates to [customer email]" message

**Order details:**
- Items list: product name, size, qty, line total (no design thumbnail — keep it simple)
- Shipping address (formatted)
- Subtotal, shipping, total

**Actions:**
- "Design Another" button → links to `/` (catalog)
- "Print Receipt" link → `window.print()` with print-friendly CSS

---

## Database

### Migration: `merch_orders` + `merch_order_items`

```sql
CREATE TABLE merch_orders (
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
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX idx_merch_orders_email ON merch_orders(customer_email);
CREATE INDEX idx_merch_orders_status ON merch_orders(status);

CREATE TABLE merch_order_items (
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
  created_at TEXT NOT NULL
);

CREATE INDEX idx_merch_order_items_order ON merch_order_items(order_id);
```

---

## Backend API

### Extend: `src/routes/eagleMerch.ts`

**`POST /eagle/merch/orders`** — create order

1. Validate required customer fields
2. Generate `order_id` (UUID)
3. Compute subtotal from items (sum of `unitPriceCents * quantity`)
4. Insert `merch_orders` row
5. For each item: generate `item_id` (UUID), compute `line_total_cents`, insert `merch_order_items` row
6. Return `{ ok: true, order_id }`

**`GET /eagle/merch/orders/:id`** — order detail

1. Query `merch_orders` by `order_id`
2. Query `merch_order_items` for the order
3. Return `{ ok: true, order: { ...orderFields, items: [...] } }`

Both endpoints are public (no auth — guest checkout).

---

## Cart Integration

The existing "Proceed to Checkout" button on `/cart` (currently disabled) becomes active and links to `/checkout`.

On successful order placement, `clearCart()` is called to empty the sessionStorage.

---

## Files

### New Files (5)

| File | Purpose |
|------|---------|
| `db/migrations/431_merch_orders.sql` | Orders + order items tables |
| `web/eagle-merch/app/checkout/page.tsx` | Single-page checkout |
| `web/eagle-merch/app/order/[id]/page.tsx` | Order confirmation |
| `web/eagle-merch/components/CheckoutForm.tsx` | Shipping address form with validation |
| `web/eagle-merch/components/OrderReview.tsx` | Cart summary for checkout |

### Modified Files (3)

| File | Change |
|------|--------|
| `src/routes/eagleMerch.ts` | Add POST /orders + GET /orders/:id |
| `web/shared/lib/api-client.ts` | Add createOrder + getOrder to eagleMerch |
| `web/eagle-merch/app/cart/page.tsx` | Enable "Proceed to Checkout" button → link to /checkout |

---

## What We're NOT Building

- No payment processing (invoiced separately)
- No account creation
- No order tracking page (Phase 4)
- No email confirmation (placeholder text only)
- No tax calculation
- No real shipping rates (free shipping placeholder)
- No address autocomplete
- No order editing after placement
- No admin order management view

---

## Testing Strategy

**Backend:**
- Unit test: POST /orders creates order + items with correct totals
- Unit test: GET /orders/:id returns full order with items
- Unit test: missing required fields returns 400

**Frontend:**
- Checkout form validates required fields
- Empty cart shows guard message
- Order review shows correct items and totals
- Place Order button disabled while submitting
- Successful order clears cart and redirects to confirmation
- Confirmation page shows order number and details
- Print Receipt triggers window.print
