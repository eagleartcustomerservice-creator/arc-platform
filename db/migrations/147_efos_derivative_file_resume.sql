-- Migration 147: EFOS Derivative — File-Level Resume & Writer State
--
-- Makes the BigTIFF writer crash-safe and resumable by storing per-tile
-- file checkpoint state (offset, committed/reserved) in the database.
--
-- Process chain: reserve offset in DB → write bytes at offset → commit row.
-- Resume gate: file size must equal MAX(file_offset + byte_length) of committed rows.
--
-- Adds:
--   1. Per-tile file checkpoint columns on efos_derivative_resize_tiles
--   2. Writer cursor/state columns on efos_derivative_jobs
--   3. Manifest path column on efos_derivative_jobs
--   4. Unique index on (job_id, tx, ty) to prevent duplicate coordinates
--   5. Index on file_state for fast resume queries

-- ── Per-tile file checkpoint columns ───────────────────────────────────────

ALTER TABLE efos_derivative_resize_tiles ADD COLUMN file_offset      INTEGER DEFAULT NULL;
ALTER TABLE efos_derivative_resize_tiles ADD COLUMN file_state       TEXT DEFAULT NULL
  CHECK(file_state IS NULL OR file_state IN ('reserved', 'committed'));
ALTER TABLE efos_derivative_resize_tiles ADD COLUMN reserved_at      TEXT DEFAULT NULL;
ALTER TABLE efos_derivative_resize_tiles ADD COLUMN file_written_at  TEXT DEFAULT NULL;

-- Prevent writing the same tile coordinate twice for a job:
CREATE UNIQUE INDEX IF NOT EXISTS uq_deriv_tile_coord
  ON efos_derivative_resize_tiles(job_id, tx, ty);

-- Fast resume queries (find all committed / all reserved):
CREATE INDEX IF NOT EXISTS idx_deriv_tiles_file_state
  ON efos_derivative_resize_tiles(job_id, file_state);

-- ── Writer state columns on efos_derivative_jobs ──────────────────────────

ALTER TABLE efos_derivative_jobs ADD COLUMN writer_cursor_offset    INTEGER DEFAULT NULL;
ALTER TABLE efos_derivative_jobs ADD COLUMN writer_header_written_at TEXT DEFAULT NULL;
ALTER TABLE efos_derivative_jobs ADD COLUMN writer_ifd_offset       INTEGER DEFAULT NULL;

-- ── Manifest path (auditable — don't guess filenames) ─────────────────────

ALTER TABLE efos_derivative_jobs ADD COLUMN manifest_path TEXT DEFAULT NULL;
