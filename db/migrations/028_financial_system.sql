-- Migration 024: Financial System
-- Phase 4: Payments, Royalties, and Financial-Grade Reconciliation
--
-- Implements:
-- - Double-entry ledger
-- - Chart of accounts
-- - Payouts and splits
-- - Reconciliation
-- - Disputes

-- ============================================================================
-- Chart of Accounts
-- ============================================================================

CREATE TABLE IF NOT EXISTS chart_of_accounts (
  account_code TEXT PRIMARY KEY,
  account_name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK(account_type IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
  normal_balance TEXT NOT NULL CHECK(normal_balance IN ('debit', 'credit')),
  parent_account_code TEXT,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (parent_account_code) REFERENCES chart_of_accounts(account_code)
);

CREATE INDEX idx_coa_type ON chart_of_accounts(account_type);
CREATE INDEX idx_coa_active ON chart_of_accounts(active);

-- Seed chart of accounts
INSERT INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, description) VALUES
-- Assets (1000-1999)
('1000', 'Cash - Stripe Balance', 'asset', 'debit', 'Stripe available balance'),
('1010', 'Cash - Bank Account', 'asset', 'debit', 'Primary business bank account'),
('1020', 'Accounts Receivable - Stripe Pending', 'asset', 'debit', 'Stripe pending balance (not yet available)'),
('1030', 'Escrow - Artist Payouts', 'asset', 'debit', 'Funds held for artist payouts'),
('1040', 'Escrow - Platform Fees', 'asset', 'debit', 'Platform fees held in escrow'),
('1050', 'Disputes Reserve', 'asset', 'debit', 'Funds reserved for disputes/chargebacks'),

-- Liabilities (2000-2999)
('2000', 'Accounts Payable - Artists', 'liability', 'credit', 'Amounts owed to artists'),
('2010', 'Accounts Payable - Fulfillment', 'liability', 'credit', 'Amounts owed to print partners'),
('2020', 'Stripe Fees Payable', 'liability', 'credit', 'Accrued Stripe processing fees'),
('2030', 'Deferred Revenue', 'liability', 'credit', 'Revenue for unfulfilled orders'),

-- Equity (3000-3999)
('3000', 'Owner Equity', 'equity', 'credit', 'Platform owner equity'),
('3100', 'Retained Earnings', 'equity', 'credit', 'Accumulated profits'),

-- Revenue (4000-4999)
('4000', 'Sales Revenue', 'revenue', 'credit', 'Revenue from art sales'),
('4010', 'Platform Fee Revenue', 'revenue', 'credit', 'Platform marketplace fees'),
('4020', 'Shipping Revenue', 'revenue', 'credit', 'Shipping and handling fees'),
('4030', 'Subscription Revenue', 'revenue', 'credit', 'Recurring subscription income'),

-- Expenses (5000-5999)
('5000', 'Stripe Processing Fees', 'expense', 'debit', 'Stripe payment processing fees'),
('5010', 'Fulfillment Costs', 'expense', 'debit', 'Print production and shipping costs'),
('5020', 'Refunds Issued', 'expense', 'debit', 'Customer refunds processed'),
('5030', 'Chargeback Losses', 'expense', 'debit', 'Lost dispute/chargeback amounts'),
('5040', 'Artist Royalties', 'expense', 'debit', 'Royalties paid to artists'),
('5050', 'Operating Expenses', 'expense', 'debit', 'General operating costs');

-- ============================================================================
-- Ledger Entries (Double-Entry Bookkeeping)
-- ============================================================================

