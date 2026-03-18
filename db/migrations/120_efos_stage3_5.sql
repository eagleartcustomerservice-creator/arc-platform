-- =============================================================================
-- Migration 120: EFOS Stage 3.5 — Strip Event Instrumentation + Render Snapshot v2
-- =============================================================================
-- Adds:
--   1. efos_strip_events table for per-strip pipeline instrumentation (separate
--      from efos_print_job_events which has CHECK constraints on stage enum)
--   2. Render Snapshot v2 columns on efos_print_jobs for sealed immutability
--      contract preventing geometry/config drift between retries
-- =============================================================================

PRAGMA foreign_keys = ON;

-- ── Strip events table ───────────────────────────────────────────────────────
-- Stores fine-grained strip-level events emitted by the tile source pipeline.
-- Separate from efos_print_job_events (which tracks coarse pipeline stages).
-- Event types: strip_decoded, strip_color_done, strip_dither_done,
--              strip_tiles_cached, strip_cache_status, strip_done, tile_sample
CREATE TABLE IF NOT EXISTS efos_strip_events (
  event_id      TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  job_id        TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  by            TEXT,
  details_json  TEXT
);

-- Composite index for dashboard queries: filter by job + event_type, order by time
CREATE INDEX IF NOT EXISTS idx_strip_events_job_type_at
  ON efos_strip_events(job_id, event_type, at);

-- ── Render Snapshot v2 columns on efos_print_jobs ────────────────────────────
-- Sealed on first successful decode; verified on retry. Hash mismatch = hard fail.
-- render_snapshot_json: canonical JSON of RenderSnapshotV2
-- render_snapshot_hash: SHA-256 of render_snapshot_json
-- render_sealed_at:     ISO timestamp when snapshot was first sealed
ALTER TABLE efos_print_jobs ADD COLUMN render_snapshot_json TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN render_snapshot_hash TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN render_sealed_at TEXT;

-- Fast lookup by render snapshot hash (determinism verification)
CREATE INDEX IF NOT EXISTS idx_jobs_render_snapshot_hash
  ON efos_print_jobs(render_snapshot_hash);
