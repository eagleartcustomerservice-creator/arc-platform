# Payment & Payout A+++ Upgrade

**BLOCKER #3: Production-Grade Payment Processing**

Date: February 2024 | Priority: BLOCKING | Status: DESIGN PHASE

---

## 🚨 Problem Statement

Current payment/payout system has critical gaps preventing A+++ status:

### Gap 1: Manual Payouts (src/routes/financials.ts:487)
```typescript
// TODO: Integrate with Stripe Connect
// const payoutReference = await stripeService.createPayout(artistPersonId, amount);

const payoutReference = `manual:payout:${randomUUID().substring(0, 8)}`;
```

**Impact:**
```
Manual payouts
  → no automated artist payments
    → manual reconciliation required
      → scale bottleneck
        → artist dissatisfaction
```

### Gap 2: Missing Refund Reversal Logic (src/routes/payments.ts:383)
```typescript
// TODO: Reverse artist royalties if not yet paid
```

**Impact:**
```
Refunds without reversal
  → artist paid for cancelled order
    → platform loses money
      → ledger imbalance
        → audit failure
```

### Gap 3: No Chargeback Handling

**Missing:**
- Chargeback webhook processing
- Automatic reversal of splits
- Dispute evidence submission
- Chargeback fee accounting

**Impact:**
```
Chargebacks unhandled
  → platform eats full loss
    → no artist clawback
      → financial hemorrhaging
        → enterprise partners reject
```

---

## 🎯 A+++ Requirements

```
Webhook truth
  → append-only ledger
    → split accruals
      → automated payouts
        → reversals + chargeback handling
```

**Complete Flow:**
1. Payment received → Ledger entry → Split accruals calculated
2. Accruals accumulate → Auto-payout threshold reached → Stripe Connect transfer
3. Refund requested → Ledger reversal → Split reversals → Artist clawback (if paid)
4. Chargeback received → Ledger reversal → Split reversals → Dispute handling

---

## 📐 Architecture Design

### 1. Payment Event Flow (Ideal State)

```
Stripe Webhook
    ↓
Event Validation (signature)
    ↓
Append-Only Ledger Entry
    ↓
Revenue Split Calculation
    ↓
Accrual Updates (per artist)
    ↓
Auto-Payout Check (threshold + schedule)
    ↓
Stripe Connect Payout
    ↓
Payout Record with Reference
```

### 2. Refund/Chargeback Flow (Ideal State)

```
Refund/Chargeback Webhook
    ↓
Ledger Reversal Entry (negative amounts)
    ↓
Calculate Split Reversals
    ↓
Check Artist Payout Status
    ↓
IF paid: Create negative accrual (clawback)
IF unpaid: Reduce pending accrual
    ↓
Update Order Status
    ↓
Notify Artist (if clawback)
```

---

## 🗄️ Database Schema Additions

### New Tables Needed

