-- db/migrations/448_cma_texture_assets.sql
-- Asset registry for both texture layers (paper/canvas/fabric/aged/stone)
-- and brush grain textures (grain category). Shared table, separate categories.

CREATE TABLE IF NOT EXISTS cma_texture_assets (
  asset_id   TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  category   TEXT NOT NULL CHECK(category IN ('paper','canvas','fabric','aged','stone','grain')),
  file_path  TEXT NOT NULL,
  is_builtin INTEGER NOT NULL DEFAULT 1,
  owner_person_id TEXT DEFAULT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_texture_assets_category
  ON cma_texture_assets (category);
