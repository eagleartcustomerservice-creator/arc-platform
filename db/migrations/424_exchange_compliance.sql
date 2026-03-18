-- Migration 424: Exchange Settlement Monitoring + Compliance

CREATE TABLE IF NOT EXISTS exchange_settlement_monitor (
  monitor_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  trade_id            TEXT NOT NULL,
  listing_id          TEXT NOT NULL,
  expected_settlement TEXT NOT NULL,
  actual_settlement   TEXT,
  status              TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','completed','failed','stuck','manually_resolved')),
  alert_sent          INTEGER NOT NULL DEFAULT 0 CHECK(alert_sent IN (0, 1)),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_settle_trade ON exchange_settlement_monitor(trade_id);
CREATE INDEX IF NOT EXISTS idx_exchange_settle_status ON exchange_settlement_monitor(status);

CREATE TABLE IF NOT EXISTS exchange_regulatory_reports (
  report_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  report_type         TEXT NOT NULL
    CHECK(report_type IN ('daily_trade','monthly_summary','sar_filing','audit_trail')),
  report_date         TEXT NOT NULL,
  listing_id          TEXT,
  report_json         TEXT NOT NULL,
  trade_count         INTEGER,
  total_volume_usd    REAL,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_reports_type ON exchange_regulatory_reports(report_type);
CREATE INDEX IF NOT EXISTS idx_exchange_reports_date ON exchange_regulatory_reports(report_date);

CREATE TABLE IF NOT EXISTS exchange_audit_trail (
  audit_id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  action_type         TEXT NOT NULL
    CHECK(action_type IN ('order_placed','order_cancelled','order_modified','trade_executed','settlement_completed','settlement_failed','listing_halted','listing_resumed','dividend_distributed')),
  entity_type         TEXT,
  entity_id           TEXT,
  person_id           TEXT,
  details_json        TEXT,
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_audit_type ON exchange_audit_trail(action_type);
CREATE INDEX IF NOT EXISTS idx_exchange_audit_entity ON exchange_audit_trail(entity_id);
CREATE INDEX IF NOT EXISTS idx_exchange_audit_person ON exchange_audit_trail(person_id);
CREATE INDEX IF NOT EXISTS idx_exchange_audit_created ON exchange_audit_trail(created_at);
