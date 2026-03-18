-- Migration 121: EFOS Print Manifest v1 — Header + Final Commitment
--
-- Stores the manifest header for each print job, including geometry,
-- hash algorithm metadata, progressive hashes (merkle root, pdf, transport),
-- and the final serialized manifest_json document.

CREATE TABLE IF NOT EXISTS efos_print_manifests (
  manifest_id           TEXT PRIMARY KEY,
  job_id                TEXT NOT NULL,
  manifest_version      TEXT NOT NULL DEFAULT 'efos.print_manifest.v1'
    CHECK(manifest_version = 'efos.print_manifest.v1'),

  -- Snapshot linkage
  render_snapshot_hash  TEXT NOT NULL,
  input_sha256          TEXT NOT NULL,

  -- Geometry / tiling
  raster_width_px       INTEGER NOT NULL CHECK(raster_width_px > 0),
  raster_height_px      INTEGER NOT NULL CHECK(raster_height_px > 0),
  tile_w                INTEGER NOT NULL CHECK(tile_w > 0),
  tile_h                INTEGER NOT NULL CHECK(tile_h > 0),
  tiles_x               INTEGER NOT NULL CHECK(tiles_x > 0),
  tiles_y               INTEGER NOT NULL CHECK(tiles_y > 0),
  tile_order            TEXT NOT NULL DEFAULT 'row_major_ty_tx'
    CHECK(tile_order = 'row_major_ty_tx'),

  -- Hashing / commitments (progressive — set during lifecycle)
  leaf_hash_alg         TEXT NOT NULL DEFAULT 'sha256'
    CHECK(leaf_hash_alg = 'sha256'),
  merkle_hash_alg       TEXT NOT NULL DEFAULT 'sha256'
    CHECK(merkle_hash_alg = 'sha256'),
  merkle_root_sha256    TEXT,
  tile_count            INTEGER NOT NULL CHECK(tile_count > 0),
  pdf_sha256            TEXT,
  transport_options_hash TEXT,

  -- Transport metadata
  transport_profile_id  TEXT,
  cups_queue            TEXT,
  cups_job_id           TEXT,

  -- Serialized documents
  transport_plan_json   TEXT,
  render_snapshot_json  TEXT,
  manifest_json         TEXT,

  -- Timestamps
  created_at            TEXT NOT NULL,
  finalized_at          TEXT,
  updated_at            TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_epm_job_id
  ON efos_print_manifests(job_id);

CREATE INDEX IF NOT EXISTS idx_epm_render_hash
  ON efos_print_manifests(render_snapshot_hash);

CREATE INDEX IF NOT EXISTS idx_epm_finalized
  ON efos_print_manifests(finalized_at);