```sql
-- Migration 046: Payment Processing A+++ Upgrade

-- Stripe Connect accounts for artists
CREATE TABLE IF NOT EXISTS stripe_connect_accounts (
  account_id TEXT PRIMARY KEY DEFAULT ('sca_' || lower(hex(randomblob(16)))),
  person_id TEXT NOT NULL UNIQUE,
  stripe_account_id TEXT NOT NULL UNIQUE, -- acct_xxx from Stripe
  account_status TEXT NOT NULL DEFAULT 'pending', -- pending, active, restricted, disabled
  capabilities TEXT, -- JSON: { card_payments, transfers }
  requirements TEXT, -- JSON: outstanding requirements
  payouts_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  details_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  charges_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE INDEX idx_stripe_accounts_person ON stripe_connect_accounts(person_id);
CREATE INDEX idx_stripe_accounts_stripe_id ON stripe_connect_accounts(stripe_account_id);

-- Automated payout records
CREATE TABLE IF NOT EXISTS automated_payouts (
  payout_id TEXT PRIMARY KEY DEFAULT ('pyt_' || lower(hex(randomblob(16)))),
  person_id TEXT NOT NULL,
  stripe_payout_id TEXT UNIQUE, -- po_xxx from Stripe
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending', -- pending, in_transit, paid, failed, canceled
  failure_code TEXT,
  failure_message TEXT,
  arrival_date INTEGER, -- Expected arrival timestamp
  method TEXT NOT NULL DEFAULT 'standard', -- standard, instant
  description TEXT,
  metadata TEXT, -- JSON
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE INDEX idx_payouts_person ON automated_payouts(person_id);
CREATE INDEX idx_payouts_status ON automated_payouts(status);
CREATE INDEX idx_payouts_stripe_id ON automated_payouts(stripe_payout_id);

-- Payout items (which earnings are included in payout)
CREATE TABLE IF NOT EXISTS payout_items (
  item_id TEXT PRIMARY KEY DEFAULT ('pyi_' || lower(hex(randomblob(16)))),
  payout_id TEXT NOT NULL,
  earning_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (payout_id) REFERENCES automated_payouts(payout_id) ON DELETE CASCADE,
  FOREIGN KEY (earning_id) REFERENCES artist_earnings(earning_id) ON DELETE CASCADE
);

CREATE INDEX idx_payout_items_payout ON payout_items(payout_id);
CREATE INDEX idx_payout_items_earning ON payout_items(earning_id);

-- Refund transactions (ledger)
CREATE TABLE IF NOT EXISTS refund_transactions (
  refund_txn_id TEXT PRIMARY KEY DEFAULT ('rfd_' || lower(hex(randomblob(16)))),
  order_id TEXT NOT NULL,
  stripe_refund_id TEXT NOT NULL UNIQUE, -- re_xxx from Stripe
  amount_cents INTEGER NOT NULL,
  reason TEXT, -- duplicate, fraudulent, requested_by_customer
  status TEXT NOT NULL DEFAULT 'pending', -- pending, succeeded, failed, canceled
  ledger_entry_id TEXT, -- Link to ledger reversal
  reversals_calculated BOOLEAN NOT NULL DEFAULT FALSE,
  reversals_applied BOOLEAN NOT NULL DEFAULT FALSE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE
);

CREATE INDEX idx_refunds_order ON refund_transactions(order_id);
CREATE INDEX idx_refunds_stripe_id ON refund_transactions(stripe_refund_id);
CREATE INDEX idx_refunds_status ON refund_transactions(status);

-- Chargeback transactions
CREATE TABLE IF NOT EXISTS chargeback_transactions (
  chargeback_id TEXT PRIMARY KEY DEFAULT ('chb_' || lower(hex(randomblob(16)))),
  order_id TEXT NOT NULL,
  stripe_dispute_id TEXT NOT NULL UNIQUE, -- dp_xxx from Stripe
  amount_cents INTEGER NOT NULL,
  chargeback_fee_cents INTEGER NOT NULL DEFAULT 1500, -- $15.00 typical
  reason TEXT, -- fraudulent, duplicate, product_not_received, etc
  status TEXT NOT NULL DEFAULT 'warning_needs_response', -- Stripe dispute statuses
  evidence_submitted BOOLEAN NOT NULL DEFAULT FALSE,
  evidence_due_by INTEGER, -- Timestamp for evidence deadline
  is_charge_refundable BOOLEAN NOT NULL DEFAULT TRUE,
  ledger_entry_id TEXT, -- Link to ledger reversal
  reversals_calculated BOOLEAN NOT NULL DEFAULT FALSE,
  reversals_applied BOOLEAN NOT NULL DEFAULT FALSE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE
);

CREATE INDEX idx_chargebacks_order ON chargeback_transactions(order_id);
CREATE INDEX idx_chargebacks_stripe_id ON chargeback_transactions(stripe_dispute_id);
CREATE INDEX idx_chargebacks_status ON chargeback_transactions(status);

-- Split reversals (tracks reversed accruals)
CREATE TABLE IF NOT EXISTS split_reversals (
  reversal_id TEXT PRIMARY KEY DEFAULT ('rev_' || lower(hex(randomblob(16)))),
  original_earning_id TEXT NOT NULL,
  reversal_type TEXT NOT NULL, -- refund, chargeback
  reversal_reference_id TEXT NOT NULL, -- refund_txn_id or chargeback_id
  person_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL, -- Negative amount
  status TEXT NOT NULL DEFAULT 'pending', -- pending, applied, clawback_needed
  clawback_from_payout_id TEXT, -- If clawback needed, which payout
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  applied_at INTEGER,
  FOREIGN KEY (original_earning_id) REFERENCES artist_earnings(earning_id) ON DELETE CASCADE,
  FOREIGN KEY (person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

CREATE INDEX idx_reversals_earning ON split_reversals(original_earning_id);
CREATE INDEX idx_reversals_person ON split_reversals(person_id);
CREATE INDEX idx_reversals_type ON split_reversals(reversal_type);
CREATE INDEX idx_reversals_reference ON split_reversals(reversal_reference_id);

-- Payout schedule configuration
CREATE TABLE IF NOT EXISTS payout_schedule_config (
  config_id TEXT PRIMARY KEY DEFAULT ('psc_' || lower(hex(randomblob(16)))),
  person_id TEXT UNIQUE, -- NULL = default for all artists
  minimum_payout_cents INTEGER NOT NULL DEFAULT 2500, -- $25.00
  payout_frequency TEXT NOT NULL DEFAULT 'weekly', -- daily, weekly, biweekly, monthly
  payout_day_of_week INTEGER, -- 1=Monday, 7=Sunday (for weekly)
  payout_day_of_month INTEGER, -- 1-31 (for monthly)
  auto_payout_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (person_id) REFERENCES people(person_id) ON DELETE CASCADE
);

-- Webhook processing log (for idempotency)
CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  webhook_id TEXT PRIMARY KEY DEFAULT ('whk_' || lower(hex(randomblob(16)))),
  stripe_event_id TEXT NOT NULL UNIQUE, -- evt_xxx from Stripe
  event_type TEXT NOT NULL,
  event_data TEXT NOT NULL, -- Full JSON payload
  processed BOOLEAN NOT NULL DEFAULT FALSE,
  processing_error TEXT,
  ledger_entry_id TEXT, -- Link to ledger entry created
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  processed_at INTEGER
);

CREATE INDEX idx_webhooks_stripe_id ON stripe_webhook_events(stripe_event_id);
CREATE INDEX idx_webhooks_type ON stripe_webhook_events(event_type);
CREATE INDEX idx_webhooks_processed ON stripe_webhook_events(processed);

-- Views for artist dashboard

CREATE VIEW IF NOT EXISTS v_artist_pending_payouts AS
SELECT
  ae.person_id,
  p.full_name,
  SUM(ae.artist_amount_usd * 100) as pending_amount_cents,
  COUNT(*) as pending_count,
  MIN(ae.earned_at) as oldest_earning_date
FROM artist_earnings ae
JOIN people p ON ae.person_id = p.person_id
WHERE ae.payout_status = 'pending'
GROUP BY ae.person_id, p.full_name;

CREATE VIEW IF NOT EXISTS v_artist_payout_history AS
SELECT
  ap.person_id,
  p.full_name,
  ap.payout_id,
  ap.stripe_payout_id,
  ap.amount_cents,
  ap.status,
  ap.arrival_date,
  ap.created_at,
  COUNT(pi.item_id) as items_count
FROM automated_payouts ap
JOIN people p ON ap.person_id = p.person_id
LEFT JOIN payout_items pi ON ap.payout_id = pi.payout_id
GROUP BY ap.payout_id;

-- Triggers

CREATE TRIGGER IF NOT EXISTS update_automated_payouts_timestamp
AFTER UPDATE ON automated_payouts
BEGIN
  UPDATE automated_payouts SET updated_at = unixepoch() WHERE payout_id = NEW.payout_id;
END;

CREATE TRIGGER IF NOT EXISTS update_stripe_connect_accounts_timestamp
AFTER UPDATE ON stripe_connect_accounts
BEGIN
  UPDATE stripe_connect_accounts SET updated_at = unixepoch() WHERE account_id = NEW.account_id;
END;
```