CREATE TABLE IF NOT EXISTS ledger_entries (
  entry_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  transaction_id TEXT NOT NULL,  -- Groups related debits/credits

  -- Entry details
  entry_type TEXT NOT NULL CHECK(entry_type IN ('debit', 'credit')),
  account_code TEXT NOT NULL,
  account_name TEXT NOT NULL,
  amount_cents INTEGER NOT NULL CHECK(amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD',

  -- References (nullable - not all entries have these)
  order_id TEXT,
  order_item_id TEXT,
  payout_id TEXT,
  stripe_payment_intent_id TEXT,
  stripe_charge_id TEXT,
  stripe_transfer_id TEXT,
  stripe_refund_id TEXT,

  -- Audit trail
  posted_at TEXT NOT NULL DEFAULT (datetime('now')),
  posted_by TEXT NOT NULL DEFAULT 'system',
  description TEXT NOT NULL,
  metadata TEXT,  -- JSON for additional context

  -- Reconciliation
  reconciled INTEGER NOT NULL DEFAULT 0,
  reconciled_at TEXT,
  reconciliation_id TEXT,

  FOREIGN KEY (account_code) REFERENCES chart_of_accounts(account_code),
  FOREIGN KEY (order_id) REFERENCES orders(order_id),
  FOREIGN KEY (payout_id) REFERENCES payouts(payout_id),
  FOREIGN KEY (reconciliation_id) REFERENCES reconciliations(reconciliation_id)
);

CREATE INDEX idx_ledger_transaction ON ledger_entries(transaction_id);
CREATE INDEX idx_ledger_account ON ledger_entries(account_code);
CREATE INDEX idx_ledger_posted_at ON ledger_entries(posted_at);
CREATE INDEX idx_ledger_order ON ledger_entries(order_id);
CREATE INDEX idx_ledger_payout ON ledger_entries(payout_id);
CREATE INDEX idx_ledger_reconciled ON ledger_entries(reconciled);
CREATE INDEX idx_ledger_stripe_payment ON ledger_entries(stripe_payment_intent_id);

-- ============================================================================
-- Payouts
-- ============================================================================

CREATE TABLE IF NOT EXISTS payouts (
  payout_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  payee_id TEXT NOT NULL,  -- person_id of recipient
  payee_type TEXT NOT NULL CHECK(payee_type IN ('artist', 'platform', 'fulfillment')),

  -- Amount breakdown
  gross_amount_cents INTEGER NOT NULL,  -- Total before fees
  fees_cents INTEGER NOT NULL DEFAULT 0,  -- Stripe transfer fees
  net_amount_cents INTEGER NOT NULL,  -- Amount actually received
  currency TEXT NOT NULL DEFAULT 'USD',

  -- Stripe Connect
  stripe_connect_account_id TEXT,  -- Connected account ID
  stripe_transfer_id TEXT,  -- Transfer ID (Stripe → Connect account)
  stripe_payout_id TEXT,  -- Final payout ID (Connect account → bank)

  -- Status workflow
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending',      -- Awaiting execution
    'processing',   -- Transfer initiated
    'paid',         -- Successfully completed
    'failed',       -- Transfer failed
    'cancelled'     -- Manually cancelled
  )),

  -- Schedule
  scheduled_for TEXT,  -- When to execute payout
  executed_at TEXT,    -- When transfer was initiated
  paid_at TEXT,        -- When funds arrived (from webhook)
  failed_at TEXT,
  failure_reason TEXT,
  failure_code TEXT,

  -- Metadata
  period_start TEXT,  -- Payout period start date
  period_end TEXT,    -- Payout period end date
  item_count INTEGER NOT NULL DEFAULT 0,  -- Number of order items included
  notes TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL DEFAULT 'system',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (payee_id) REFERENCES people(person_id)
);

CREATE INDEX idx_payout_payee ON payouts(payee_id);
CREATE INDEX idx_payout_status ON payouts(status);
CREATE INDEX idx_payout_scheduled ON payouts(scheduled_for);
CREATE INDEX idx_payout_created ON payouts(created_at);
CREATE INDEX idx_payout_stripe_transfer ON payouts(stripe_transfer_id);

-- ============================================================================
-- Payout Items (Link payouts to order items)
-- ============================================================================

CREATE TABLE IF NOT EXISTS payout_items (
  payout_item_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  payout_id TEXT NOT NULL,
  financial_transaction_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,  -- Amount from this financial transaction
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY (payout_id) REFERENCES payouts(payout_id) ON DELETE CASCADE,
  FOREIGN KEY (financial_transaction_id) REFERENCES financial_transactions(transaction_id),

  UNIQUE(payout_id, financial_transaction_id)  -- Prevent duplicate entries
);

CREATE INDEX idx_payout_item_payout ON payout_items(payout_id);
CREATE INDEX idx_payout_item_fin_tx ON payout_items(financial_transaction_id);

-- ============================================================================
-- Reconciliations
-- ============================================================================

CREATE TABLE IF NOT EXISTS reconciliations (
  reconciliation_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  reconciliation_date TEXT NOT NULL,  -- Date being reconciled (YYYY-MM-DD)

  -- Stripe balances (from API)
  stripe_available_balance_cents INTEGER NOT NULL,
  stripe_pending_balance_cents INTEGER NOT NULL,
  stripe_connect_reserved_cents INTEGER NOT NULL DEFAULT 0,
  stripe_total_balance_cents INTEGER NOT NULL,

  -- Ledger balance (calculated)
  ledger_balance_cents INTEGER NOT NULL,

  -- Variance
  variance_cents INTEGER NOT NULL,  -- Difference between Stripe and ledger
  variance_percentage REAL NOT NULL,
  variance_acceptable INTEGER NOT NULL DEFAULT 0,  -- Within tolerance?

  -- Status
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'matched',       -- Balances match perfectly
    'variance',      -- Variance detected
    'investigating', -- Under review
    'resolved'       -- Variance explained and resolved
  )),
  notes TEXT,

  -- Stripe data snapshot (JSON)
  stripe_balance_transaction_count INTEGER,
  stripe_balance_snapshot TEXT,  -- JSON of full Stripe balance response

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reconciled_by TEXT,
  resolved_at TEXT,
  resolved_by TEXT,

  UNIQUE(reconciliation_date)
);

