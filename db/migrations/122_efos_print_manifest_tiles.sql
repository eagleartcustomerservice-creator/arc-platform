-- Migration 122: EFOS Print Manifest Tiles — Per-tile leaf records
--
-- Each row stores the SHA-256 hash of the canonical raster bytes
-- for one tile (post-color, post-dither, pre-PDF-encoding).
-- These are the Merkle leaf set.

CREATE TABLE IF NOT EXISTS efos_print_manifest_tiles (
  manifest_id     TEXT NOT NULL,
  tile_index      INTEGER NOT NULL,
  ty              INTEGER NOT NULL,
  tx              INTEGER NOT NULL,
  tile_w          INTEGER NOT NULL CHECK(tile_w > 0),
  tile_h          INTEGER NOT NULL CHECK(tile_h > 0),
  raster_byte_len INTEGER NOT NULL CHECK(raster_byte_len > 0),
  tile_sha256     TEXT NOT NULL,
  created_at      TEXT NOT NULL,

  PRIMARY KEY (manifest_id, tile_index),
  FOREIGN KEY (manifest_id) REFERENCES efos_print_manifests(manifest_id)
);

CREATE INDEX IF NOT EXISTS idx_epmt_manifest
  ON efos_print_manifest_tiles(manifest_id);

CREATE INDEX IF NOT EXISTS idx_epmt_tile_sha
  ON efos_print_manifest_tiles(tile_sha256);
