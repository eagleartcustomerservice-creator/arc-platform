-- ─────────────────────────────────────────────────────────────────────────────
-- 218  Chroma Develop Module (EditRecipe v1)
--
-- Purpose:
--   Persistence primitives for deterministic, non-destructive RAW develop flow:
--   RAW Asset -> EditRecipe v1 -> Render Jobs -> Lock Gate -> ADE/EFOS handoff
--
-- Includes:
--   - chroma_raw_assets
--   - chroma_raw_upload_sessions (supports initiate/complete upload contract)
--   - chroma_edit_recipes
--   - chroma_renders
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS chroma_raw_assets (
  id TEXT PRIMARY KEY,                 -- ra_<uuid>
  org_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,                  -- image/x-sony-arw, image/x-canon-cr2, etc.
  byte_length INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  storage_key TEXT NOT NULL,           -- object storage pointer
  captured_at TEXT DEFAULT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chroma_raw_assets_org_created
  ON chroma_raw_assets(org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chroma_raw_assets_sha
  ON chroma_raw_assets(sha256);

CREATE TABLE IF NOT EXISTS chroma_raw_upload_sessions (
  id TEXT PRIMARY KEY,                 -- rus_<uuid>
  org_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  byte_length INTEGER NOT NULL,
  storage_key TEXT NOT NULL,
  expected_sha256 TEXT DEFAULT NULL,
  status TEXT NOT NULL CHECK (status IN ('initiated', 'completed', 'expired')),
  raw_asset_id TEXT DEFAULT NULL,
  created_at TEXT NOT NULL,
  completed_at TEXT DEFAULT NULL,
  FOREIGN KEY(raw_asset_id) REFERENCES chroma_raw_assets(id)
);

CREATE INDEX IF NOT EXISTS idx_chroma_raw_upload_sessions_org_status
  ON chroma_raw_upload_sessions(org_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS chroma_edit_recipes (
  id TEXT PRIMARY KEY,                 -- er_<uuid>
  org_id TEXT NOT NULL,
  raw_asset_id TEXT NOT NULL,
  recipe_json TEXT NOT NULL,
  recipe_sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'locked', 'archived')),
  created_at TEXT NOT NULL,
  locked_at TEXT DEFAULT NULL,
  FOREIGN KEY(raw_asset_id) REFERENCES chroma_raw_assets(id)
);

CREATE INDEX IF NOT EXISTS idx_chroma_edit_recipes_raw_created
  ON chroma_edit_recipes(raw_asset_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chroma_edit_recipes_sha
  ON chroma_edit_recipes(recipe_sha256);

CREATE TABLE IF NOT EXISTS chroma_renders (
  id TEXT PRIMARY KEY,                 -- rd_<uuid>
  org_id TEXT NOT NULL,
  raw_asset_id TEXT NOT NULL,
  edit_recipe_id TEXT NOT NULL,
  render_kind TEXT NOT NULL CHECK (render_kind IN ('preview', 'proof', 'master_tiff')),
  render_status TEXT NOT NULL CHECK (render_status IN ('queued', 'running', 'succeeded', 'failed')),
  output_format TEXT NOT NULL CHECK (output_format IN ('jpeg', 'tiff')),
  byte_length INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  recipe_sha256 TEXT NOT NULL,
  raw_sha256 TEXT NOT NULL,
  pipeline_version TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(raw_asset_id) REFERENCES chroma_raw_assets(id),
  FOREIGN KEY(edit_recipe_id) REFERENCES chroma_edit_recipes(id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_render_idem
  ON chroma_renders(edit_recipe_id, render_kind, sha256);

CREATE INDEX IF NOT EXISTS idx_chroma_renders_recipe_created
  ON chroma_renders(edit_recipe_id, created_at DESC);

