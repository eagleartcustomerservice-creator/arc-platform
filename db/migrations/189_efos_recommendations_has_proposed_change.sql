-- 189_efos_recommendations_has_proposed_change.sql
--
-- Promotes has_proposed_change from a runtime-computed value (JSON parse on
-- every list fetch) to a persisted, indexed INTEGER column.
--
-- After this migration:
--   • All list queries SELECT the column directly — zero JSON parsing.
--   • actionable_only=true filtering and counts are O(1) index seeks.
--   • Future INSERTs/UPDATEs keep the column accurate at write time.

-- 1. Add column (NOT NULL DEFAULT 0 is safe; existing rows get 0 until backfill).
ALTER TABLE efos_recommendations
  ADD COLUMN has_proposed_change INTEGER NOT NULL DEFAULT 0;

-- 2. Backfill existing rows using SQLite JSON1 (json_extract available in 3.38+).
--    If JSON1 is not compiled, run scripts/backfill_has_proposed_change.ts instead.
UPDATE efos_recommendations
SET has_proposed_change =
  CASE
    WHEN json_extract(recommendation_json, '$.proposed_change') IS NOT NULL THEN 1
    ELSE 0
  END;

-- 3. Composite index covering the primary list + actionable_only filter paths.
--    Replaces the old idx_recs_status_created (status, created_at DESC).
CREATE INDEX IF NOT EXISTS idx_recs_status_actionable_created
  ON efos_recommendations (status, has_proposed_change, created_at DESC);
