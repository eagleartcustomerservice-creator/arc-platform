-- ─────────────────────────────────────────────────────────────────────────────
-- 373  Recipe Commit Versioning
--
-- Purpose:
--   Move the adjustment LUT registry from session-level to recipe-level.
--   Each committed recipe is an immutable version with its own pinned registry.
--   Session points to the active committed recipe.
--
-- Model:
--   commit recipe → lock registry on recipe row → set session.active_recipe_id
--   proof render → load registry from recipe (authoritative)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Recipe-level registry + commit metadata
ALTER TABLE cms_edit_recipes ADD COLUMN commit_message TEXT;
ALTER TABLE cms_edit_recipes ADD COLUMN pipeline_version TEXT;
ALTER TABLE cms_edit_recipes ADD COLUMN adjust_lut_registry_json TEXT;
ALTER TABLE cms_edit_recipes ADD COLUMN adjust_lut_registry_sha256 TEXT;

CREATE INDEX IF NOT EXISTS idx_edit_recipes_registry_sha
  ON cms_edit_recipes(adjust_lut_registry_sha256);

-- 2. Session active recipe pointer
ALTER TABLE cms_sessions ADD COLUMN active_recipe_id TEXT
  REFERENCES cms_edit_recipes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sessions_active_recipe
  ON cms_sessions(active_recipe_id);
