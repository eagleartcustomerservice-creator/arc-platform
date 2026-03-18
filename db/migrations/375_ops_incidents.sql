-- Operational incidents — auto-raised on production scope decommission.
-- Separate from efos_incidents (quality/SLA) and cms_incidents (color science).

CREATE TABLE IF NOT EXISTS ops_incidents (
  id              TEXT PRIMARY KEY,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  severity        TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  subject_type    TEXT NOT NULL,
  subject_id      TEXT NOT NULL,
  title           TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),
  acknowledged_at TEXT,
  acknowledged_by TEXT,
  resolved_at     TEXT,
  resolved_by     TEXT
);

CREATE INDEX IF NOT EXISTS idx_ops_incidents_status ON ops_incidents(status);
CREATE INDEX IF NOT EXISTS idx_ops_incidents_subject ON ops_incidents(subject_type, subject_id);

-- Evidence attachments for operational incidents
CREATE TABLE IF NOT EXISTS ops_incident_evidence (
  id              TEXT PRIMARY KEY,
  incident_id     TEXT NOT NULL,
  evidence_type   TEXT NOT NULL,
  evidence_json   TEXT NOT NULL,
  evidence_sha256 TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_ops_incident_evidence_incident ON ops_incident_evidence(incident_id, created_at);
