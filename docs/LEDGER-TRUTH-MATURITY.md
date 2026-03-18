# Ledger Truth Maturity Guide

**Status:** Production-Ready
**Last Updated:** 2026-02-06
**Scope:** Financial ledger completeness, reporting determinism, and audit coverage

---

## Executive Summary

This document defines the requirements for **ledger truth maturity** in ARC Core - ensuring that all financial operations create complete, deterministic, and auditable ledger entries. This is a critical foundation for financial reporting, payout processing, and regulatory compliance.

### Key Principles

1. **Completeness:** Every financial event creates corresponding ledger entries
2. **Determinism:** Financial reports are reproducible at any point in time
3. **Balance:** All transactions adhere to double-entry bookkeeping
4. **Idempotency:** Ledger operations can be safely retried
5. **Audit:** Complete trail of who posted what, when, and why

---

## Ledger Architecture

### Double-Entry Bookkeeping

All financial transactions follow double-entry principles:
- Every transaction has at least 2 entries (debit + credit)
- Total debits MUST equal total credits
- Violations are rejected at runtime

### Account Structure

```
1xxx - Assets
  1000 - Cash (Stripe balance)
  1030 - Artist Escrow
  1040 - Platform Fee Escrow

2xxx - Liabilities
  2000 - Artist Royalties Payable
  2010 - Fulfillment Costs Payable

4xxx - Revenue
  4000 - Sales Revenue
  4010 - Platform Fee Revenue

5xxx - Expenses
  5000 - Stripe Processing Fees
  5010 - Fulfillment Costs
  5020 - Refund Expense
```

---

## Financial Event Coverage

### 1. Order Payment Received

**Trigger:** Customer payment succeeds (Stripe PaymentIntent)

**Ledger Entries:**
```typescript
// Dr. Cash $100.00
// Cr. Sales Revenue $100.00
ledger.postPaymentReceived(orderId, paymentIntentId, 10000);
```

**Required Fields:**
- `order_id` - Links to marketplace_orders
- `stripe_payment_intent_id` - Stripe reference
- Transaction ID - Idempotency key

**Audit Trail:**
- Who: `system` or `stripe-webhook`
- When: `posted_at` (ISO timestamp)
- Why: `description` = "Cash received from customer"

---

### 2. Stripe Processing Fees

**Trigger:** Stripe charge created (typically same time as payment)

**Ledger Entries:**
```typescript
// Dr. Stripe Processing Fees $2.90
// Cr. Cash $2.90
ledger.postStripeFees(orderId, chargeId, 290);
```

**Calculation:**
```
Fee = (amount * 0.029) + 30 cents
```

**Required Fields:**
- `order_id`
- `stripe_charge_id`

---

### 3. Platform Fee to Escrow

**Trigger:** Order settled, revenue splits calculated

**Ledger Entries:**
```typescript
// Dr. Platform Fee Escrow $10.00
// Cr. Platform Fee Revenue $10.00
ledger.postPlatformFee(orderId, 1000);
```

**Rate:** Configurable per artist (default 10% of item price)

**Required Fields:**
- `order_id`

---

### 4. Artist Royalty to Escrow

**Trigger:** Order settled, revenue splits calculated

**Ledger Entries:**
```typescript
// Dr. Artist Escrow $10.00
// Cr. Artist Royalties Payable $10.00
ledger.postArtistRoyalty(orderId, orderItemId, 1000);
```

**Rate:** Configurable per artist (default 10% of item price)

**Required Fields:**
- `order_id`
- `order_item_id` - Links to specific item
- Artist person_id in metadata

---

### 5. Fulfillment Costs

**Trigger:** Order settled, print job costed

**Ledger Entries:**
```typescript
// Dr. Fulfillment Costs $50.00
// Cr. Fulfillment Costs Payable $50.00
ledger.postTransaction([...], { order_id, order_item_id });
```

**Source:** Print job pricing calculation

**Required Fields:**
- `order_id`
- `order_item_id`

---

### 6. Artist Payout Execution

**Trigger:** Payout job processes pending royalties

