-- Migration 142: EFOS Derivative Resize — Tile Hash Persistence & Job Snapshots
--
-- Adds:
--   1. efos_derivative_resize_tiles — per-tile SHA-256 + idempotency key
--   2. Snapshot columns on efos_derivative_jobs — lock geometry/kernel immutability
--
-- Resume contract: on retry, skip tiles that already have a row in this table.
-- Merkle root: finalized from ordered leaf_hash values in this table.

-- ── Per-tile results table ──────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS efos_derivative_resize_tiles (
  tile_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  job_id        TEXT NOT NULL REFERENCES efos_derivative_jobs(job_id),

  -- Idempotency: sha256(plan_hash:kernel:pixel_type:tx:ty)
  idem_key      TEXT NOT NULL,

  -- Canonical tile position
  tile_index    INTEGER NOT NULL,           -- 0-based, row-major (ty ASC, tx ASC)
  tx            INTEGER NOT NULL,
  ty            INTEGER NOT NULL,

  -- Tile dimensions (edge tiles may be smaller than plan.tile_size)
  tile_w        INTEGER NOT NULL,
  tile_h        INTEGER NOT NULL,

  -- Hashes
  tile_sha256   TEXT NOT NULL CHECK(length(tile_sha256) = 64),  -- raw tile bytes hash
  leaf_hash     TEXT NOT NULL CHECK(length(leaf_hash) = 64),    -- versioned Merkle leaf

  -- Size
  size_bytes    INTEGER NOT NULL CHECK(size_bytes >= 0),

  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Prevent duplicate work on retries:
CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_resize_tiles_idem
  ON efos_derivative_resize_tiles(idem_key);

-- Fast tile list by job:
CREATE INDEX IF NOT EXISTS idx_efos_resize_tiles_job
  ON efos_derivative_resize_tiles(job_id);

-- Fast ordered retrieval for Merkle root computation:
CREATE INDEX IF NOT EXISTS idx_efos_resize_tiles_job_index
  ON efos_derivative_resize_tiles(job_id, tile_index);


-- ── Snapshot columns on efos_derivative_jobs ────────────────────────────────
-- Frozen when job transitions from 'queued' to 'running'.
-- Retries compare plan against snapshot; reject if different.

ALTER TABLE efos_derivative_jobs ADD COLUMN snap_kernel TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN snap_pixel_type TEXT;
ALTER TABLE efos_derivative_jobs ADD COLUMN snap_tile_size INTEGER;
ALTER TABLE efos_derivative_jobs ADD COLUMN snap_target_width_px INTEGER;
ALTER TABLE efos_derivative_jobs ADD COLUMN snap_target_height_px INTEGER;
ALTER TABLE efos_derivative_jobs ADD COLUMN snap_scale_x REAL;
ALTER TABLE efos_derivative_jobs ADD COLUMN snap_scale_y REAL;
ALTER TABLE efos_derivative_jobs ADD COLUMN merkle_version TEXT DEFAULT 'resize-merkle.v1';