CREATE INDEX idx_reconciliation_date ON reconciliations(reconciliation_date);
CREATE INDEX idx_reconciliation_status ON reconciliations(status);
CREATE INDEX idx_reconciliation_created ON reconciliations(created_at);

-- ============================================================================
-- Payment Disputes (Chargebacks)
-- ============================================================================

CREATE TABLE IF NOT EXISTS payment_disputes (
  dispute_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  stripe_dispute_id TEXT NOT NULL UNIQUE,
  order_id TEXT NOT NULL,
  payment_intent_id TEXT NOT NULL,
  charge_id TEXT NOT NULL,

  -- Amount
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',

  -- Dispute details
  reason TEXT NOT NULL,  -- Stripe reason code (e.g., 'fraudulent', 'product_not_received')
  status TEXT NOT NULL,  -- Stripe status (e.g., 'warning_needs_response', 'under_review', 'won', 'lost')
  is_charge_refundable INTEGER NOT NULL DEFAULT 1,

  -- Evidence
  evidence_due_by TEXT,  -- Deadline to submit evidence
  evidence_submitted INTEGER NOT NULL DEFAULT 0,
  evidence_submission_count INTEGER NOT NULL DEFAULT 0,

  -- Outcome
  won INTEGER,  -- NULL = pending, 1 = won, 0 = lost
  resolved_at TEXT,
  resolution_reason TEXT,

  -- Financial impact
  funds_withdrawn INTEGER NOT NULL DEFAULT 0,  -- Stripe withdrew funds
  amount_refunded_cents INTEGER NOT NULL DEFAULT 0,

  -- Metadata
  stripe_dispute_data TEXT,  -- JSON snapshot of full dispute object
  notes TEXT,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  handled_by TEXT,

  FOREIGN KEY (order_id) REFERENCES orders(order_id)
);

CREATE INDEX idx_dispute_order ON payment_disputes(order_id);
CREATE INDEX idx_dispute_status ON payment_disputes(status);
CREATE INDEX idx_dispute_created ON payment_disputes(created_at);
CREATE INDEX idx_dispute_evidence_due ON payment_disputes(evidence_due_by);

-- ============================================================================
-- Split Configurations (Per Artist/Platform Settings)
-- ============================================================================

CREATE TABLE IF NOT EXISTS split_configurations (
  config_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id TEXT NOT NULL,  -- Artist or platform entity

  -- Split percentages (basis points, 10000 = 100%)
  platform_fee_bps INTEGER NOT NULL DEFAULT 1000,  -- 10.00%
  artist_royalty_bps INTEGER NOT NULL DEFAULT 1000,  -- 10.00%

  -- Payout settings
  payout_schedule TEXT NOT NULL DEFAULT 'weekly' CHECK(payout_schedule IN ('manual', 'daily', 'weekly', 'monthly')),
  payout_minimum_cents INTEGER NOT NULL DEFAULT 2500,  -- $25.00
  payout_day_of_week INTEGER,  -- 0-6 for weekly
  payout_day_of_month INTEGER,  -- 1-31 for monthly

  -- Stripe Connect
  stripe_connect_enabled INTEGER NOT NULL DEFAULT 0,
  stripe_connect_account_id TEXT,
  stripe_connect_charges_enabled INTEGER NOT NULL DEFAULT 0,
  stripe_connect_payouts_enabled INTEGER NOT NULL DEFAULT 0,

  -- Tax settings
  tax_id_type TEXT,  -- 'ein', 'ssn', 'none'
  tax_id_provided INTEGER NOT NULL DEFAULT 0,
  requires_1099k INTEGER NOT NULL DEFAULT 0,

  -- Audit
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT,

  FOREIGN KEY (person_id) REFERENCES people(person_id),
  UNIQUE(person_id)
);

CREATE INDEX idx_split_config_person ON split_configurations(person_id);
CREATE INDEX idx_split_config_stripe_account ON split_configurations(stripe_connect_account_id);

