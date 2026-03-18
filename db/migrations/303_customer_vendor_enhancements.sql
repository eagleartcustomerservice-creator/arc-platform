-- Migration 303: Customer & Vendor Enhancements
-- customer_health_scores, customer_merge_log, vendor_contacts, vendor_performance, vendor_compliance

CREATE TABLE IF NOT EXISTS customer_health_scores (
  score_id    TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL,
  score       INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
  factors     TEXT NOT NULL DEFAULT '{}',
  computed_at TEXT NOT NULL DEFAULT (datetime('now')),
  computed_by TEXT NOT NULL DEFAULT 'system'
);

CREATE INDEX IF NOT EXISTS idx_customer_health_account
  ON customer_health_scores(account_id, computed_at DESC);

CREATE TABLE IF NOT EXISTS customer_merge_log (
  merge_id         TEXT PRIMARY KEY,
  target_account_id TEXT NOT NULL,
  source_account_id TEXT NOT NULL,
  fields_merged    TEXT NOT NULL DEFAULT '{}',
  merged_by        TEXT NOT NULL,
  merged_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS vendor_contacts (
  contact_id  TEXT PRIMARY KEY,
  vendor_id   TEXT NOT NULL,
  name        TEXT NOT NULL,
  email       TEXT,
  phone       TEXT,
  role        TEXT,
  is_primary  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_vendor_contacts_vendor
  ON vendor_contacts(vendor_id);

CREATE TABLE IF NOT EXISTS vendor_performance (
  performance_id TEXT PRIMARY KEY,
  vendor_id      TEXT NOT NULL,
  period_start   TEXT NOT NULL,
  period_end     TEXT NOT NULL,
  quality_score  INTEGER CHECK (quality_score >= 0 AND quality_score <= 100),
  delivery_score INTEGER CHECK (delivery_score >= 0 AND delivery_score <= 100),
  price_score    INTEGER CHECK (price_score >= 0 AND price_score <= 100),
  overall_score  INTEGER CHECK (overall_score >= 0 AND overall_score <= 100),
  notes          TEXT,
  scored_by      TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_vendor_perf_vendor
  ON vendor_performance(vendor_id, period_start DESC);

CREATE TABLE IF NOT EXISTS vendor_compliance (
  compliance_id   TEXT PRIMARY KEY,
  vendor_id       TEXT NOT NULL,
  compliance_type TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','compliant','non_compliant','expired')),
  expires_at      TEXT,
  document_url    TEXT,
  notes           TEXT,
  reviewed_by     TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_vendor_compliance_vendor
  ON vendor_compliance(vendor_id);
