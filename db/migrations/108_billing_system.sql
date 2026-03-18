-- Migration 108: Enterprise Billing System
-- In-app invoicing (one-off + net terms), payment attempts, billing events,
-- exception triage, and invoice number sequencing.
--
-- No subscriptions, no partial payments.
-- Invoice is the canonical "what is owed"; Stripe PaymentIntent is the execution rail.

-- ============================================================================
-- Billing Accounts (customer org/person)
-- ============================================================================

CREATE TABLE IF NOT EXISTS billing_account (
  account_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  account_type   TEXT NOT NULL CHECK(account_type IN ('person','org')),
  name           TEXT NOT NULL,
  default_email  TEXT,
  person_id      TEXT,                                                -- nullable; set for person accounts
  currency       TEXT NOT NULL DEFAULT 'usd',
  metadata_json  TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),

  FOREIGN KEY (person_id) REFERENCES people(person_id)
);

CREATE INDEX IF NOT EXISTS idx_billing_account_person ON billing_account(person_id)
  WHERE person_id IS NOT NULL;

-- ============================================================================
-- Billing Contacts (to/cc list per account)
-- ============================================================================

CREATE TABLE IF NOT EXISTS billing_contact (
  contact_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  account_id   TEXT NOT NULL REFERENCES billing_account(account_id),
  email        TEXT NOT NULL,
  name         TEXT,
  role         TEXT NOT NULL DEFAULT 'billing_to' CHECK(role IN ('billing_to','ap','cc')),
  is_primary   INTEGER NOT NULL DEFAULT 0 CHECK(is_primary IN (0,1)),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_billing_contact_account ON billing_contact(account_id);

-- ============================================================================
-- Invoices (state machine: draft -> open -> paid | void)
-- ============================================================================

CREATE TABLE IF NOT EXISTS invoice (
  invoice_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  invoice_number TEXT UNIQUE,                                         -- INV-YYYYMM-NNNNN; assigned on issue
  account_id     TEXT NOT NULL REFERENCES billing_account(account_id),
  kind           TEXT NOT NULL CHECK(kind IN ('one_off','net_terms')),
  currency       TEXT NOT NULL DEFAULT 'usd',
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  tax_cents      INTEGER NOT NULL DEFAULT 0,
  total_cents    INTEGER NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','open','paid','void')),
  terms_days     INTEGER,                                             -- null for one_off; 15/30/45/60/90 for net_terms
  issued_at      TEXT,
  due_at         TEXT,
  paid_at        TEXT,
  voided_at      TEXT,
  voided_by      TEXT,
  voided_reason  TEXT,
  metadata_json  TEXT,
  created_by     TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_invoice_account ON invoice(account_id);
CREATE INDEX IF NOT EXISTS idx_invoice_status ON invoice(status);
CREATE INDEX IF NOT EXISTS idx_invoice_due ON invoice(due_at) WHERE status = 'open' AND due_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoice_number ON invoice(invoice_number) WHERE invoice_number IS NOT NULL;

-- ============================================================================
-- Invoice Line Items
-- ============================================================================

CREATE TABLE IF NOT EXISTS invoice_line (
  line_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  invoice_id       TEXT NOT NULL REFERENCES invoice(invoice_id),
  sku              TEXT,
  description      TEXT NOT NULL,
  quantity         INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL,
  amount_cents     INTEGER NOT NULL,                                  -- quantity * unit_price_cents
  metadata_json    TEXT,
  sort_order       INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_invoice_line_invoice ON invoice_line(invoice_id);

-- ============================================================================
-- Payment Attempts (tracks Stripe PaymentIntent lifecycle per invoice)
-- ============================================================================

CREATE TABLE IF NOT EXISTS payment_attempt (
  attempt_id               TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  invoice_id               TEXT NOT NULL REFERENCES invoice(invoice_id),
  stripe_payment_intent_id TEXT,
  amount_cents             INTEGER NOT NULL,
  currency                 TEXT NOT NULL DEFAULT 'usd',
  status                   TEXT NOT NULL DEFAULT 'created' CHECK(status IN (
    'created','requires_action','processing','succeeded','failed','canceled'
  )),
  failure_reason           TEXT,
  created_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_payment_attempt_invoice ON payment_attempt(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_attempt_pi ON payment_attempt(stripe_payment_intent_id)
  WHERE stripe_payment_intent_id IS NOT NULL;

-- ============================================================================
-- Billing Events (immutable normalized event log)
-- ============================================================================

CREATE TABLE IF NOT EXISTS billing_event (
  event_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  provider          TEXT NOT NULL CHECK(provider IN ('arc','stripe')),
  provider_event_id TEXT,                                             -- Stripe event.id or internal UUID
  event_type        TEXT NOT NULL,
  payload_hash      TEXT,                                             -- SHA-256 for forensic dedup
  invoice_id        TEXT REFERENCES invoice(invoice_id),
  status            TEXT NOT NULL DEFAULT 'pending' CHECK(status IN (
    'pending','processing','processed','failed','skipped'
  )),
  error_message     TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  processed_at      TEXT,

  UNIQUE(provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_billing_event_invoice ON billing_event(invoice_id)
  WHERE invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_billing_event_status ON billing_event(status)
  WHERE status IN ('pending','processing');

-- Immutability: prevent updates on processed billing events
CREATE TRIGGER IF NOT EXISTS trg_billing_event_processed_immutable
BEFORE UPDATE ON billing_event
WHEN OLD.status = 'processed'
BEGIN
  SELECT RAISE(ABORT, 'BILLING_EVENT_PROCESSED_IMMUTABLE');
END;

-- ============================================================================
-- Billing Exceptions (ops triage queue)
-- ============================================================================

CREATE TABLE IF NOT EXISTS billing_exception (
  exception_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  exception_class  TEXT NOT NULL,                                     -- e.g. 'settlement_failed','void_paid_race','dunning_exhausted'
  primary_id       TEXT,                                              -- entity that caused the exception
  invoice_id       TEXT REFERENCES invoice(invoice_id),
  details_json     TEXT,
  status           TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at      TEXT,
  resolved_by      TEXT
);

CREATE INDEX IF NOT EXISTS idx_billing_exception_status ON billing_exception(status)
  WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_billing_exception_invoice ON billing_exception(invoice_id)
  WHERE invoice_id IS NOT NULL;

-- ============================================================================
-- Invoice Number Sequence (atomic counter)
-- ============================================================================

CREATE TABLE IF NOT EXISTS billing_sequence (
  sequence_name  TEXT PRIMARY KEY,
  current_value  INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO billing_sequence (sequence_name, current_value) VALUES ('invoice_number', 0);

-- ============================================================================
-- New GL Accounts for Billing
-- ============================================================================

INSERT OR IGNORE INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, description) VALUES
  ('1060', 'Accounts Receivable - Invoices', 'asset', 'debit', 'Outstanding invoice payments due from customers'),
  ('2040', 'Invoice Tax Collected', 'liability', 'credit', 'Sales tax collected on invoices pending remittance'),
  ('4040', 'Invoice Revenue', 'revenue', 'credit', 'Revenue recognized from issued invoices');
