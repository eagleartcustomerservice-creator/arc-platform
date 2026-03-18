-- 321_cms_incidents.sql
-- CMS incident lifecycle table for color-science control plane.
-- Polymorphic subject (cms_session, cms_render, cms_scorecard).

CREATE TABLE IF NOT EXISTS cms_incidents (
  id              TEXT PRIMARY KEY,
  subject_type    TEXT NOT NULL CHECK (subject_type IN ('cms_session','cms_render','cms_scorecard')),
  subject_id      TEXT NOT NULL,
  severity        TEXT NOT NULL CHECK (severity IN ('warning','critical')),
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','acknowledged','resolved')),
  title           TEXT NOT NULL,
  details_json    TEXT,

  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT (datetime('now')),

  acknowledged_at TEXT,
  acknowledged_by TEXT,
  resolved_at     TEXT,
  resolved_by     TEXT
);

CREATE INDEX IF NOT EXISTS idx_cms_incidents_status
  ON cms_incidents(status);

CREATE INDEX IF NOT EXISTS idx_cms_incidents_subject
  ON cms_incidents(subject_type, subject_id);

CREATE INDEX IF NOT EXISTS idx_cms_incidents_severity
  ON cms_incidents(severity);
