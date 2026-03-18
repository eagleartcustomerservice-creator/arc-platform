-- Migration 109: Business Management Suite — Phase 1
-- Estimates (quotes → invoices), Credit Notes (adjustments), Customer CRM
--
-- Extends the billing system (migration 108) with:
--   - Estimate lifecycle: draft → sent → accepted → invoiced | declined | expired
--   - Credit note lifecycle: draft → issued → void (with ledger reversals)
--   - Customer CRM extensions (address, phone, notes, payment terms)

-- ============================================================================
-- Estimates (quote → invoice conversion)
-- ============================================================================

CREATE TABLE IF NOT EXISTS estimate (
  estimate_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  estimate_number      TEXT UNIQUE,                                          -- EST-YYYYMM-NNNNN; assigned on send
  account_id           TEXT NOT NULL REFERENCES billing_account(account_id),
  currency             TEXT NOT NULL DEFAULT 'usd',
  subtotal_cents       INTEGER NOT NULL DEFAULT 0,
  tax_cents            INTEGER NOT NULL DEFAULT 0,
  total_cents          INTEGER NOT NULL DEFAULT 0,
  status               TEXT NOT NULL DEFAULT 'draft' CHECK(status IN (
    'draft','sent','accepted','declined','expired','invoiced'
  )),
  valid_until          TEXT,                                                 -- ISO datetime; null until sent
  accepted_at          TEXT,
  declined_at          TEXT,
  declined_reason      TEXT,
  expired_at           TEXT,
  notes                TEXT,                                                 -- visible to customer
  terms_text           TEXT,                                                 -- terms & conditions text
  converted_invoice_id TEXT REFERENCES invoice(invoice_id),                  -- set when accepted → invoiced
  metadata_json        TEXT,
  created_by           TEXT NOT NULL,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_estimate_account ON estimate(account_id);
CREATE INDEX IF NOT EXISTS idx_estimate_status ON estimate(status);
CREATE INDEX IF NOT EXISTS idx_estimate_valid_until ON estimate(valid_until)
  WHERE status = 'sent' AND valid_until IS NOT NULL;

-- ============================================================================
-- Estimate Line Items
-- ============================================================================

CREATE TABLE IF NOT EXISTS estimate_line (
  line_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  estimate_id      TEXT NOT NULL REFERENCES estimate(estimate_id),
  sku              TEXT,
  description      TEXT NOT NULL,
  quantity         INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL,
  amount_cents     INTEGER NOT NULL,                                         -- quantity * unit_price_cents
  tax_rate_id      TEXT,                                                     -- Phase 2 FK, nullable for now
  tax_cents        INTEGER NOT NULL DEFAULT 0,
  metadata_json    TEXT,
  sort_order       INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_estimate_line_estimate ON estimate_line(estimate_id);

-- Estimate number sequence
INSERT OR IGNORE INTO billing_sequence (sequence_name, current_value) VALUES ('estimate_number', 0);

-- ============================================================================
-- Credit Notes (adjustments against invoices)
-- ============================================================================

CREATE TABLE IF NOT EXISTS credit_note (
  credit_note_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  credit_note_number TEXT UNIQUE,                                            -- CN-YYYYMM-NNNNN; assigned on issue
  account_id         TEXT NOT NULL REFERENCES billing_account(account_id),
  invoice_id         TEXT REFERENCES invoice(invoice_id),                    -- optional link to original invoice
  currency           TEXT NOT NULL DEFAULT 'usd',
  subtotal_cents     INTEGER NOT NULL DEFAULT 0,
  tax_cents          INTEGER NOT NULL DEFAULT 0,
  total_cents        INTEGER NOT NULL DEFAULT 0,
  status             TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','issued','void')),
  reason             TEXT NOT NULL,
  issued_at          TEXT,
  voided_at          TEXT,
  voided_by          TEXT,
  voided_reason      TEXT,
  metadata_json      TEXT,
  created_by         TEXT NOT NULL,
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_credit_note_account ON credit_note(account_id);
CREATE INDEX IF NOT EXISTS idx_credit_note_invoice ON credit_note(invoice_id)
  WHERE invoice_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_credit_note_status ON credit_note(status);

-- ============================================================================
-- Credit Note Line Items
-- ============================================================================

CREATE TABLE IF NOT EXISTS credit_note_line (
  line_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  credit_note_id   TEXT NOT NULL REFERENCES credit_note(credit_note_id),
  invoice_line_id  TEXT REFERENCES invoice_line(line_id),                    -- optional link to original invoice line
  description      TEXT NOT NULL,
  quantity         INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL,
  amount_cents     INTEGER NOT NULL,                                         -- quantity * unit_price_cents
  metadata_json    TEXT,
  sort_order       INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_credit_note_line_cn ON credit_note_line(credit_note_id);

-- Credit note number sequence
INSERT OR IGNORE INTO billing_sequence (sequence_name, current_value) VALUES ('credit_note_number', 0);

-- ============================================================================
-- Customer Notes (CRM-lite)
-- ============================================================================

CREATE TABLE IF NOT EXISTS customer_note (
  note_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  account_id   TEXT NOT NULL REFERENCES billing_account(account_id),
  note_type    TEXT NOT NULL DEFAULT 'general' CHECK(note_type IN (
    'general','billing','support','meeting','internal'
  )),
  content      TEXT NOT NULL,
  created_by   TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_customer_note_account ON customer_note(account_id);

-- ============================================================================
-- Extend billing_account for CRM
-- ============================================================================

ALTER TABLE billing_account ADD COLUMN phone TEXT;
ALTER TABLE billing_account ADD COLUMN address_line1 TEXT;
ALTER TABLE billing_account ADD COLUMN address_line2 TEXT;
ALTER TABLE billing_account ADD COLUMN city TEXT;
ALTER TABLE billing_account ADD COLUMN state_province TEXT;
ALTER TABLE billing_account ADD COLUMN postal_code TEXT;
ALTER TABLE billing_account ADD COLUMN country TEXT DEFAULT 'US';
ALTER TABLE billing_account ADD COLUMN website TEXT;
ALTER TABLE billing_account ADD COLUMN payment_terms_days INTEGER DEFAULT 30;
ALTER TABLE billing_account ADD COLUMN credit_limit_cents INTEGER;
ALTER TABLE billing_account ADD COLUMN tax_id TEXT;
ALTER TABLE billing_account ADD COLUMN account_status TEXT DEFAULT 'active' CHECK(account_status IN ('active','inactive','suspended'));

-- ============================================================================
-- New GL Accounts
-- ============================================================================

INSERT OR IGNORE INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, description) VALUES
  ('4050', 'Credit Note Adjustments', 'revenue', 'credit', 'Revenue reductions from issued credit notes'),
  ('1070', 'Customer Deposits', 'asset', 'debit', 'Customer deposit and prepayment balances');
