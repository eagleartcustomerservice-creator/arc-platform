-- ─────────────────────────────────────────────────────────────────
-- 173  Transport Profile → Media ICC Profile Link
--
-- Adds media_icc_profile_id to efos_transport_profiles so each
-- printer+substrate combination can reference the correct output
-- device ICC profile (e.g. FOGRA39 for coated paper on Epson).
--
-- This is Layer 3 of the EFOS three-layer color architecture:
--   Layer 1: Working space (AdobeRGB) — fixed
--   Layer 2: Input normalization (source ICC → AdobeRGB)
--   Layer 3: Output/media (AdobeRGB → device ICC per printer+substrate)
--
-- Also adds color tracking columns to efos_rip_jobs for audit trail:
--   - working_space_profile_id: the active working space (should always be AdobeRGB)
--   - media_icc_profile_id: the device ICC used for output transform
--   - input_profile_mismatch: whether source ICC ≠ working space
-- ─────────────────────────────────────────────────────────────────

-- ── Transport profile: link to media ICC ──────────────────────────

ALTER TABLE efos_transport_profiles
  ADD COLUMN media_icc_profile_id TEXT
  REFERENCES efos_icc_profiles(profile_id);

-- ── Job-level color audit trail ──────────────────────────────────

ALTER TABLE efos_print_jobs
  ADD COLUMN working_space_profile_id TEXT
  REFERENCES efos_icc_profiles(profile_id);

ALTER TABLE efos_print_jobs
  ADD COLUMN media_icc_profile_id TEXT
  REFERENCES efos_icc_profiles(profile_id);

ALTER TABLE efos_print_jobs
  ADD COLUMN input_profile_mismatch INTEGER DEFAULT 0;

-- ── Pipeline config: add working space profile reference ─────────

ALTER TABLE efos_color_pipeline_config
  ADD COLUMN working_space_profile_id TEXT
  REFERENCES efos_icc_profiles(profile_id);