-- ============================================================================
-- Views for Reporting
-- ============================================================================

-- Account balances (sum of all entries per account)
CREATE VIEW IF NOT EXISTS v_account_balances AS
SELECT
  coa.account_code,
  coa.account_name,
  coa.account_type,
  coa.normal_balance,
  COALESCE(SUM(
    CASE
      WHEN le.entry_type = 'debit' THEN le.amount_cents
      ELSE -le.amount_cents
    END
  ), 0) as balance_cents,
  COALESCE(SUM(
    CASE
      WHEN le.entry_type = 'debit' THEN 1
      ELSE 0
    END
  ), 0) as debit_count,
  COALESCE(SUM(
    CASE
      WHEN le.entry_type = 'credit' THEN 1
      ELSE 0
    END
  ), 0) as credit_count,
  COUNT(le.entry_id) as total_entries,
  MAX(le.posted_at) as last_activity
FROM chart_of_accounts coa
LEFT JOIN ledger_entries le ON coa.account_code = le.account_code
WHERE coa.active = 1
GROUP BY coa.account_code, coa.account_name, coa.account_type, coa.normal_balance;

-- Pending payouts by artist
CREATE VIEW IF NOT EXISTS v_pending_payouts_by_artist AS
SELECT
  p.person_id as artist_id,
  p.full_name as artist_name,
  sc.stripe_connect_account_id,
  sc.payout_minimum_cents,
  COUNT(DISTINCT ft.transaction_id) as unpaid_item_count,
  COALESCE(SUM(CAST(ROUND(ft.amount_usd * 100) AS INTEGER)), 0) as pending_amount_cents,
  MIN(ft.created_at) as oldest_order_date,
  MAX(ft.created_at) as newest_order_date
FROM people p
INNER JOIN split_configurations sc ON p.person_id = sc.person_id
LEFT JOIN financial_transactions ft ON p.person_id = ft.to_person_id
WHERE ft.status = 'pending'
  AND ft.transaction_type IN ('sale', 'royalty')
  AND ft.created_at < datetime('now', '-7 days')  -- 7-day hold period
GROUP BY p.person_id, p.full_name, sc.stripe_connect_account_id, sc.payout_minimum_cents
HAVING pending_amount_cents >= sc.payout_minimum_cents;

-- Transaction balance check (ensure all transactions balance)
CREATE VIEW IF NOT EXISTS v_unbalanced_transactions AS
SELECT
  transaction_id,
  COUNT(*) as entry_count,
  SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE 0 END) as total_debits,
  SUM(CASE WHEN entry_type = 'credit' THEN amount_cents ELSE 0 END) as total_credits,
  SUM(CASE WHEN entry_type = 'debit' THEN amount_cents ELSE -amount_cents END) as balance,
  MIN(posted_at) as first_entry,
  MAX(posted_at) as last_entry
FROM ledger_entries
GROUP BY transaction_id
HAVING total_debits != total_credits;

-- Daily revenue summary
CREATE VIEW IF NOT EXISTS v_daily_revenue AS
SELECT
  DATE(posted_at) as date,
  COUNT(DISTINCT transaction_id) as transaction_count,
  SUM(CASE WHEN account_code = '4000' THEN amount_cents ELSE 0 END) as sales_revenue_cents,
  SUM(CASE WHEN account_code = '4010' THEN amount_cents ELSE 0 END) as platform_fee_cents,
  SUM(CASE WHEN account_code = '4020' THEN amount_cents ELSE 0 END) as shipping_revenue_cents,
  SUM(CASE WHEN account_code IN ('4000', '4010', '4020') THEN amount_cents ELSE 0 END) as total_revenue_cents
FROM ledger_entries
WHERE entry_type = 'credit'
  AND account_code LIKE '4%'
GROUP BY DATE(posted_at)
ORDER BY date DESC;

-- Reconciliation summary
CREATE VIEW IF NOT EXISTS v_reconciliation_summary AS
SELECT
  r.reconciliation_date,
  r.status,
  r.stripe_total_balance_cents,
  r.ledger_balance_cents,
  r.variance_cents,
  r.variance_percentage,
  r.created_at,
  r.reconciled_by,
  COUNT(le.entry_id) as unreconciled_entry_count
FROM reconciliations r
LEFT JOIN ledger_entries le ON r.reconciliation_id = le.reconciliation_id
  AND le.reconciled = 0
GROUP BY r.reconciliation_id
ORDER BY r.reconciliation_date DESC;

-- ============================================================================
-- Add Financial Columns to Existing Tables
-- ============================================================================
