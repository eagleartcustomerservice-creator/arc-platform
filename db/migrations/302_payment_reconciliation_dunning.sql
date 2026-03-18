-- Migration 302: Payment Reconciliation & Dunning
-- payment_reconciliation, dunning_actions, late_fees

CREATE TABLE IF NOT EXISTS payment_reconciliation (
  reconciliation_id TEXT PRIMARY KEY,
  invoice_id        TEXT NOT NULL,
  payment_reference TEXT NOT NULL,
  amount_cents      INTEGER NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'USD',
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','matched','partial','unmatched','disputed')),
  matched_at        TEXT,
  notes             TEXT,
  created_by        TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_payment_recon_invoice
  ON payment_reconciliation(invoice_id);
CREATE INDEX IF NOT EXISTS idx_payment_recon_status
  ON payment_reconciliation(status);

CREATE TABLE IF NOT EXISTS dunning_actions (
  dunning_id    TEXT PRIMARY KEY,
  invoice_id    TEXT NOT NULL,
  account_id    TEXT NOT NULL,
  stage         TEXT NOT NULL CHECK (stage IN ('reminder','warning','final_notice','collections','write_off')),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','cancelled','escalated')),
  scheduled_at  TEXT NOT NULL,
  sent_at       TEXT,
  cancelled_at  TEXT,
  cancelled_by  TEXT,
  notes         TEXT,
  created_by    TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_dunning_invoice
  ON dunning_actions(invoice_id);
CREATE INDEX IF NOT EXISTS idx_dunning_status
  ON dunning_actions(status);

CREATE TABLE IF NOT EXISTS late_fees (
  late_fee_id  TEXT PRIMARY KEY,
  invoice_id   TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  reason       TEXT NOT NULL DEFAULT 'overdue',
  waived       INTEGER NOT NULL DEFAULT 0,
  waived_by    TEXT,
  waived_at    TEXT,
  waive_reason TEXT,
  created_by   TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_late_fees_invoice
  ON late_fees(invoice_id);
