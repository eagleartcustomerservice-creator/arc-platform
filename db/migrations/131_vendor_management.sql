-- Migration 131: Vendor Management
--
-- Adds a dedicated vendor table for managing suppliers and service providers.
-- Vendors can be linked to expenses for better tracking and reporting.

CREATE TABLE IF NOT EXISTS vendor (
  vendor_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name              TEXT NOT NULL,
  contact_name      TEXT,
  email             TEXT,
  phone             TEXT,
  website           TEXT,
  address_line1     TEXT,
  address_line2     TEXT,
  city              TEXT,
  state_province    TEXT,
  postal_code       TEXT,
  country           TEXT,
  tax_id            TEXT,
  payment_terms_days INTEGER NOT NULL DEFAULT 30,
  currency          TEXT NOT NULL DEFAULT 'usd',
  notes             TEXT,
  status            TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
  created_by        TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_vendor_status ON vendor(status);
CREATE INDEX IF NOT EXISTS idx_vendor_name ON vendor(name);
