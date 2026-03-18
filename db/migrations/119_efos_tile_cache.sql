-- =============================================================================
-- Migration 119: EFOS RIP Stage 3 — Tile Cache + Resume Pipeline
-- =============================================================================
-- Adds per-tile disk cache records, resume checkpoints, and retry tracking
-- to support crash-resilient tile generation for multi-GB raster files.
--
-- Resume strategy:
--   1. Persist tiles (RGB8) + hashes to disk as they are produced
--   2. If PDF generation crashes: delete partial PDF, keep tile cache
--   3. Retry: rebuild PDF from scratch by replaying cached tiles (fast, IO-bound)
-- =============================================================================

PRAGMA foreign_keys = ON;

-- ── Per-tile cache records ──────────────────────────────────────────────────
-- Each tile is cached on disk and recorded here with its idempotency key
-- (deterministic from job inputs + tile index) and SHA-256 hash.
-- The `uri` field points to the file on disk (file:// path).
CREATE TABLE IF NOT EXISTS efos_job_tiles (
  tile_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  job_id        TEXT NOT NULL,
  idem_key      TEXT NOT NULL,
  tile_index    INTEGER NOT NULL,
  tx            INTEGER NOT NULL,
  ty            INTEGER NOT NULL,
  tile_w        INTEGER NOT NULL,
  tile_h        INTEGER NOT NULL,
  tile_sha256   TEXT NOT NULL,
  uri           TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Unique on idem_key: deterministic key = sha256(input_sha256:job_spec_hash:engine_build_id:screening_version:tile_index)
-- Same job inputs + same tile index → same idem_key → INSERT OR IGNORE is idempotent
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_job_tiles_idem
  ON efos_job_tiles(idem_key);

-- Fast lookup by job_id (for listing all tiles of a job)
CREATE INDEX IF NOT EXISTS idx_efos_job_tiles_job
  ON efos_job_tiles(job_id);

-- Fast lookup by job_id + tile_index (for ordered retrieval)
CREATE INDEX IF NOT EXISTS idx_efos_job_tiles_job_index
  ON efos_job_tiles(job_id, tile_index);

-- ── Resume checkpoint ───────────────────────────────────────────────────────
-- Tracks how far tile generation progressed for a job.
-- On restart, the tile source can skip to the first un-cached tile.
CREATE TABLE IF NOT EXISTS efos_job_tile_checkpoint (
  job_id          TEXT PRIMARY KEY,
  next_tile_index INTEGER NOT NULL DEFAULT 0,
  total_tiles     INTEGER NOT NULL,
  cache_dir       TEXT NOT NULL,
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ── Retry tracking columns on efos_print_jobs ───────────────────────────────
-- retry_count: how many times this job has been re-queued after failure
-- cache_dir: directory where tile cache files live for this job
ALTER TABLE efos_print_jobs ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE efos_print_jobs ADD COLUMN cache_dir TEXT;
