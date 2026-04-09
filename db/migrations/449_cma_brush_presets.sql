-- db/migrations/449_cma_brush_presets.sql
-- Scaffold for Phase 2 brush preset system. Created in Phase 1 so the
-- grain_asset_id FK can reference cma_texture_assets immediately.

CREATE TABLE IF NOT EXISTS cma_brush_presets (
  preset_id       TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  category        TEXT NOT NULL CHECK(category IN ('pencils','inking','painting','airbrushing','textures')),
  tip_shape       TEXT NOT NULL,
  grain_asset_id  TEXT DEFAULT NULL REFERENCES cma_texture_assets(asset_id),
  params          JSON NOT NULL DEFAULT '{}',
  is_builtin      INTEGER NOT NULL DEFAULT 1,
  owner_person_id TEXT DEFAULT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_brush_presets_category
  ON cma_brush_presets (category);
