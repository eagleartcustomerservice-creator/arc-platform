-- db/migrations/446_cma_layers_type.sql
-- Adds layer_type system and all type-specific columns to cma_layers.
-- All new columns default to backward-compatible values so existing raster rows are unaffected.

ALTER TABLE cma_layers ADD COLUMN layer_type TEXT NOT NULL DEFAULT 'raster' CHECK(layer_type IN ('raster','vector','texture','adjustment'));
ALTER TABLE cma_layers ADD COLUMN vector_objects JSON DEFAULT NULL;
ALTER TABLE cma_layers ADD COLUMN texture_asset_id TEXT DEFAULT NULL;
ALTER TABLE cma_layers ADD COLUMN texture_scale REAL NOT NULL DEFAULT 1.0;
ALTER TABLE cma_layers ADD COLUMN texture_offset_x REAL NOT NULL DEFAULT 0;
ALTER TABLE cma_layers ADD COLUMN texture_offset_y REAL NOT NULL DEFAULT 0;
ALTER TABLE cma_layers ADD COLUMN adjustment_type TEXT DEFAULT NULL;
ALTER TABLE cma_layers ADD COLUMN adjustment_params JSON DEFAULT NULL;
ALTER TABLE cma_layers ADD COLUMN animation_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cma_layers ADD COLUMN animation_timeline JSON DEFAULT NULL;
