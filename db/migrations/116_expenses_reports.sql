-- Migration 116: Expense Tracking + Financial Reports
--
-- Phase 3 of the ARC Business Management Suite.
--
-- Adds:
--   - expense_category table (mapped to chart_of_accounts GL accounts)
--   - expense table (full lifecycle: draft → submitted → approved → paid)
--   - 5 new GL expense accounts (5060–5100)
--   - billing_sequence entry for EXP-YYYYMM-NNNNN numbering
--   - Seeded expense categories (VENDOR, EMPLOYEE, SOFTWARE, OFFICE, TRAVEL, OPERATING)

-- ── New GL Accounts ──────────────────────────────────────────────────────────

INSERT OR IGNORE INTO chart_of_accounts (account_code, account_name, account_type, normal_balance, description) VALUES
  ('5060', 'Vendor Expenses',          'expense', 'debit', 'Payments to third-party vendors'),
  ('5070', 'Employee Reimbursements',  'expense', 'debit', 'Employee out-of-pocket expense reimbursements'),
  ('5080', 'Software & Subscriptions', 'expense', 'debit', 'SaaS subscriptions and software licenses'),
  ('5090', 'Office & Supplies',        'expense', 'debit', 'Office supplies and equipment'),
  ('5100', 'Travel & Entertainment',   'expense', 'debit', 'Business travel, meals, and entertainment');

-- ── Expense Category ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS expense_category (
  category_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name            TEXT NOT NULL,
  code            TEXT NOT NULL UNIQUE,
  gl_account_code TEXT NOT NULL REFERENCES chart_of_accounts(account_code),
  description     TEXT,
  is_active       INTEGER NOT NULL DEFAULT 1,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_expense_category_active ON expense_category(is_active);
CREATE INDEX IF NOT EXISTS idx_expense_category_code ON expense_category(code);

-- ── Expense ───────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS expense (
  expense_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  expense_number  TEXT UNIQUE,              -- EXP-YYYYMM-NNNNN; assigned on submit
  category_id     TEXT NOT NULL REFERENCES expense_category(category_id),
  vendor_name     TEXT NOT NULL,
  description     TEXT NOT NULL,
  amount_cents    INTEGER NOT NULL CHECK(amount_cents > 0),
  currency        TEXT NOT NULL DEFAULT 'usd',
  expense_date    TEXT NOT NULL,            -- ISO date (YYYY-MM-DD) when expense occurred
  status          TEXT NOT NULL DEFAULT 'draft' CHECK(status IN (
    'draft','submitted','approved','paid','rejected','void'
  )),
  payment_method  TEXT CHECK(payment_method IN ('cash','check','card','bank_transfer','other')),
  receipt_url     TEXT,
  notes           TEXT,
  submitted_by    TEXT NOT NULL,            -- person_id who will submit (required at creation)
  submitted_at    TEXT,
  approved_by     TEXT,
  approved_at     TEXT,
  paid_at         TEXT,
  rejected_at     TEXT,
  rejected_reason TEXT,
  voided_at       TEXT,
  voided_by       TEXT,
  voided_reason   TEXT,
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_expense_status        ON expense(status);
CREATE INDEX IF NOT EXISTS idx_expense_category      ON expense(category_id);
CREATE INDEX IF NOT EXISTS idx_expense_date          ON expense(expense_date);
CREATE INDEX IF NOT EXISTS idx_expense_submitted_by  ON expense(submitted_by);
CREATE INDEX IF NOT EXISTS idx_expense_number        ON expense(expense_number) WHERE expense_number IS NOT NULL;

-- ── Expense Number Sequence ───────────────────────────────────────────────────

INSERT OR IGNORE INTO billing_sequence (sequence_name, current_value) VALUES ('expense_number', 0);

-- ── Seed Expense Categories ───────────────────────────────────────────────────

INSERT OR IGNORE INTO expense_category (category_id, name, code, gl_account_code, description) VALUES
  (lower(hex(randomblob(16))), 'Vendor Payments',          'VENDOR',    '5060', 'Payments to third-party vendors and suppliers'),
  (lower(hex(randomblob(16))), 'Employee Reimbursements',  'EMPLOYEE',  '5070', 'Employee out-of-pocket expense reimbursements'),
  (lower(hex(randomblob(16))), 'Software & Subscriptions', 'SOFTWARE',  '5080', 'SaaS subscriptions and software licenses'),
  (lower(hex(randomblob(16))), 'Office & Supplies',        'OFFICE',    '5090', 'Office supplies, furniture, and equipment'),
  (lower(hex(randomblob(16))), 'Travel & Entertainment',   'TRAVEL',    '5100', 'Business travel, meals, and entertainment'),
  (lower(hex(randomblob(16))), 'General Operating',        'OPERATING', '5050', 'General operating costs not in other categories');
