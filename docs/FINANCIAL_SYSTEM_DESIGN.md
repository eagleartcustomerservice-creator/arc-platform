# Financial System Architecture

## Overview

Phase 4 implements a **financial-grade payment system** with:
- Stripe Connect for marketplace splits
- Double-entry accounting ledger
- Automated royalty calculations
- Payout scheduling and reconciliation
- Dispute and refund workflows
- Full audit trail from events

---

## Table of Contents

1. [Architecture Principles](#architecture-principles)
2. [Payment Flow](#payment-flow)
3. [Ledger Design](#ledger-design)
4. [Stripe Connect Integration](#stripe-connect-integration)
5. [Split Calculations](#split-calculations)
6. [Payout System](#payout-system)
7. [Dispute & Refund Workflows](#dispute--refund-workflows)
8. [Reconciliation](#reconciliation)
9. [Database Schema](#database-schema)

---

## Architecture Principles

### 1. Money Math is Deterministic

- **All amounts in cents** (integers, no floating point)
- **Immutable ledger entries** (append-only)
- **Idempotent operations** (same input → same output)
- **Event-sourced** (reconstruct state from events)

### 2. Auditable

- **Double-entry bookkeeping** (every debit has a credit)
- **Invariants enforced** (accounts balance)
- **Full audit trail** (who, what, when, why)
- **Reproducible** (recalculate from source events)

### 3. Recoverable

- **Event spine integration** (financial events = domain events)
- **Point-in-time reconstruction** (rebuild ledger from events)
- **Dispute resolution** (trace money flow)
- **Tax reporting** (IRS 1099-K compliance ready)

---

## Payment Flow

### Process Chain

```
1. Customer Checkout
   ↓
2. Stripe Payment Intent Created
   ↓
3. Payment Captured
   ↓
4. Ledger Entries Posted (double-entry)
   ↓
5. Split Calculations
   - Platform Fee
   - Artist Royalty
   - Fulfillment Cost
   ↓
6. Escrow Hold (until shipment)
   ↓
7. Shipment Confirmed
   ↓
8. Release from Escrow
   ↓
9. Payouts Scheduled
   ↓
10. Payouts Executed (Stripe Connect)
    ↓
11. Reconciliation
```

### State Machine

```
Payment States:
- pending → authorized → captured → split → escrowed → released → paid_out
                    ↓
                 failed / refunded / disputed
```

---

## Ledger Design

### Double-Entry Accounting

Every transaction has **two sides**:

```
Debit (DR)  |  Credit (CR)
------------+-------------
Assets ↑    |  Liabilities ↑
Expenses ↑  |  Revenue ↑
            |  Equity ↑
```

### Account Types

```sql
-- Asset Accounts (DR normal balance)
1000  Cash - Stripe Balance
1010  Cash - Bank Account
1020  Accounts Receivable - Stripe Pending
1030  Escrow - Artist Payouts
1040  Escrow - Platform Fees

-- Liability Accounts (CR normal balance)
2000  Accounts Payable - Artists
2010  Accounts Payable - Fulfillment
2020  Stripe Fees Payable

-- Revenue Accounts (CR normal balance)
4000  Sales Revenue
4010  Platform Fee Revenue
4020  Shipping Revenue

-- Expense Accounts (DR normal balance)
5000  Stripe Processing Fees
5010  Fulfillment Costs
5020  Refunds Issued
```

### Ledger Entry Structure

```typescript
interface LedgerEntry {
  entry_id: string;              // UUID
  transaction_id: string;        // Groups debits/credits
  entry_type: 'debit' | 'credit';
  account_code: string;          // e.g., '1000'
  account_name: string;          // e.g., 'Cash - Stripe'
  amount_cents: number;          // Always positive
  currency: string;              // USD

  // References
  order_id?: string;
  order_item_id?: string;
  payout_id?: string;
  stripe_transaction_id?: string;

  // Audit
  posted_at: string;             // ISO timestamp
  posted_by: string;             // System or user
  description: string;
  metadata: JSON;

  // Reconciliation
  reconciled: boolean;
  reconciled_at?: string;
  reconciliation_id?: string;
}
```

### Transaction Invariants

```typescript
// Enforced at database level + application level
CONSTRAINT check_transaction_balanced AS (
  SELECT
    transaction_id,
    SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as total_dr,
    SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) as total_cr
  FROM ledger_entries
  GROUP BY transaction_id
  HAVING total_dr = total_cr
);
```

---

## Stripe Connect Integration

### Connect Account Types

```typescript
type ConnectAccountType = 'standard' | 'express' | 'custom';

// For artists:
// - 'express' (recommended): Stripe-hosted onboarding, easier
// - 'standard': Full control, artist manages own dashboard
```

### Onboarding Flow

```
1. Artist creates account
   ↓
2. POST /api/payments/connect/onboard
   - Creates Stripe Connect account
   - Returns onboarding link
   ↓
3. Artist completes Stripe onboarding
   - Verify identity
   - Add bank account
   - Agree to terms
   ↓
4. Webhook: account.updated
   - Mark artist as payout-enabled
   ↓
5. Artist can receive payouts
```

### Split Payment Methods

**Option 1: Destination Charges** (Recommended)
```typescript
// Charge customer, auto-transfer to connected account
const paymentIntent = await stripe.paymentIntents.create({
  amount: 10000,  // $100.00
  currency: 'usd',
  transfer_data: {
    destination: 'acct_artist_123',  // Artist's Connect account
    amount: 8500  // $85.00 (after platform fee)
  },
  application_fee_amount: 1500  // $15.00 platform fee
});
```

**Option 2: Separate Charges + Transfers** (More control)
```typescript
// 1. Charge customer
const charge = await stripe.charges.create({
  amount: 10000,
  currency: 'usd'
});

// 2. Transfer to artist (scheduled)
const transfer = await stripe.transfers.create({
  amount: 8500,
  currency: 'usd',
  destination: 'acct_artist_123',
  transfer_group: 'order_123'  // For reconciliation
});
```

---

## Split Calculations

### Revenue Split Formula

```
Customer Payment = Item Price + Shipping + Tax

Split:
1. Stripe Processing Fee = (Item Price * 0.029) + $0.30
2. Platform Fee = Item Price * PLATFORM_FEE_PERCENTAGE (default 10%)
3. Artist Royalty = Item Price * ARTIST_ROYALTY_PERCENTAGE (default 10%)
4. Fulfillment Cost = Actual print cost (from print_jobs table)
5. Net to Platform = Remainder

Where:
  Item Price = Base price set by artist
  Platform Fee = 10% of item price
  Artist Royalty = 10% of item price (goes to original artist if resale)
  Fulfillment = Variable based on print size/medium
```

### Example Calculation

```typescript
// Order: Fine Art Print, $100.00
const itemPrice = 10000;  // $100.00 in cents
const shippingFee = 1500;  // $15.00
const totalCharge = itemPrice + shippingFee;  // $115.00

// Splits
const stripeFee = Math.round(totalCharge * 0.029) + 30;  // $3.64
const platformFee = Math.round(itemPrice * 0.10);  // $10.00
const artistRoyalty = Math.round(itemPrice * 0.10);  // $10.00
const fulfillmentCost = 3500;  // $35.00 (from pricing config)

const netToPlatform = totalCharge - stripeFee - platformFee - artistRoyalty - fulfillmentCost;
// $115.00 - $3.64 - $10.00 - $10.00 - $35.00 = $56.36
```

### Ledger Entries for Payment

```sql
-- Transaction: Customer purchase
-- DR: Cash (Stripe) $115.00
-- CR: Sales Revenue $100.00
-- CR: Shipping Revenue $15.00

-- Transaction: Fees
-- DR: Stripe Processing Fees $3.64
-- CR: Cash (Stripe) $3.64

-- Transaction: Platform fee
-- DR: Escrow - Platform Fees $10.00
-- CR: Platform Fee Revenue $10.00

-- Transaction: Artist royalty
-- DR: Escrow - Artist Payouts $10.00
-- CR: Accounts Payable - Artists $10.00

-- Transaction: Fulfillment
-- DR: Fulfillment Costs $35.00
-- CR: Accounts Payable - Fulfillment $35.00
```

---

## Payout System

### Payout Schedule

```typescript
interface PayoutSchedule {
  schedule_type: 'manual' | 'daily' | 'weekly' | 'monthly';
  minimum_amount_cents: number;  // e.g., $25.00 = 2500
  day_of_week?: number;          // For weekly (0-6)
  day_of_month?: number;         // For monthly (1-31)
}

// Default: Weekly on Friday, $25 minimum
const defaultSchedule: PayoutSchedule = {
  schedule_type: 'weekly',
  minimum_amount_cents: 2500,
  day_of_week: 5  // Friday
};
```

### Payout Flow

```
1. Cron Job (daily)
   ↓
2. Query eligible payouts
   - Balance >= minimum
   - Account verified
   - No holds/disputes
   ↓
3. Create payout records
   - Group transactions
   - Calculate totals
   ↓
4. Execute Stripe transfers
   - Transfer to Connect account
   - Record transfer ID
   ↓
5. Post ledger entries
   - DR: Accounts Payable
   - CR: Cash (Stripe)
   ↓
6. Update payout status
   - pending → processing → paid
   ↓
7. Webhook: transfer.paid
   - Mark as reconciled
   ↓
8. Send notification
   - Email artist with details
```

### Payout Calculation

```typescript
// Calculate artist payout
const calculateArtistPayout = (artistId: string): PayoutSummary => {
  // Get all unpaid order items
  const items = db.prepare(`
    SELECT
      oi.order_item_id,
      oi.unit_price_cents,
      oi.quantity,
      o.created_at
    FROM order_items oi
    INNER JOIN orders o ON oi.order_id = o.order_id
    WHERE oi.artist_id = ?
      AND oi.payout_status = 'pending'
      AND o.status = 'delivered'
      AND o.created_at < datetime('now', '-7 days')  -- 7-day hold
  `).all(artistId);

  const totalCents = items.reduce((sum, item) => {
    const itemTotal = item.unit_price_cents * item.quantity;
    const artistShare = Math.round(itemTotal * ARTIST_ROYALTY_PERCENTAGE);
    return sum + artistShare;
  }, 0);

  return {
    artist_id: artistId,
    total_cents: totalCents,
    item_count: items.length,
    items
  };
};
```

---

## Dispute & Refund Workflows

### Refund Flow

```
1. Refund Requested
   - Customer initiates
   - Or admin issues
   ↓
2. Validate Refund
   - Check order status
   - Check payment status
   - Check refund policy
   ↓
3. Process Stripe Refund
   - Full or partial
   - Reason code
   ↓
4. Reverse Ledger Entries
   - DR: Sales Revenue (reversal)
   - CR: Cash (Stripe) (reversal)
   - DR: Refunds Issued (expense)
   - CR: Cash (Stripe)
   ↓
5. Adjust Payouts
   - Deduct from artist balance
   - If already paid, create debit balance
   ↓
6. Update Order Status
   - refunded / partially_refunded
   ↓
7. Emit Events
   - order.refunded
   - payment.refunded
```

### Chargeback Flow

```
1. Webhook: charge.dispute.created
   ↓
2. Create Dispute Record
   - Freeze funds
   - Hold artist payout
   ↓
3. Post Ledger Entries
   - DR: Disputes Reserve $X
   - CR: Cash (Stripe) $X
   ↓
4. Notify Stakeholders
   - Platform admin
   - Artist (if applicable)
   ↓
5. Evidence Submission Window
   - Upload proof of delivery
   - Shipping tracking
   - Customer communication
   ↓
6. Webhook: charge.dispute.closed
   - Won: Release reserve
   - Lost: Write off as expense
   ↓
7. Final Ledger Entries
   - If won: Reverse reserve
   - If lost: DR: Chargeback Losses
              CR: Disputes Reserve
```

### Refund Ledger Example

```sql
-- Original Sale: $100.00
INSERT INTO ledger_entries (transaction_id, entry_type, account_code, amount_cents, description)
VALUES
  ('txn_sale_123', 'debit', '1000', 10000, 'Cash - Customer payment'),
  ('txn_sale_123', 'credit', '4000', 10000, 'Sales Revenue');

-- Refund: $100.00
INSERT INTO ledger_entries (transaction_id, entry_type, account_code, amount_cents, description)
VALUES
  ('txn_refund_123', 'debit', '4000', 10000, 'Sales Revenue - Refund reversal'),
  ('txn_refund_123', 'debit', '5020', 10000, 'Refunds Issued'),
  ('txn_refund_123', 'credit', '1000', 10000, 'Cash - Refund to customer'),
  ('txn_refund_123', 'credit', '1000', 10000, 'Cash - Refund from revenue');
```

---

## Reconciliation

### Daily Reconciliation Process

```
1. Fetch Stripe Balance
   - Available balance
   - Pending balance
   ↓
2. Calculate Ledger Balance
   - Sum all Cash - Stripe entries
   ↓
3. Compare
   - Ledger balance = Stripe balance?
   ↓
4. If mismatch:
   - Generate variance report
   - Flag for review
   - Alert finance team
   ↓
5. Investigate Variance
   - Missing transactions?
   - Timing differences?
   - Fees not recorded?
   ↓
6. Post Adjusting Entries
   - Reconcile to Stripe
   ↓
7. Mark as Reconciled
   - Update ledger entries
   - Create reconciliation record
```

### Reconciliation Report

```typescript
interface ReconciliationReport {
  reconciliation_id: string;
  reconciliation_date: string;

  // Stripe
  stripe_available_balance_cents: number;
  stripe_pending_balance_cents: number;
  stripe_total_balance_cents: number;

  // Ledger
  ledger_balance_cents: number;

  // Variance
  variance_cents: number;
  variance_percentage: number;

  // Details
  unreconciled_transactions: Transaction[];
  missing_stripe_transactions: StripeTransaction[];

  // Status
  status: 'matched' | 'variance' | 'investigating' | 'resolved';
  notes?: string;
}
```

### Event-Sourced Reconstruction

```typescript
// Rebuild ledger from events
const rebuildLedgerFromEvents = (startDate: string, endDate: string) => {
  // Get all financial events
  const events = db.prepare(`
    SELECT * FROM domain_event
    WHERE event_type IN (
      'order.paid',
      'order.refunded',
      'payout.executed',
      'payment.disputed'
    )
    AND occurred_at BETWEEN ? AND ?
    ORDER BY occurred_at ASC
  `).all(startDate, endDate);

  // Clear ledger (or create new temp ledger)
  const tempLedger = new Map<string, number>();

  // Replay events
  for (const event of events) {
    const eventData = JSON.parse(event.event_data);

    switch (event.event_type) {
      case 'order.paid':
        postPaymentEntries(tempLedger, eventData);
        break;
      case 'order.refunded':
        postRefundEntries(tempLedger, eventData);
        break;
      case 'payout.executed':
        postPayoutEntries(tempLedger, eventData);
        break;
      // ... etc
    }
  }

  // Compare with actual ledger
  return validateLedgerState(tempLedger);
};
```

---

## Database Schema

### Ledger Tables

```sql
-- Ledger entries (append-only)
CREATE TABLE IF NOT EXISTS ledger_entries (
  entry_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  transaction_id TEXT NOT NULL,

  -- Entry details
  entry_type TEXT NOT NULL CHECK(entry_type IN ('debit', 'credit')),
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',

  -- References
  order_id TEXT,
  order_item_id TEXT,
  payout_id TEXT,
  stripe_transaction_id TEXT,

  -- Audit
  posted_at TEXT NOT NULL DEFAULT (datetime('now')),
  posted_by TEXT NOT NULL,
  description TEXT NOT NULL,
  metadata TEXT,  -- JSON

  -- Reconciliation
  reconciled INTEGER NOT NULL DEFAULT 0,
  reconciled_at TEXT,
  reconciliation_id TEXT,

  FOREIGN KEY (order_id) REFERENCES orders(order_id),
  FOREIGN KEY (payout_id) REFERENCES payouts(payout_id)
);

CREATE INDEX idx_ledger_transaction ON ledger_entries(transaction_id);
CREATE INDEX idx_ledger_account ON ledger_entries(account_code);
CREATE INDEX idx_ledger_posted_at ON ledger_entries(posted_at);
CREATE INDEX idx_ledger_reconciled ON ledger_entries(reconciled);

-- Chart of accounts
CREATE TABLE IF NOT EXISTS chart_of_accounts (
  account_code TEXT PRIMARY KEY,
  account_name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK(account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
  normal_balance TEXT NOT NULL CHECK(normal_balance IN ('debit', 'credit')),
  parent_account_code TEXT,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1,

  FOREIGN KEY (parent_account_code) REFERENCES chart_of_accounts(account_code)
);

-- Payouts
CREATE TABLE IF NOT EXISTS payouts (
  payout_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  payee_id TEXT NOT NULL,
  payee_type TEXT NOT NULL CHECK(payee_type IN ('artist', 'platform', 'fulfillment')),

  -- Amount
  gross_amount_cents INTEGER NOT NULL,
  fees_cents INTEGER NOT NULL DEFAULT 0,
  net_amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',

  -- Stripe
  stripe_connect_account_id TEXT,
  stripe_transfer_id TEXT,
  stripe_payout_id TEXT,

  -- Status
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'processing', 'paid', 'failed', 'cancelled')),

  -- Schedule
  scheduled_for TEXT,
  executed_at TEXT,
  failed_at TEXT,
  failure_reason TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL,

  FOREIGN KEY (payee_id) REFERENCES persons(person_id)
);

CREATE INDEX idx_payout_payee ON payouts(payee_id);
CREATE INDEX idx_payout_status ON payouts(status);
CREATE INDEX idx_payout_scheduled ON payouts(scheduled_for);

-- Payout items (many order_items per payout)
CREATE TABLE IF NOT EXISTS payout_items (
  payout_item_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  payout_id TEXT NOT NULL,
  order_item_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,

  FOREIGN KEY (payout_id) REFERENCES payouts(payout_id) ON DELETE CASCADE,
  FOREIGN KEY (order_item_id) REFERENCES order_items(order_item_id)
);

CREATE INDEX idx_payout_item_payout ON payout_items(payout_id);
CREATE INDEX idx_payout_item_order ON payout_items(order_item_id);

-- Reconciliations
CREATE TABLE IF NOT EXISTS reconciliations (
  reconciliation_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  reconciliation_date TEXT NOT NULL,

  -- Stripe balances
  stripe_available_balance_cents INTEGER NOT NULL,
  stripe_pending_balance_cents INTEGER NOT NULL,

  -- Ledger balance
  ledger_balance_cents INTEGER NOT NULL,

  -- Variance
  variance_cents INTEGER NOT NULL,
  variance_percentage REAL NOT NULL,

  -- Status
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('matched', 'variance', 'investigating', 'resolved')),
  notes TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reconciled_by TEXT,
  resolved_at TEXT,

  UNIQUE(reconciliation_date)
);

CREATE INDEX idx_reconciliation_date ON reconciliations(reconciliation_date);
CREATE INDEX idx_reconciliation_status ON reconciliations(status);

-- Disputes
CREATE TABLE IF NOT EXISTS payment_disputes (
  dispute_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  stripe_dispute_id TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL,
  charge_id TEXT NOT NULL,

  -- Amount
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',

  -- Details
  reason TEXT NOT NULL,
  status TEXT NOT NULL,
  evidence_due_by TEXT,

  -- Outcome
  won INTEGER,
  resolved_at TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (order_id) REFERENCES orders(order_id)
);

CREATE INDEX idx_dispute_order ON payment_disputes(order_id);
CREATE INDEX idx_dispute_status ON payment_disputes(status);
```

---

## Security Considerations

### 1. Idempotency Keys

```typescript
// Prevent duplicate charges
const paymentIntent = await stripe.paymentIntents.create({
  amount: 10000,
  currency: 'usd'
}, {
  idempotencyKey: `order_${orderId}_${timestamp}`
});
```

### 2. Amount Validation

```typescript
// Always validate amounts
const validateAmount = (amountCents: number): void => {
  if (amountCents < 50) {  // Stripe minimum: $0.50
    throw new Error('Amount below minimum');
  }
  if (amountCents > 99999999) {  // Stripe maximum: $999,999.99
    throw new Error('Amount exceeds maximum');
  }
  if (!Number.isInteger(amountCents)) {
    throw new Error('Amount must be integer (cents)');
  }
};
```

### 3. Webhook Verification

```typescript
// Verify Stripe webhook signatures
const verifyWebhook = (payload: string, signature: string): boolean => {
  try {
    stripe.webhooks.constructEvent(
      payload,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET!
    );
    return true;
  } catch (err) {
    return false;
  }
};
```

---

## Compliance

### Tax Reporting (1099-K)

```typescript
// Track reportable transactions
const getAnnual1099KData = (artistId: string, year: number) => {
  const transactions = db.prepare(`
    SELECT
      SUM(amount_cents) as total_cents,
      COUNT(*) as transaction_count
    FROM payouts
    WHERE payee_id = ?
      AND status = 'paid'
      AND strftime('%Y', executed_at) = ?
  `).get(artistId, year.toString());

  // IRS requires 1099-K if:
  // - More than $600 in payments (as of 2024)
  const requires1099K = transactions.total_cents >= 60000;

  return {
    artist_id: artistId,
    year,
    total_amount_cents: transactions.total_cents,
    transaction_count: transactions.transaction_count,
    requires_1099k: requires1099K
  };
};
```

---

## Next Steps

1. Implement ledger service
2. Stripe Connect onboarding flow
3. Split calculation engine
4. Payout scheduling system
5. Refund workflows
6. Reconciliation automation
7. Financial reporting dashboard

See implementation in Phase 4 code.