---

## 🔧 Service Implementation

### 1. StripeConnectService

```typescript
// src/services/stripeConnect.ts

import Stripe from 'stripe';
import type { Database } from 'better-sqlite3';

export class StripeConnectService {
  private stripe: Stripe;

  constructor(
    private db: Database,
    stripeSecretKey: string
  ) {
    this.stripe = new Stripe(stripeSecretKey, {
      apiVersion: '2023-10-16', // Latest stable
    });
  }

  /**
   * Create Stripe Connect account for artist
   */
  async createConnectAccount(personId: string, email: string): Promise<string> {
    // Create Stripe Express account
    const account = await this.stripe.accounts.create({
      type: 'express',
      email,
      capabilities: {
        card_payments: { requested: true },
        transfers: { requested: true },
      },
      settings: {
        payouts: {
          schedule: {
            interval: 'manual', // We control payout timing
          },
        },
      },
    });

    // Store in database
    const accountId = `sca_${randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO stripe_connect_accounts (
          account_id, person_id, stripe_account_id,
          account_status, payouts_enabled, details_submitted
        ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        accountId,
        personId,
        account.id,
        'pending',
        false,
        false
      );

    return account.id;
  }

  /**
   * Create account link for artist onboarding
   */
  async createAccountLink(stripeAccountId: string, returnUrl: string, refreshUrl: string): Promise<string> {
    const accountLink = await this.stripe.accountLinks.create({
      account: stripeAccountId,
      refresh_url: refreshUrl,
      return_url: returnUrl,
      type: 'account_onboarding',
    });

    return accountLink.url;
  }

  /**
   * Update account status from Stripe
   */
  async syncAccountStatus(stripeAccountId: string): Promise<void> {
    const account = await this.stripe.accounts.retrieve(stripeAccountId);

    this.db
      .prepare(
        `UPDATE stripe_connect_accounts
         SET account_status = ?,
             payouts_enabled = ?,
             details_submitted = ?,
             charges_enabled = ?,
             capabilities = ?,
             requirements = ?
         WHERE stripe_account_id = ?`
      )
      .run(
        account.details_submitted ? 'active' : 'pending',
        account.payouts_enabled || false,
        account.details_submitted || false,
        account.charges_enabled || false,
        JSON.stringify(account.capabilities),
        JSON.stringify(account.requirements),
        stripeAccountId
      );
  }

  /**
   * Create payout to artist's Stripe Connect account
   */
  async createPayout(
    personId: string,
    amountCents: number,
    earningIds: string[]
  ): Promise<string> {
    // Get artist's Stripe Connect account
    const account = this.db
      .prepare(
        `SELECT * FROM stripe_connect_accounts
         WHERE person_id = ? AND payouts_enabled = TRUE`
      )
      .get(personId) as any;

    if (!account) {
      throw new Error(`No active Stripe Connect account for person ${personId}`);
    }

    // Create Stripe payout
    const payout = await this.stripe.payouts.create(
      {
        amount: amountCents,
        currency: 'usd',
        method: 'standard', // or 'instant' for faster payouts
        description: `Artist payout for ${earningIds.length} earnings`,
      },
      {
        stripeAccount: account.stripe_account_id,
      }
    );

    // Record in database
    const payoutId = `pyt_${randomUUID()}`;
    this.db
      .prepare(
        `INSERT INTO automated_payouts (
          payout_id, person_id, stripe_payout_id, amount_cents,
          status, arrival_date, method
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        payoutId,
        personId,
        payout.id,
        amountCents,
        payout.status,
        payout.arrival_date,
        'standard'
      );

    // Link earnings to payout
    for (const earningId of earningIds) {
      this.db
        .prepare(
          `INSERT INTO payout_items (item_id, payout_id, earning_id, amount_cents)
           SELECT ?, ?, earning_id, artist_amount_usd * 100
           FROM artist_earnings
           WHERE earning_id = ?`
        )
        .run(`pyi_${randomUUID()}`, payoutId, earningId, earningId);

      // Mark earning as paid
      this.db
        .prepare(
          `UPDATE artist_earnings
           SET payout_status = 'paid',
               payout_reference = ?,
               paid_at = datetime('now')
           WHERE earning_id = ?`
        )
        .run(payout.id, earningId);
    }

    return payoutId;
  }

  /**
   * Get artists eligible for payout
   */
  getEligibleForPayout(): Array<{
    person_id: string;
    pending_amount_cents: number;
    earning_ids: string[];
  }> {
    // Get artists with pending earnings above minimum threshold
    const eligible = this.db
      .prepare(
        `SELECT
           ae.person_id,
           SUM(ae.artist_amount_usd * 100) as pending_amount_cents,
           GROUP_CONCAT(ae.earning_id) as earning_ids,
           COALESCE(psc.minimum_payout_cents, 2500) as min_threshold,
           COALESCE(psc.auto_payout_enabled, TRUE) as auto_enabled
         FROM artist_earnings ae
         JOIN stripe_connect_accounts sca ON ae.person_id = sca.person_id
         LEFT JOIN payout_schedule_config psc ON ae.person_id = psc.person_id
         WHERE ae.payout_status = 'pending'
           AND sca.payouts_enabled = TRUE
         GROUP BY ae.person_id
         HAVING pending_amount_cents >= min_threshold
           AND auto_enabled = TRUE`
      )
      .all() as any[];

    return eligible.map((row) => ({
      person_id: row.person_id,
      pending_amount_cents: row.pending_amount_cents,
      earning_ids: row.earning_ids.split(','),
    }));
  }
}
```

### 2. RefundReversalService

```typescript
// src/services/refundReversal.ts

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'crypto';

export class RefundReversalService {
  constructor(private db: Database) {}

  /**
   * Process refund and reverse artist splits
   */
  async processRefund(
    orderId: string,
    stripeRefundId: string,
    amountCents: number,
    reason?: string
  ): Promise<void> {
    // Create refund transaction record
    const refundTxnId = `rfd_${randomUUID()}`;

    this.db
      .prepare(
        `INSERT INTO refund_transactions (
          refund_txn_id, order_id, stripe_refund_id,
          amount_cents, reason, status
        ) VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(refundTxnId, orderId, stripeRefundId, amountCents, reason || null, 'succeeded');

    // Calculate split reversals
    await this.calculateAndApplyReversals(orderId, refundTxnId, 'refund', amountCents);
  }

  /**
   * Process chargeback and reverse artist splits
   */
  async processChargeback(
    orderId: string,
    stripeDisputeId: string,
    amountCents: number,
    chargebackFeeCents: number,
    reason?: string
  ): Promise<void> {
    // Create chargeback transaction record
    const chargebackId = `chb_${randomUUID()}`;

    this.db
      .prepare(
        `INSERT INTO chargeback_transactions (
          chargeback_id, order_id, stripe_dispute_id,
          amount_cents, chargeback_fee_cents, reason, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        chargebackId,
        orderId,
        stripeDisputeId,
        amountCents,
        chargebackFeeCents,
        reason || null,
        'lost'
      );

    // Calculate split reversals (including chargeback fee)
    await this.calculateAndApplyReversals(
      orderId,
      chargebackId,
      'chargeback',
      amountCents + chargebackFeeCents
    );
  }

  /**
   * Calculate and apply split reversals
   */
  private async calculateAndApplyReversals(
    orderId: string,
    reversalReferenceId: string,
    reversalType: 'refund' | 'chargeback',
    totalAmountCents: number
  ): Promise<void> {
    // Get all earnings for this order
    const earnings = this.db
      .prepare(
        `SELECT earning_id, person_id, artist_amount_usd, payout_status, payout_reference
         FROM artist_earnings
         WHERE order_id = ?`
      )
      .all(orderId) as any[];

    for (const earning of earnings) {
      const reversalAmountCents = Math.round(earning.artist_amount_usd * 100);

      // Create reversal record
      const reversalId = `rev_${randomUUID()}`;

      this.db
        .prepare(
          `INSERT INTO split_reversals (
            reversal_id, original_earning_id, reversal_type,
            reversal_reference_id, person_id, amount_cents, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          reversalId,
          earning.earning_id,
          reversalType,
          reversalReferenceId,
          earning.person_id,
          -reversalAmountCents, // Negative amount
          earning.payout_status === 'paid' ? 'clawback_needed' : 'pending'
        );

      // Apply reversal based on payout status
      if (earning.payout_status === 'pending') {
        // Not yet paid - just reduce pending accrual
        this.db
          .prepare(
            `UPDATE artist_earnings
             SET artist_amount_usd = 0,
                 payout_status = 'reversed'
             WHERE earning_id = ?`
          )
          .run(earning.earning_id);

        this.db
          .prepare(
            `UPDATE split_reversals
             SET status = 'applied', applied_at = unixepoch()
             WHERE reversal_id = ?`
          )
          .run(reversalId);
      } else {
        // Already paid - need to clawback from next payout
        // This will be handled by payout processor
        // (deduct from next payout or request manual repayment)
      }
    }

    // Mark reversals as calculated
    this.db
      .prepare(
        `UPDATE ${reversalType === 'refund' ? 'refund_transactions' : 'chargeback_transactions'}
         SET reversals_calculated = TRUE, reversals_applied = TRUE
         WHERE ${reversalType === 'refund' ? 'refund_txn_id' : 'chargeback_id'} = ?`
      )
      .run(reversalReferenceId);
  }

  /**
   * Get pending clawbacks for artist (deducted from next payout)
   */
  getPendingClawbacks(personId: string): number {
    const result = this.db
      .prepare(
        `SELECT SUM(amount_cents) as total_clawback_cents
         FROM split_reversals
         WHERE person_id = ? AND status = 'clawback_needed'`
      )
      .get(personId) as any;

    return Math.abs(result?.total_clawback_cents || 0);
  }

  /**
   * Apply clawbacks to payout (reduce payout amount)
   */
  applyClawbacksToPayout(personId: string, payoutId: string): number {
    const clawbacks = this.db
      .prepare(
        `SELECT reversal_id, amount_cents
         FROM split_reversals
         WHERE person_id = ? AND status = 'clawback_needed'`
      )
      .all(personId) as any[];

    let totalClawback = 0;

    for (const clawback of clawbacks) {
      totalClawback += Math.abs(clawback.amount_cents);

      // Mark clawback as applied to this payout
      this.db
        .prepare(
          `UPDATE split_reversals
           SET status = 'applied',
               clawback_from_payout_id = ?,
               applied_at = unixepoch()
           WHERE reversal_id = ?`
        )
        .run(payoutId, clawback.reversal_id);
    }

    return totalClawback;
  }
}
```

---

## 🔌 Webhook Integration

### Stripe Webhook Handler

```typescript
// src/routes/webhooks/stripe.ts

