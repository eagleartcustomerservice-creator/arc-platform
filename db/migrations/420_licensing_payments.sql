-- Migration 420: Licensing Payments

CREATE TABLE IF NOT EXISTS licensing_payments (
  payment_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  invoice_id      TEXT NOT NULL,
  org_id          TEXT NOT NULL,
  amount_cents    INTEGER NOT NULL,
  payment_method  TEXT DEFAULT 'other'
    CHECK(payment_method IN ('stripe','wire','check','other')),
  reference       TEXT,
  status          TEXT NOT NULL DEFAULT 'completed'
    CHECK(status IN ('completed','pending','failed','refunded')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_licensing_payments_invoice ON licensing_payments(invoice_id);
CREATE INDEX IF NOT EXISTS idx_licensing_payments_org ON licensing_payments(org_id);
CREATE INDEX IF NOT EXISTS idx_licensing_payments_status ON licensing_payments(status);
