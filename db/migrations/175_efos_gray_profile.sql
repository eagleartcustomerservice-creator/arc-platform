-- ─────────────────────────────────────────────────────────────────
-- 175  Gray Profile Support — Default Gray Gamma 2.2 for Grayscale Sources
--
-- Extends the three-layer color architecture with proper grayscale
-- handling. When a source image is grayscale (1-channel), the RIP
-- engine now uses a dedicated Gray ICC profile to correctly linearize
-- gray values before normalizing into the AdobeRGB working space.
--
-- Without a proper gray profile, grayscale TIFFs expanded to RGB by
-- the decoder have gamma 2.2 baked in without the pipeline knowing.
-- The Generic Gray Gamma 2.2 ICC profile defines the correct tone
-- reproduction curve for these images.
--
-- This migration:
--   1. Adds gray_profile_id to efos_color_pipeline_config
--      → the system default gray profile for images without embedded ICC
--   2. Adds gray_profile_id to efos_print_jobs
--      → audit trail: which gray profile was used per job
--   3. Adds source_color_space to efos_print_jobs
--      → tracks whether the source was RGB or grayscale
-- ─────────────────────────────────────────────────────────────────

-- ── Pipeline config: default gray profile ────────────────────────

ALTER TABLE efos_color_pipeline_config
  ADD COLUMN gray_profile_id TEXT
  REFERENCES efos_icc_profiles(profile_id);

-- ── Job-level gray profile audit trail ───────────────────────────

ALTER TABLE efos_print_jobs
  ADD COLUMN gray_profile_id TEXT
  REFERENCES efos_icc_profiles(profile_id);

ALTER TABLE efos_print_jobs
  ADD COLUMN source_color_space TEXT DEFAULT 'rgb';