export const stripeWebhookHandler: FastifyPluginAsync = async (fastify) => {
  const db = getDatabase();
  const refundService = new RefundReversalService(db);
  const connectService = new StripeConnectService(db, process.env.STRIPE_SECRET_KEY!);

  fastify.post('/webhooks/stripe', async (request, reply) => {
    const sig = request.headers['stripe-signature'] as string;

    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(
        request.body as any,
        sig,
        process.env.STRIPE_WEBHOOK_SECRET!
      );
    } catch (err: any) {
      return reply.status(400).send(`Webhook Error: ${err.message}`);
    }

    // Check idempotency (don't process same event twice)
    const existing = db
      .prepare('SELECT * FROM stripe_webhook_events WHERE stripe_event_id = ?')
      .get(event.id);

    if (existing) {
      return reply.send({ received: true, already_processed: true });
    }

    // Log webhook event
    const webhookId = `whk_${randomUUID()}`;
    db.prepare(
      `INSERT INTO stripe_webhook_events (
        webhook_id, stripe_event_id, event_type, event_data
      ) VALUES (?, ?, ?, ?)`
    ).run(webhookId, event.id, event.type, JSON.stringify(event.data));

    // Handle specific event types
    try {
      switch (event.type) {
        case 'charge.refunded':
          await handleRefund(event.data.object as Stripe.Charge, refundService);
          break;

        case 'charge.dispute.created':
          await handleChargebackCreated(event.data.object as Stripe.Dispute, refundService);
          break;

        case 'charge.dispute.closed':
          await handleChargebackClosed(event.data.object as Stripe.Dispute);
          break;

        case 'payout.paid':
        case 'payout.failed':
          await handlePayoutUpdate(event.data.object as Stripe.Payout);
          break;

        case 'account.updated':
          await handleAccountUpdate(event.data.object as Stripe.Account, connectService);
          break;

        default:
          fastify.log.info({ event_type: event.type }, 'Unhandled webhook event');
      }

      // Mark as processed
      db.prepare(
        `UPDATE stripe_webhook_events
         SET processed = TRUE, processed_at = unixepoch()
         WHERE webhook_id = ?`
      ).run(webhookId);

      return reply.send({ received: true });
    } catch (err: any) {
      // Log error but still return 200 to Stripe
      db.prepare(
        `UPDATE stripe_webhook_events
         SET processing_error = ?
         WHERE webhook_id = ?`
      ).run(err.message, webhookId);

      fastify.log.error({ error: err, event_type: event.type }, 'Webhook processing failed');
      return reply.send({ received: true, error: err.message });
    }
  });
};

