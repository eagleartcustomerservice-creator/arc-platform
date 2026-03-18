-- ─────────────────────────────────────────────────────────────────────────────
-- 201  Strip Events — Determinism + Provenance Columns
--
--      Extends the existing efos_strip_events table (migration 120) with
--      structured columns for forensic-grade screening provenance:
--
--        • Per-strip geometry (index, y, h, w)
--        • Pipeline stage + status (decoded, color, dither, etc.)
--        • TransformSpec hash + screening params hash (audit primitives)
--        • Seed derivation fields (base, salt, strip_seed)
--        • Per-stage timing breakdowns (decode, color, dither)
--        • Throughput rates (mpix/s, mb/s)
--        • Cache instrumentation (hit/miss/write/bypass)
--        • Error details
--
--      Combined with ScreeningRuntimeV1, these fields make every strip
--      deterministically reproducible and forensically provable.
-- ─────────────────────────────────────────────────────────────────────────────

-- Attempt number (for retry tracking)
ALTER TABLE efos_strip_events ADD COLUMN attempt INTEGER NOT NULL DEFAULT 1;

-- Strip geometry
ALTER TABLE efos_strip_events ADD COLUMN strip_index INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN strip_y_px  INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN strip_h_px  INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN strip_w_px  INTEGER;

-- Pipeline stage + status
ALTER TABLE efos_strip_events ADD COLUMN stage  TEXT;
ALTER TABLE efos_strip_events ADD COLUMN status TEXT;

-- Determinism + provenance
ALTER TABLE efos_strip_events ADD COLUMN transform_spec_sha256     TEXT;
ALTER TABLE efos_strip_events ADD COLUMN screening_mode            TEXT;
ALTER TABLE efos_strip_events ADD COLUMN screening_params_sha256   TEXT;
ALTER TABLE efos_strip_events ADD COLUMN screening_seed_base       INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN screening_seed_salt       TEXT;
ALTER TABLE efos_strip_events ADD COLUMN screening_strip_seed      INTEGER;

-- Per-stage timings (milliseconds)
ALTER TABLE efos_strip_events ADD COLUMN t_decode_ms INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN t_color_ms  INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN t_dither_ms INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN t_total_ms  INTEGER;

-- Pixel + byte counts
ALTER TABLE efos_strip_events ADD COLUMN pixels    INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN bytes_in  INTEGER;
ALTER TABLE efos_strip_events ADD COLUMN bytes_out INTEGER;

-- Throughput rates (computed at write time)
ALTER TABLE efos_strip_events ADD COLUMN mpix_per_s REAL;
ALTER TABLE efos_strip_events ADD COLUMN mb_per_s   REAL;

-- Cache instrumentation
ALTER TABLE efos_strip_events ADD COLUMN cache_status TEXT;
ALTER TABLE efos_strip_events ADD COLUMN cache_key    TEXT;

-- Error details
ALTER TABLE efos_strip_events ADD COLUMN error_code    TEXT;
ALTER TABLE efos_strip_events ADD COLUMN error_message TEXT;

-- ── Indexes ──────────────────────────────────────────────────────────────────

-- Job + attempt + strip_index for ordered strip replay
CREATE INDEX IF NOT EXISTS idx_strip_events_job_attempt_strip
  ON efos_strip_events(job_id, attempt, strip_index);

-- Stage + time for pipeline analytics
CREATE INDEX IF NOT EXISTS idx_strip_events_stage_at
  ON efos_strip_events(stage, at DESC)
  WHERE stage IS NOT NULL;

-- Screening params hash for forensic comparison across jobs
CREATE INDEX IF NOT EXISTS idx_strip_events_params_sha
  ON efos_strip_events(screening_params_sha256)
  WHERE screening_params_sha256 IS NOT NULL;
