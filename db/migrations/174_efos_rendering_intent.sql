-- -----------------------------------------------------------------
-- 174  Rendering Intent — Per-Layer Intent Selection
--
-- Extends the color pipeline to support three rendering intents:
--   - perceptual
--   - relative_colorimetric (default)
--   - absolute_colorimetric
--
-- The existing `rendering_intent` column on efos_color_pipeline_config
-- is the single global default. This migration adds separate columns for
-- Layer 2 (normalization: source → working space) and Layer 3 (output:
-- working space → device ICC) so each layer can use a different intent.
--
-- Also adds rendering intent tracking to efos_rip_jobs for audit trail.
-- -----------------------------------------------------------------

-- ── Pipeline config: per-layer rendering intents ────────────────

ALTER TABLE efos_color_pipeline_config
  ADD COLUMN normalization_intent TEXT NOT NULL DEFAULT 'relative_colorimetric';
  -- Layer 2: source ICC → working space
  -- "perceptual" | "relative_colorimetric" | "absolute_colorimetric"

ALTER TABLE efos_color_pipeline_config
  ADD COLUMN output_intent TEXT NOT NULL DEFAULT 'relative_colorimetric';
  -- Layer 3: working space → device ICC
  -- "perceptual" | "relative_colorimetric" | "absolute_colorimetric"

-- ── Job-level rendering intent audit trail ──────────────────────

ALTER TABLE efos_print_jobs
  ADD COLUMN normalization_intent TEXT DEFAULT 'relative_colorimetric';

ALTER TABLE efos_print_jobs
  ADD COLUMN output_intent TEXT DEFAULT 'relative_colorimetric';
