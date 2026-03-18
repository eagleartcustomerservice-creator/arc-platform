-- ─────────────────────────────────────────────────────────────────────────────
-- 200  Screening Params v1 — structured per-mode parameters
--
--      The original efos_transform_specs table (migration 198) stores only
--      dither_mode TEXT and dither_seed INTEGER.  This migration adds a
--      screening_params_json column to hold the full, validated, mode-specific
--      parameter block (Ordered / ErrorDiffusion / Stochastic).
--
--      Combined with the existing dither_seed, this makes every RIP screening
--      pass deterministic and forensically reproducible.
-- ─────────────────────────────────────────────────────────────────────────────

-- Structured screening parameters (canonical JSON validated by Ajv at ingestion)
ALTER TABLE efos_transform_specs ADD COLUMN screening_params_json TEXT;

-- Index for looking up specs by dither mode (useful for analytics / audits)
CREATE INDEX IF NOT EXISTS idx_efos_ts_dither_mode
  ON efos_transform_specs(dither_mode)
  WHERE dither_mode != 'none';