**Ledger Entries:**
```typescript
// Dr. Artist Royalties Payable $100.00
// Cr. Cash $100.00
ledger.postPayoutExecution(payoutId, artistId, 10000);
```

**Required Fields:**
- `payout_id` - Links to payout_jobs table
- `payee_id` in metadata
- Stripe transfer ID (when applicable)

---

### 7. Refunds

**Trigger:** Order refund processed (full or partial)

**Ledger Entries:**
```typescript
// Dr. Sales Revenue $100.00 (reversal)
// Dr. Refund Expense $100.00 (actual refund)
// Cr. Cash $200.00 (total out)
ledger.postRefund(orderId, 10000, stripeRefundId);
```

**Special Case:** Refunds create offsetting revenue reversal

**Required Fields:**
- `order_id`
- `stripe_charge_id` (refund reference)

---

## Reporting Determinism

### Point-in-Time Balance Queries

All balance queries support `as_of` timestamps for historical reconstruction:

```typescript
// Get cash balance as of specific date
const balance = ledger.getAccountBalance('1000', { as_of: '2026-01-01T00:00:00Z' });
```

**Implementation:**
```sql
SELECT SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE -amount_cents END)
FROM ledger_entries
WHERE account_code = ?
  AND posted_at <= ?
```

### Audit Reports

All financial reports must be:
1. **Reproducible** - Same query, same result, any time
2. **Time-bounded** - Support date range filters
3. **Detailed** - Drill-down to individual transactions
4. **Verifiable** - Match external records (Stripe, etc.)

---

## Idempotency Guarantees

### Transaction-Level Idempotency

Every ledger transaction has a unique `transaction_id`:

```typescript
const transactionId = randomUUID();
ledger.postTransaction(entries, refs, { transaction_id: transactionId });

// Retry is safe - duplicate is detected and skipped
ledger.postTransaction(entries, refs, { transaction_id: transactionId });
```

**Check:**
```sql
SELECT transaction_id FROM ledger_entries WHERE transaction_id = ? LIMIT 1
```

If exists, transaction is already posted - return success immediately.

### Event-Level Idempotency

Financial events (order paid, payout executed) should use deterministic transaction IDs:

```typescript
// Deterministic ID based on order + event type
const txId = `order-${orderId}-payment`;
ledger.postPaymentReceived(orderId, paymentIntentId, amount, { transaction_id: txId });
```

---

## Validation Gates

### Gate 1: Ledger Completeness

**Check:** All settled orders have ledger entries

```sql
SELECT o.order_id
FROM marketplace_orders o
LEFT JOIN ledger_entries le ON o.order_id = le.order_id
WHERE o.status IN ('settled', 'completed')
  AND le.order_id IS NULL
```

**Expected:** Zero rows (100% coverage)

---

### Gate 2: Transaction Balance

**Check:** All transactions balance (debits = credits)

```sql
SELECT transaction_id, total_debits, total_credits
FROM v_unbalanced_transactions
```

**Expected:** Zero rows (all balanced)

---

### Gate 3: Payment Intent Coverage

**Check:** All payment intents have ledger entries

```sql
SELECT o.stripe_payment_intent_id
FROM marketplace_orders o
LEFT JOIN ledger_entries le ON o.stripe_payment_intent_id = le.stripe_payment_intent_id
WHERE o.stripe_payment_intent_id IS NOT NULL
  AND o.status IN ('settled', 'completed')
  AND le.stripe_payment_intent_id IS NULL
```

**Expected:** Zero rows

---

### Gate 4: Royalty Coverage

**Check:** All escrowed royalties have ledger entries

```sql
SELECT oi.order_item_id, oi.artist_royalty_cents
FROM order_items oi
LEFT JOIN ledger_entries le ON oi.order_item_id = le.order_item_id
WHERE oi.artist_royalty_cents > 0
  AND oi.payout_status = 'escrowed'
  AND le.order_item_id IS NULL
```

**Expected:** Zero rows

---

### Gate 5: Audit Field Completeness

**Check:** All ledger entries have audit metadata

```sql
SELECT COUNT(*) FROM ledger_entries
WHERE posted_by IS NULL OR posted_at IS NULL
```

