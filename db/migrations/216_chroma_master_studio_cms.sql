-- ─────────────────────────────────────────────────────────────────────────────
-- 216  Chroma Master Studio (CMS) v1 Foundation
--
-- Purpose:
--   Establish CMS as a first-class mastering module with deterministic
--   session/edit-graph tracking and render/manifest lifecycle records.
--
-- Scope in this migration:
--   - cms_sessions
--   - cms_edit_graphs (immutable graph versions)
--   - cms_renders (preview/master job state)
--   - cms_master_manifests
--
-- Notes:
--   - This migration creates persistence primitives only.
--   - Worker execution + export attestation writing are implemented in
--     subsequent application layers.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS cms_sessions (
  id                TEXT PRIMARY KEY,  -- cms_<uuid>
  asset_id          TEXT NOT NULL,
  input_object_key  TEXT NOT NULL,
  input_sha256      TEXT NOT NULL,
  input_mime        TEXT NOT NULL,
  status            TEXT NOT NULL
    CHECK (status IN ('draft', 'rendering', 'ready', 'exporting', 'exported', 'failed')),
  policy_id         TEXT NOT NULL,
  created_by        TEXT NOT NULL,
  created_at        TEXT NOT NULL,
  updated_at        TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cms_sessions_status_updated
  ON cms_sessions(status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_sessions_asset_updated
  ON cms_sessions(asset_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_sessions_policy
  ON cms_sessions(policy_id);

CREATE TABLE IF NOT EXISTS cms_edit_graphs (
  id            TEXT PRIMARY KEY,  -- cmg_<uuid>
  session_id    TEXT NOT NULL,
  version       INTEGER NOT NULL CHECK (version > 0),
  graph_json    TEXT NOT NULL,
  graph_sha256  TEXT NOT NULL,
  created_by    TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  UNIQUE(session_id, version),
  UNIQUE(session_id, graph_sha256),
  FOREIGN KEY (session_id) REFERENCES cms_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cms_edit_graphs_session_created
  ON cms_edit_graphs(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_edit_graphs_sha
  ON cms_edit_graphs(graph_sha256);

CREATE TABLE IF NOT EXISTS cms_renders (
  id                        TEXT PRIMARY KEY,  -- cmr_<uuid>
  session_id                TEXT NOT NULL,
  graph_sha256              TEXT NOT NULL,
  kind                      TEXT NOT NULL CHECK (kind IN ('preview', 'master')),
  status                    TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  out_object_key            TEXT DEFAULT NULL,
  out_sha256                TEXT DEFAULT NULL,
  out_bytes                 INTEGER DEFAULT NULL,
  out_width                 INTEGER DEFAULT NULL,
  out_height                INTEGER DEFAULT NULL,
  out_dpi_x                 REAL DEFAULT NULL,
  out_dpi_y                 REAL DEFAULT NULL,
  out_icc_profile_sha256    TEXT DEFAULT NULL,
  error_code                TEXT DEFAULT NULL,
  error_message             TEXT DEFAULT NULL,
  created_at                TEXT NOT NULL,
  started_at                TEXT DEFAULT NULL,
  finished_at               TEXT DEFAULT NULL,
  UNIQUE(session_id, kind, graph_sha256),
  FOREIGN KEY (session_id) REFERENCES cms_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cms_renders_session_created
  ON cms_renders(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_renders_status
  ON cms_renders(status, kind, created_at DESC);

CREATE TABLE IF NOT EXISTS cms_master_manifests (
  id                TEXT PRIMARY KEY,  -- cmm_<uuid>
  session_id        TEXT NOT NULL,
  graph_sha256      TEXT NOT NULL,
  manifest_json     TEXT NOT NULL,
  manifest_sha256   TEXT NOT NULL,
  attestation_id    TEXT DEFAULT NULL,
  created_at        TEXT NOT NULL,
  UNIQUE(session_id, graph_sha256),
  UNIQUE(manifest_sha256),
  FOREIGN KEY (session_id) REFERENCES cms_sessions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cms_manifests_session_created
  ON cms_master_manifests(session_id, created_at DESC);
