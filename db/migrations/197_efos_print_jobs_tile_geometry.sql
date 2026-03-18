-- ─────────────────────────────────────────────────────────────────
-- 197  Tile Geometry + Phase Timing — Persisted per-job dimensions
--      and two-phase (RIP + Transport) timestamps for ETA v2.
--
--      raster_width_px / raster_height_px — final output raster size
--      tile_w / tile_h — tile dimensions used for tiling
--      tiles_x / tiles_y — tile grid counts
--      rip_started_at / rip_finished_at — RIP phase timestamps
--      transport_started_at / transport_finished_at — Transport phase timestamps
-- ─────────────────────────────────────────────────────────────────

-- ── Geometry Columns ─────────────────────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN raster_width_px  INTEGER;
ALTER TABLE efos_print_jobs ADD COLUMN raster_height_px INTEGER;
ALTER TABLE efos_print_jobs ADD COLUMN tile_w           INTEGER;
ALTER TABLE efos_print_jobs ADD COLUMN tile_h           INTEGER;
ALTER TABLE efos_print_jobs ADD COLUMN tiles_x          INTEGER;
ALTER TABLE efos_print_jobs ADD COLUMN tiles_y          INTEGER;

-- ── Phase Timing Columns ─────────────────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN rip_started_at        TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN rip_finished_at       TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN transport_started_at  TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN transport_finished_at TEXT;

-- ── Indexes for ETA v2 Queries ──────────────────────────────────

-- Fast lookup of completed jobs with geometry for ETA estimation
CREATE INDEX IF NOT EXISTS idx_efos_pj_completed_geometry
  ON efos_print_jobs(status, rip_finished_at)
  WHERE status = 'completed' AND raster_width_px IS NOT NULL;

-- Phase duration queries (RIP phase)
CREATE INDEX IF NOT EXISTS idx_efos_pj_rip_phase
  ON efos_print_jobs(rip_started_at, rip_finished_at)
  WHERE rip_started_at IS NOT NULL AND rip_finished_at IS NOT NULL;

-- Phase duration queries (Transport phase)
CREATE INDEX IF NOT EXISTS idx_efos_pj_transport_phase
  ON efos_print_jobs(transport_started_at, transport_finished_at)
  WHERE transport_started_at IS NOT NULL AND transport_finished_at IS NOT NULL;
