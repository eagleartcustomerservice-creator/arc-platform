-- Migration 110: Recurring Invoices + Tax Configuration
--
-- Phase 2 of the ARC Business Management Suite.
--
-- Adds:
--   - tax_rate table (basis-point rates, country/region, active flag)
--   - recurring_schedule + recurring_schedule_line (recurring invoice templates)
--   - recurring_invoice_log (generation history)
--   - ALTER billing_account: default_tax_rate_id
--   - ALTER invoice_line: tax_rate_id, tax_cents
--   - ALTER invoice: recurring_schedule_id
--   - billing_sequence seed for recurring_schedule_number

-- ── Tax Rate ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS tax_rate (
  tax_rate_id   TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name          TEXT NOT NULL,
  rate_bps      INTEGER NOT NULL CHECK(rate_bps >= 0 AND rate_bps <= 10000),
  country       TEXT DEFAULT 'US',
  region        TEXT,
  description   TEXT,
  is_active     INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_tax_rate_active ON tax_rate(is_active);
CREATE INDEX IF NOT EXISTS idx_tax_rate_country ON tax_rate(country);

-- ── Recurring Schedule ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS recurring_schedule (
  schedule_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  schedule_number   TEXT UNIQUE,
  account_id        TEXT NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'usd',
  frequency         TEXT NOT NULL CHECK(frequency IN ('weekly','biweekly','monthly','quarterly','yearly')),
  interval_count    INTEGER NOT NULL DEFAULT 1,
  day_of_month      INTEGER CHECK(day_of_month IS NULL OR (day_of_month >= 1 AND day_of_month <= 28)),
  start_date        TEXT NOT NULL,
  end_date          TEXT,
  next_run_date     TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused','completed','canceled')),
  auto_send         INTEGER NOT NULL DEFAULT 0,
  notes             TEXT,
  metadata_json     TEXT,
  created_by        TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),

  FOREIGN KEY (account_id) REFERENCES billing_account(account_id)
);

CREATE INDEX IF NOT EXISTS idx_recurring_schedule_account ON recurring_schedule(account_id);
CREATE INDEX IF NOT EXISTS idx_recurring_schedule_status ON recurring_schedule(status);
CREATE INDEX IF NOT EXISTS idx_recurring_schedule_next_run ON recurring_schedule(next_run_date) WHERE status = 'active';

-- ── Recurring Schedule Lines ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS recurring_schedule_line (
  line_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  schedule_id       TEXT NOT NULL,
  sku               TEXT,
  description       TEXT NOT NULL,
  quantity          INTEGER NOT NULL DEFAULT 1,
  unit_price_cents  INTEGER NOT NULL,
  tax_rate_id       TEXT,
  metadata_json     TEXT,
  sort_order        INTEGER NOT NULL DEFAULT 0,

  FOREIGN KEY (schedule_id) REFERENCES recurring_schedule(schedule_id),
  FOREIGN KEY (tax_rate_id) REFERENCES tax_rate(tax_rate_id)
);

CREATE INDEX IF NOT EXISTS idx_recurring_schedule_line_schedule ON recurring_schedule_line(schedule_id);

-- ── Recurring Invoice Log ───────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS recurring_invoice_log (
  log_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  schedule_id       TEXT NOT NULL,
  invoice_id        TEXT NOT NULL,
  period_start      TEXT NOT NULL,
  period_end        TEXT NOT NULL,
  generated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),

  FOREIGN KEY (schedule_id) REFERENCES recurring_schedule(schedule_id),
  FOREIGN KEY (invoice_id) REFERENCES invoice(invoice_id)
);

CREATE INDEX IF NOT EXISTS idx_recurring_invoice_log_schedule ON recurring_invoice_log(schedule_id);
CREATE INDEX IF NOT EXISTS idx_recurring_invoice_log_invoice ON recurring_invoice_log(invoice_id);

-- ── ALTER Existing Tables ───────────────────────────────────────────────────────

-- Account-level default tax rate
ALTER TABLE billing_account ADD COLUMN default_tax_rate_id TEXT REFERENCES tax_rate(tax_rate_id);

-- Line-level tax fields
ALTER TABLE invoice_line ADD COLUMN tax_rate_id TEXT REFERENCES tax_rate(tax_rate_id);
ALTER TABLE invoice_line ADD COLUMN tax_cents INTEGER NOT NULL DEFAULT 0;

-- Link invoice back to recurring schedule
ALTER TABLE invoice ADD COLUMN recurring_schedule_id TEXT REFERENCES recurring_schedule(schedule_id);

CREATE INDEX IF NOT EXISTS idx_invoice_recurring ON invoice(recurring_schedule_id) WHERE recurring_schedule_id IS NOT NULL;

-- ── Sequence ────────────────────────────────────────────────────────────────────

INSERT OR IGNORE INTO billing_sequence (sequence_name, current_value) VALUES ('recurring_schedule_number', 0);
