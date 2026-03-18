-- EFOS Incident Ledger — idempotent, auditable SLA violation tracking
-- incident_key UNIQUE prevents duplicate incidents per job per threshold tier.
-- Auto-resolved by system when job becomes anchored.

CREATE TABLE IF NOT EXISTS efos_incidents (
  incident_id         TEXT PRIMARY KEY,
  incident_key        TEXT NOT NULL UNIQUE,
  kind                TEXT NOT NULL,
  severity            TEXT NOT NULL CHECK (severity IN ('warning', 'critical', 'severe')),
  status              TEXT NOT NULL CHECK (status IN ('open', 'acknowledged', 'resolved')),
  job_id              TEXT NOT NULL,
  attestation_id      TEXT,
  manifest_id         TEXT,
  chain               TEXT,
  network             TEXT,
  first_detected_at   TEXT NOT NULL,
  last_detected_at    TEXT NOT NULL,
  detected_count      INTEGER NOT NULL DEFAULT 1,
  ready_finalized_at  TEXT,
  ready_age_hours     REAL,
  message             TEXT NOT NULL,
  details_json        TEXT NOT NULL DEFAULT '{}',
  acknowledged_at     TEXT,
  acknowledged_by     TEXT,
  resolved_at         TEXT,
  resolved_by         TEXT,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_efos_incidents_status ON efos_incidents(status);
CREATE INDEX IF NOT EXISTS idx_efos_incidents_kind   ON efos_incidents(kind);
CREATE INDEX IF NOT EXISTS idx_efos_incidents_job    ON efos_incidents(job_id);
