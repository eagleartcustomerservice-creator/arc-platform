-- Migration 421: Exchange Risk Infrastructure

CREATE TABLE IF NOT EXISTS exchange_circuit_breakers (
  breaker_id        TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  listing_id        TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','halted','cooling_down')),
  halt_reason       TEXT
    CHECK(halt_reason IN ('price_move','manual','regulatory','system','fraud')),
  trigger_value     REAL,
  threshold_pct     REAL NOT NULL DEFAULT 20.0,
  window_minutes    INTEGER NOT NULL DEFAULT 10,
  cooldown_minutes  INTEGER NOT NULL DEFAULT 15,
  halted_at         TEXT,
  resumes_at        TEXT,
  halted_by         TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_cb_listing ON exchange_circuit_breakers(listing_id);
CREATE INDEX IF NOT EXISTS idx_exchange_cb_status ON exchange_circuit_breakers(status);

CREATE TABLE IF NOT EXISTS exchange_position_limits (
  limit_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  listing_id        TEXT,
  kyc_level         TEXT NOT NULL
    CHECK(kyc_level IN ('none','basic','standard','enhanced')),
  max_shares        INTEGER NOT NULL,
  max_pct_of_total  REAL,
  status            TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','disabled')),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_pos_listing ON exchange_position_limits(listing_id);
CREATE INDEX IF NOT EXISTS idx_exchange_pos_kyc ON exchange_position_limits(kyc_level);

CREATE TABLE IF NOT EXISTS exchange_risk_events (
  event_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  listing_id        TEXT,
  event_type        TEXT NOT NULL
    CHECK(event_type IN ('circuit_breaker_triggered','circuit_breaker_reset','position_limit_exceeded','order_rejected','listing_halted','listing_resumed','suspicious_order')),
  severity          TEXT NOT NULL DEFAULT 'info'
    CHECK(severity IN ('info','warning','critical')),
  description       TEXT NOT NULL,
  metadata_json     TEXT,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_risk_listing ON exchange_risk_events(listing_id);
CREATE INDEX IF NOT EXISTS idx_exchange_risk_type ON exchange_risk_events(event_type);
CREATE INDEX IF NOT EXISTS idx_exchange_risk_severity ON exchange_risk_events(severity);

-- Seed: Default position limits per KYC level (global, no specific listing)
INSERT OR IGNORE INTO exchange_position_limits (limit_id, listing_id, kyc_level, max_shares, max_pct_of_total, status) VALUES
  ('pos_none',     NULL, 'none',     100,   0.01, 'active'),
  ('pos_basic',    NULL, 'basic',    1000,  0.05, 'active'),
  ('pos_standard', NULL, 'standard', 5000,  0.10, 'active'),
  ('pos_enhanced', NULL, 'enhanced', 25000, 0.25, 'active');
