-- 320_cms_color_specs.sql
-- Adds governed color specification definitions + freezes color_spec_id and pipeline_version on sessions.
-- Completes the governance triad: cpc_id + metrics_pack_id + color_spec_id are all frozen at session creation.

-- ── Immutable color spec definitions ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cms_color_specs (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  version             INTEGER NOT NULL DEFAULT 1,
  status              TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','retired')),

  -- Color science parameters (flat columns for DB-level enforcement)
  working_space       TEXT NOT NULL,          -- e.g. 'lab_d50', 'AdobeRGB1998', 'ProPhotoRGB'
  illuminant          TEXT NOT NULL DEFAULT 'D50',
  observer            TEXT NOT NULL DEFAULT '2deg',
  intent              TEXT NOT NULL DEFAULT 'print' CHECK (intent IN ('print','proof','display','archive')),
  target_profile_ref  TEXT,                   -- ICC profile key/URI reference

  -- Immutability hash — computed on activation, locks parameters
  spec_hash           TEXT,

  created_by          TEXT NOT NULL,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cms_color_specs_name_ver
  ON cms_color_specs(name, version);

CREATE INDEX IF NOT EXISTS idx_cms_color_specs_status
  ON cms_color_specs(status);

-- ── Freeze color spec + pipeline version on sessions ─────────────────────────
ALTER TABLE cms_sessions ADD COLUMN color_spec_id TEXT REFERENCES cms_color_specs(id);
ALTER TABLE cms_sessions ADD COLUMN pipeline_version TEXT;

CREATE INDEX IF NOT EXISTS idx_cms_sessions_color_spec_id ON cms_sessions(color_spec_id);

-- ── Add color_spec_id to scorecards for full provenance chain ────────────────
ALTER TABLE cms_scorecards ADD COLUMN color_spec_id TEXT REFERENCES cms_color_specs(id);
