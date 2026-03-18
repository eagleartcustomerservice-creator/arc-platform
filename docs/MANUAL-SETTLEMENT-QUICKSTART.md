# Manual Settlement Quick Start Guide

**Purpose**: Enable offline payment settlement for Milestone 01 deployment without Stripe dependency.

**Status**: ✅ Production Ready (as of 2026-02-05)

---

## Overview

The manual settlement endpoint allows operators to settle marketplace orders using offline payment methods (checks, wire transfers, cash, etc.) without requiring Stripe integration.

This is the **primary payment method** for Milestone 01 MVP deployment. Stripe integration is optional and can be added later.

---

## Quick Example

```bash
# 1. Customer creates cart and adds items (public/authenticated)
POST /marketplace/cart
POST /marketplace/cart/{cart_id}/items

# 2. Customer initiates checkout
POST /marketplace/checkout
→ Returns checkout_session_id

# 3. Customer pays offline (check, wire, cash)
# ... customer sends payment ...

# 4. Operator manually settles order
POST /ops/marketplace/manual-settle
Authorization: Bearer {operator_token}
{
  "checkout_session_id": "session-abc-123",
  "payment_reference": "CHECK-789",
  "payment_method": "check",
  "notes": "Personal check received 2026-02-05, deposited same day"
}

→ Order settled, token transferred, ledger entries created ✅
```

---

## API Reference

### POST /ops/marketplace/manual-settle

**Authorization**: Requires `cap:ops.marketplace.settle`

**Purpose**: Settle a checkout session with a manual payment reference

**Request Body**:
```json
{
  "checkout_session_id": "session-abc-123",    // Required
  "payment_reference": "CHECK-789",             // Required: External reference
  "payment_method": "check",                    // Required: check|wire|cash|manual
  "notes": "Optional audit notes"               // Optional: For audit trail
}
```

**Response** (200 OK):
```json
{
  "ok": true,
  "message": "Order manually settled",
  "data": {
    "order_id": "order-xyz-456",
    "order_number": "ARC-2026-00042",
    "checkout_session_id": "session-abc-123",
    "buyer_person_id": "buyer1",
    "status": "confirmed",
    "total_usd": 150.00,
    "items": [...],
    "created_at": "2026-02-05T...",
    "settlement_method": "manual",
    "payment_method": "check",
    "payment_reference": "CHECK-789"
  }
}
```

**Payment Intent Format**: `manual:{method}:{reference}`
- Example: `manual:check:CHECK-789`
- Example: `manual:wire:WR20260205-001`
- Example: `manual:cash:CASH-IN-PERSON`

**Idempotency**: Calling multiple times with the same `checkout_session_id` returns the existing order (does not create duplicates).

**Error Responses**:
- `400 INVALID_REQUEST` - Missing required fields
- `404 NOT_FOUND` - Checkout session doesn't exist
- `400 SETTLEMENT_FAILED` - Cart empty, items unavailable, or other settlement error

---

### GET /ops/marketplace/checkout-sessions/:id

**Authorization**: Requires `cap:ops.marketplace.settle`

**Purpose**: Review checkout session before settlement

**Response** (200 OK):
```json
{
  "ok": true,
  "data": {
    "session_id": "session-abc-123",
    "cart_id": "cart-def-456",
    "person_id": "buyer1",
    "email": "buyer@example.com",
    "status": "pending",
    "total_usd": 150.00,
    "created_at": "2026-02-05T...",
    "cart": {
      "cart_id": "cart-def-456",
      "items": [
        {
          "cart_item_id": "item-1",
          "token_id": "token-123",
          "quantity": 1,
          "item_type": "digital_edition",
          "listing_price_usd": 150.00,
          "title": "Artwork Title",
          "creator_name": "Artist Name"
        }
      ]
    }
  }
}
```

---

## What Happens When You Settle

The manual settlement endpoint performs the **exact same actions** as Stripe webhook settlement:

1. ✅ **Creates marketplace order** with immutable items snapshot
2. ✅ **Transfers token ownership** to buyer
3. ✅ **Records token transfer** in `token_transfers`
4. ✅ **Creates financial transactions**:
   - Platform fee (10% default)
   - Artist royalty (if secondary sale)
   - Seller payout amount
5. ✅ **Updates listing status** to `sold`
6. ✅ **Enqueues print fulfillment** (if print order)
7. ✅ **Resets holder duration** for new owner (rewards)
8. ✅ **Optionally enqueues blockchain mint** (if enabled)

**Atomicity**: All actions occur in a database transaction. If any step fails, the entire settlement is rolled back.

---

## Payment Methods

Use consistent naming for audit purposes:

| payment_method | Description | Example Reference |
|----------------|-------------|-------------------|
| `check` | Personal/business check | `CHECK-789`, `CHK-2026-042` |
| `wire` | Wire transfer | `WR20260205-001`, `WIRE-ABC123` |
| `cash` | Cash payment | `CASH-IN-PERSON`, `CASH-2026-02-05` |
| `manual` | Other manual method | `MANUAL-PAYPAL-123` |

**Best Practice**: Use structured references that include:
- Payment type prefix
- Date (YYYYMMDD)
- Unique identifier

Examples:
- `CHECK-20260205-789`
- `WIRE-20260205-001`
- `CASH-20260205-INPERSON`

---

## Operator Workflow

### Standard Checkout Flow

