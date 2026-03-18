-- ─────────────────────────────────────────────────────────────────────────────
-- 324  Edit Recipes + Proof Renders
--
-- Purpose:
--   1. Create cms_edit_recipes for committed, attested edit recipes
--   2. Rebuild cms_renders to allow kind='proof' and add recipe_id FK
--
-- cms_edit_recipes is the commitment layer over cms_edit_graphs:
--   An edit graph is a raw version. A recipe is a committed, hashed,
--   attestation-ready snapshot that references a specific graph version.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Edit recipes table
CREATE TABLE IF NOT EXISTS cms_edit_recipes (
  id              TEXT PRIMARY KEY,       -- rcp_<uuid>
  session_id      TEXT NOT NULL,
  graph_id        TEXT NOT NULL,          -- FK → cms_edit_graphs(id)
  graph_sha256    TEXT NOT NULL,          -- denormalized for fast lookup
  recipe_json     TEXT NOT NULL,          -- canonical JSON of the recipe envelope
  recipe_hash     TEXT NOT NULL,          -- SHA-256 of recipe_json
  status          TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'committed')),
  committed_at    TEXT DEFAULT NULL,
  committed_by    TEXT DEFAULT NULL,
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  UNIQUE(session_id, recipe_hash),
  FOREIGN KEY (session_id) REFERENCES cms_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (graph_id) REFERENCES cms_edit_graphs(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_cms_edit_recipes_session
  ON cms_edit_recipes(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_edit_recipes_status
  ON cms_edit_recipes(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_edit_recipes_hash
  ON cms_edit_recipes(recipe_hash);

-- 2. Rebuild cms_renders to add proof kind + recipe_id
CREATE TABLE cms_renders_new (
  id                        TEXT PRIMARY KEY,
  session_id                TEXT NOT NULL,
  graph_sha256              TEXT NOT NULL,
  kind                      TEXT NOT NULL CHECK (kind IN ('preview', 'master', 'proof')),
  status                    TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  recipe_id                 TEXT DEFAULT NULL,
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
  render_fingerprint_sha256 TEXT DEFAULT NULL,
  export_spec_json          TEXT DEFAULT NULL,
  export_spec_sha256        TEXT DEFAULT NULL,
  preview_size              INTEGER DEFAULT NULL,
  engine_build_id           TEXT DEFAULT NULL,
  worker_version            TEXT DEFAULT NULL,
  FOREIGN KEY (session_id) REFERENCES cms_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (recipe_id) REFERENCES cms_edit_recipes(id) ON DELETE SET NULL
);

INSERT INTO cms_renders_new (
  id, session_id, graph_sha256, kind, status,
  out_object_key, out_sha256, out_bytes, out_width, out_height,
  out_dpi_x, out_dpi_y, out_icc_profile_sha256,
  error_code, error_message,
  created_at, started_at, finished_at,
  render_fingerprint_sha256, export_spec_json, export_spec_sha256,
  preview_size, engine_build_id, worker_version
)
SELECT
  id, session_id, graph_sha256, kind, status,
  out_object_key, out_sha256, out_bytes, out_width, out_height,
  out_dpi_x, out_dpi_y, out_icc_profile_sha256,
  error_code, error_message,
  created_at, started_at, finished_at,
  render_fingerprint_sha256, export_spec_json, export_spec_sha256,
  preview_size, engine_build_id, worker_version
FROM cms_renders;

DROP TABLE cms_renders;

ALTER TABLE cms_renders_new RENAME TO cms_renders;

CREATE INDEX IF NOT EXISTS idx_cms_renders_session_created
  ON cms_renders(session_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_renders_status
  ON cms_renders(status, kind, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cms_renders_fp
  ON cms_renders(render_fingerprint_sha256, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cms_renders_fp_unique
  ON cms_renders(session_id, kind, render_fingerprint_sha256);

CREATE INDEX IF NOT EXISTS idx_cms_renders_recipe
  ON cms_renders(recipe_id);
