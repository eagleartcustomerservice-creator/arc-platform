-- Migration 422: Exchange Surveillance — Suspicious Activity Tracking

CREATE TABLE IF NOT EXISTS exchange_suspicious_activities (
  activity_id     TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id       TEXT NOT NULL,
  listing_id      TEXT,
  activity_type   TEXT NOT NULL
    CHECK(activity_type IN ('wash_trade','spoofing','layering','pump_dump','structuring','unusual_volume','insider_suspicion')),
  description     TEXT NOT NULL,
  evidence_json   TEXT,
  severity        TEXT NOT NULL DEFAULT 'medium'
    CHECK(severity IN ('low','medium','high','critical')),
  sar_filed       INTEGER NOT NULL DEFAULT 0 CHECK(sar_filed IN (0, 1)),
  resolved        INTEGER NOT NULL DEFAULT 0 CHECK(resolved IN (0, 1)),
  resolved_by     TEXT,
  resolved_at     TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_exchange_sa_person ON exchange_suspicious_activities(person_id);
CREATE INDEX IF NOT EXISTS idx_exchange_sa_type ON exchange_suspicious_activities(activity_type);
CREATE INDEX IF NOT EXISTS idx_exchange_sa_severity ON exchange_suspicious_activities(severity);
CREATE INDEX IF NOT EXISTS idx_exchange_sa_sar ON exchange_suspicious_activities(sar_filed);
