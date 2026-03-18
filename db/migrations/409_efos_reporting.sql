-- Migration 409: EFOS Reporting — Report Snapshots
CREATE TABLE IF NOT EXISTS efos_reports (
  report_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  period        TEXT NOT NULL CHECK(period IN ('daily','weekly','monthly','custom')),
  start_date    TEXT,
  end_date      TEXT,
  report_json   TEXT NOT NULL,
  created_by    TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_efos_reports_period ON efos_reports(period);
CREATE INDEX IF NOT EXISTS idx_efos_reports_created ON efos_reports(created_at);