```
1. Customer browses marketplace (public)
   GET /marketplace/discover
   GET /marketplace/search?q=landscape

2. Customer adds to cart (authenticated)
   POST /marketplace/cart (person_id: buyer1)
   → cart_id: "cart-123"

   POST /marketplace/cart/cart-123/items
   { token_id: "token-456", item_type: "digital_edition" }

3. Customer initiates checkout
   POST /marketplace/checkout
   { cart_id: "cart-123", email: "buyer@example.com" }
   → checkout_session_id: "session-789"
   → total_usd: 150.00

4. Customer contacts you for payment
   "I'd like to pay by check for session-789 ($150)"

5. You receive payment offline
   - Check arrives in mail
   - Wire transfer confirms
   - Cash payment in person

6. You manually settle (as operator)
   POST /ops/marketplace/manual-settle
   {
     "checkout_session_id": "session-789",
     "payment_reference": "CHECK-789",
     "payment_method": "check",
     "notes": "Check received 2026-02-05, deposited TD Bank"
   }

7. Settlement completes
   ✅ Order created (ARC-2026-00042)
   ✅ Token transferred to buyer
   ✅ Buyer can now access token
   ✅ Financial records created
```

---

## Idempotency & Safety

### Duplicate Prevention

The settlement endpoint is **idempotent**:
- Calling it multiple times with the same `checkout_session_id` returns the existing order
- Database constraints prevent duplicate orders/transfers/ledger entries
- Safe to retry on network errors or uncertainty

### Database Constraints (Migration 015)

```sql
-- One order per checkout session
UNIQUE INDEX idx_orders_checkout_session
  ON marketplace_orders(checkout_session_id)

-- One transfer per transaction
UNIQUE INDEX idx_transfers_token_transaction
  ON token_transfers(token_id, transaction_ref)

-- One ledger entry per payment+type+recipient
UNIQUE INDEX idx_financial_transactions_idempotency
  ON financial_transactions(external_reference, transaction_type, to_person_id)
```

### Settlement States

**Before Settlement**:
```
checkout_sessions.status = 'pending'
tokens.status = 'minted'
token_listings.status = 'active'
```

**After Settlement**:
```
checkout_sessions.status = 'completed'
tokens.status = 'sold'
token_listings.status = 'sold'
marketplace_orders.status = 'confirmed'
```

**Cannot Settle If**:
- Checkout session doesn't exist
- Session already completed
- Cart is empty
- Tokens no longer available (sold to someone else)
- Listing expired or cancelled

---

## Authorization

### Required Capability

```
cap:ops.marketplace.settle
```

### Token Issuance

```bash
POST /auth/token
{
  "person_id": "operator1",
  "caps_requested": ["cap:ops.marketplace.settle"]
}
```

### Who Should Have This Cap?

✅ **Trusted operators** processing payments
✅ **Finance team** reconciling transactions
✅ **Admin staff** with payment handling authority

❌ **NOT** regular customers
❌ **NOT** artists (unless also acting as operators)

---

## Testing

### Manual Test Script

```bash
# Run the quick test
node tests/manual-settlement.test.mjs

# Expected output:
# ✅ Manual settlement successful
# ✅ Idempotency works
# 🎉 All manual settlement tests passed
```

### Integration Test

```bash
# Full integration test suite includes settlement tests
npm run app:test

# Look for:
# ✅ Test 8b: Marketplace settlement -> print_fulfillment_queue
```

---

## Troubleshooting

### Error: "Checkout session not found"
- Verify the `checkout_session_id` is correct
- Check that checkout was created successfully

### Error: "Cart is empty or not found"
- Session may have expired (7 days)
- Cart items may have been removed

### Error: "Token is no longer listed for sale"
- Listing may have expired
- Token may have been sold to another buyer
- Listing may have been cancelled

### Error: "Listing is no longer available"
- Token sold to another buyer between checkout and settlement
- **Solution**: Contact buyer, issue refund, find alternative token

### Error: "StripeService is disabled"
- This error is expected when using `/marketplace/checkout`
- Use `/ops/marketplace/manual-settle` instead (bypass Stripe)

---

## Audit Trail

Every manual settlement is logged with:
- Settlement timestamp
- Operator person_id
- Payment method & reference
- Checkout session details
- Order number
- Total amount
- Optional notes

**View Audit Logs**:
```sql
SELECT * FROM marketplace_orders
WHERE checkout_session_id = 'session-789';

SELECT * FROM token_transfers
WHERE transaction_ref LIKE 'manual:%';

SELECT * FROM financial_transactions
WHERE external_reference LIKE 'manual:%';
```

---

## Migration to Stripe (Optional)

When ready to add Stripe:

1. Install Stripe package: `npm install stripe`
2. Replace `src/services/stripe.ts` stub with real implementation
3. Configure webhook endpoint with signature verification
4. Set `STRIPE_SECRET_KEY` environment variable
5. Test with Stripe test mode
6. Deploy Stripe integration

**Important**: Manual settlement will continue to work alongside Stripe. Keep it for:
- VIP customers with wire payments
- International customers without Stripe
- Edge cases or payment processor downtime

---

## See Also

- **Full Technical Report**: `docs/SPRINT-2026-02-05-COMPLETION.md`
- **Milestone 01 Spec**: `docs/MILESTONE-01-CERTIFIED-MASTER-TOKEN-LISTING.md`
- **CAPS Authorization**: `docs/CAPS.md` (section 5.4d)
- **Settlement Service**: `src/services/marketplace.ts:252` (settleOrder method)
- **Manual Routes**: `src/routes/manualSettlement.ts`

---

**Last Updated**: 2026-02-05
**Status**: Production Ready ✅