**Expected:** Zero rows

---

## Backfill Procedures

### When Backfill is Needed

1. **Migration:** Existing orders without ledger entries
2. **Bug Fix:** Missing entries discovered in audit
3. **Data Import:** Historical data from legacy system

### Backfill Process

```typescript
// 1. Identify missing entries
const ordersWithoutLedger = db.prepare(`
  SELECT o.* FROM marketplace_orders o
  LEFT JOIN ledger_entries le ON o.order_id = le.order_id
  WHERE o.status = 'settled' AND le.order_id IS NULL
`).all();

// 2. For each order, reconstruct splits
for (const order of ordersWithoutLedger) {
  const splits = calculateSplitsFromOrder(order);

  // 3. Post with backfill metadata
  await postPaymentSplits(order.order_id, splits, {
    metadata: {
      backfill: true,
      backfill_date: new Date().toISOString(),
      backfill_reason: 'migration-2026-02-06'
    }
  });
}

// 4. Verify balances
const unbalanced = ledger.getUnbalancedTransactions();
if (unbalanced.length > 0) {
  throw new Error('Backfill created unbalanced transactions');
}
```

---

## Payout-Job Readiness

### Prerequisites

Before payouts can be processed, the ledger must have:

1. ✅ All order payments posted
2. ✅ All royalties escrowed (account 2000 has balance)
3. ✅ Artist person_id linked to ledger entries
4. ✅ Payout jobs table schema ready

### Payout Eligibility Query

```sql
SELECT
  le.metadata->>'payee_id' as artist_id,
  SUM(le.amount_cents) as pending_royalties_cents
FROM ledger_entries le
WHERE le.account_code = '2000'
  AND le.entry_type = 'credit'
  AND le.payout_id IS NULL
GROUP BY le.metadata->>'payee_id'
HAVING SUM(le.amount_cents) > 0
```

### Payout Execution

```typescript
// 1. Calculate net amount (royalties - fees)
const netAmount = pendingRoyalties - payoutFees;

// 2. Execute Stripe transfer
const transfer = await stripe.transfers.create({
  amount: netAmount,
  currency: 'usd',
  destination: artistStripeAccountId
});

// 3. Post ledger entry
ledger.postPayoutExecution(payoutId, artistId, netAmount, {
  metadata: {
    stripe_transfer_id: transfer.id,
    gross_royalties: pendingRoyalties,
    payout_fees: payoutFees
  }
});

// 4. Update payout_jobs table
db.prepare(`
  UPDATE payout_jobs
  SET status = 'completed',
      completed_at = datetime('now'),
      stripe_transfer_id = ?
  WHERE payout_id = ?
`).run(transfer.id, payoutId);
```

---

## Monitoring & Alerts

### Real-Time Monitoring

**Metrics to Track:**
1. Unbalanced transaction count (should be 0)
2. Orders without ledger entries (should be 0)
3. Ledger entry creation rate
4. Account balance changes
5. Failed ledger posts (log as errors)

### Alert Conditions

**Critical:**
- Unbalanced transaction detected
- Negative cash balance (1000 account)
- Order settled without ledger entry

**Warning:**
- Ledger post latency > 1 second
- Missing audit fields
- Unusual balance spike

---

## Production Checklist

Before deploying ledger changes to production:

- [ ] All gates pass (`node scripts/gate-ledger-*.mjs`)
- [ ] Backfill script tested on staging
- [ ] Monitoring dashboards configured
- [ ] Alert thresholds set
- [ ] Payout job infrastructure ready
- [ ] Reconciliation procedures documented
- [ ] Stripe Connect accounts verified

---

## Related Documentation

- `src/services/ledger.ts` - Core ledger service
- `src/services/paymentSplits.ts` - Revenue split calculations
- `src/services/payout.ts` - Payout job execution
- `db/migrations/024_financial_system.sql` - Ledger schema
- `scripts/gate-ledger-completeness.mjs` - Validation gate

---

**Generated:** 2026-02-06 (Sprint 6)
**Status:** Production-Ready
**Next Review:** Before payout system go-live