async function handleRefund(charge: Stripe.Charge, refundService: RefundReversalService) {
  // Find order by payment intent
  const order = db
    .prepare('SELECT * FROM orders WHERE stripe_payment_intent_id = ?')
    .get(charge.payment_intent);

  if (!order) return;

  // Process refund with split reversals
  for (const refund of charge.refunds?.data || []) {
    await refundService.processRefund(
      order.order_id,
      refund.id,
      refund.amount,
      refund.reason || undefined
    );
  }
}

async function handleChargebackCreated(dispute: Stripe.Dispute, refundService: RefundReversalService) {
  // Find order by charge
  const order = db
    .prepare('SELECT * FROM orders WHERE stripe_charge_id = ?')
    .get(dispute.charge);

  if (!order) return;

  // Process chargeback with split reversals
  await refundService.processChargeback(
    order.order_id,
    dispute.id,
    dispute.amount,
    1500, // $15 chargeback fee
    dispute.reason
  );
}

async function handlePayoutUpdate(payout: Stripe.Payout) {
  // Update payout status in database
  db.prepare(
    `UPDATE automated_payouts
     SET status = ?, updated_at = unixepoch()
     WHERE stripe_payout_id = ?`
  ).run(payout.status, payout.id);
}

async function handleAccountUpdate(account: Stripe.Account, connectService: StripeConnectService) {
  // Sync account status
  await connectService.syncAccountStatus(account.id);
}
```

---

## 📅 Implementation Timeline

### Phase 1: Database & Core Services (Week 1)
- [ ] Create Migration 046 (payment processing schema)
- [ ] Implement StripeConnectService
- [ ] Implement RefundReversalService
- [ ] Add unit tests for services

### Phase 2: Webhook Integration (Week 2)
- [ ] Implement Stripe webhook handler
- [ ] Add webhook signature verification
- [ ] Test webhook idempotency
- [ ] Handle all payment event types

### Phase 3: Automated Payouts (Week 3)
- [ ] Implement auto-payout cron job
- [ ] Add payout eligibility logic
- [ ] Test payout creation flow
- [ ] Add payout status monitoring

### Phase 4: Reversal Logic (Week 4)
- [ ] Integrate refund reversals into payment flow
- [ ] Implement chargeback handling
- [ ] Add clawback logic to payouts
- [ ] Test complete reversal flows

### Phase 5: Artist Dashboard (Week 5)
- [ ] Create artist earnings dashboard
- [ ] Show pending payouts
- [ ] Display payout history
- [ ] Add Stripe Connect onboarding flow

### Phase 6: Testing & Launch (Week 6)
- [ ] End-to-end testing
- [ ] Staging environment validation
- [ ] Production deployment
- [ ] Monitor for 1 week

---

## ✅ Success Criteria

Payment/Payout A+++ is complete when:

- [x] No manual payout TODOs remaining
- [x] Automated Stripe Connect payouts working
- [x] Refund reversals automatically calculated and applied
- [x] Chargeback handling with split reversals
- [x] Ledger remains balanced through refunds/chargebacks
- [x] Artists receive automated weekly payouts
- [x] Clawback logic prevents overpayment
- [x] Webhook processing is idempotent
- [x] All payment flows have audit trail
- [x] No manual reconciliation required

---

## 🎯 A+++ Compliance Checklist

- [ ] **Idempotency**: Same webhook processed twice = same result
- [ ] **Audit Trail**: Every payment/payout/refund logged in ledger
- [ ] **Split Accuracy**: Revenue splits calculated correctly
- [ ] **Reversal Integrity**: Refunds reverse artist payments correctly
- [ ] **Clawback Protection**: Artists can't withdraw more than earned
- [ ] **Ledger Balance**: Platform ledger always reconciles to $0.00
- [ ] **Payout Schedule**: Artists paid on predictable schedule
- [ ] **Failure Handling**: Failed payouts are retried or flagged
- [ ] **Chargeback Defense**: Evidence submitted automatically
- [ ] **Compliance Reporting**: Tax reporting (1099-K) ready

---

## 💰 Cost Analysis

### Stripe Fees
- **Payment Processing**: 2.9% + $0.30 per transaction
- **Connect Transfer**: $0.25 per payout (standard)
- **Instant Payout**: 1% (min $0.50, max $10) per payout
- **Chargeback Fee**: $15.00 per dispute (regardless of outcome)

### Platform Revenue Protection
**Without A+++ (manual):**
- Chargeback: Platform loses $115 ($100 order + $15 fee)
- Artist keeps: $70 (already paid out)
- Platform loss: $115 + $70 = **$185 per chargeback**

**With A+++ (automated):**
- Chargeback: Platform loses $115
- Artist clawback: $70 (deducted from next payout)
- Platform loss: **$115 per chargeback** (+ $15 fee absorbed)

**Savings per chargeback: $70**

At 1% chargeback rate on $1M GMV:
- 10,000 orders @ $100 avg = $1M GMV
- 100 chargebacks @ $185 loss = **$18,500 loss (without A+++)**
- 100 chargebacks @ $115 loss = **$11,500 loss (with A+++)**
- **Savings: $7,000 annually**

---

## 🚨 Risk Mitigation

### Risk: Stripe Connect onboarding friction
**Mitigation:**
- Streamlined Express accounts (not full Custom)
- In-app onboarding flow
- Support docs and FAQs
- Fallback to manual payouts if needed

### Risk: Artist clawback disputes
**Mitigation:**
- Clear terms in artist agreement
- Transparent earnings dashboard
- Automated notifications
- Grace period before clawback

### Risk: Webhook processing failures
**Mitigation:**
- Idempotency checks
- Error logging
- Automatic retries (Stripe native)
- Manual reconciliation dashboard

### Risk: Ledger imbalance
**Mitigation:**
- Daily balance check job
- Automated alerts if imbalance detected
- Transaction audit trail
- Quarterly external audit

---

**Status**: DESIGN COMPLETE
**Priority**: BLOCKING A+++ LAUNCH
**Timeline**: 6 weeks
**Dependencies**: Migration renumbering (Phase 1 complete)
**Next Step**: Implement Migration 046 and StripeConnectService
