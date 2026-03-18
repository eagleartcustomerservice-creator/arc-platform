-- CMS Evidence — generic evidence store + link table for governance-first attach
-- Supports attested JSON evidence bundles linked to cms_session, incident, etc.

CREATE TABLE IF NOT EXISTS cms_evidence (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL,          -- e.g. 'cms_verify_bundle'
  subject_type    TEXT NOT NULL,          -- e.g. 'cms_session'
  subject_id      TEXT NOT NULL,
  evidence_json   TEXT NOT NULL,          -- canonical JSON payload
  evidence_sha256 TEXT NOT NULL,          -- SHA-256 of evidence_json
  attestation_id  TEXT,                   -- optional attestation reference
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cms_evidence_subject
  ON cms_evidence (subject_type, subject_id);

CREATE TABLE IF NOT EXISTS cms_evidence_links (
  id          TEXT PRIMARY KEY,
  evidence_id TEXT NOT NULL REFERENCES cms_evidence(id),
  link_type   TEXT NOT NULL,              -- e.g. 'cms_session', 'incident'
  link_id     TEXT NOT NULL,
  action_id   TEXT,                       -- signed action that created this link
  created_by  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cms_evidence_links_target
  ON cms_evidence_links (link_type, link_id);
