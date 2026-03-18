-- Migration 091: Asset Fingerprints
-- Sprint 2 — per-asset perceptual fingerprints for the public fingerprint-match endpoint.
-- Separate from perceptual_hashes (fraud detection, migration 079).
-- Linked to passports for verification context.

-- ── Asset Fingerprints ────────────────────────────────────────────────────
-- Stores phash + optional keypoint signature for each master asset.
-- phash: 64-bit perceptual hash (16 hex chars) for fast Hamming distance match.
CREATE TABLE IF NOT EXISTS asset_fingerprints (
  fingerprint_id         TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_asset_id        TEXT NOT NULL REFERENCES master_assets(master_id),
  phash                  TEXT NOT NULL,        -- hex-encoded perceptual hash (64-bit = 16 chars, or 256-bit = 64 chars)
  phash_bits             INTEGER NOT NULL DEFAULT 64,
  dhash                  TEXT,                 -- difference hash (optional)
  keypoint_sig           TEXT,                 -- JSON: SIFT/ORB keypoint descriptor blob
  embed_model            TEXT,                 -- e.g. 'clip-v1', 'arc-embed-v1'
  embed_vector_id        TEXT REFERENCES embed_vectors(vector_id),
  created_at             TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(master_asset_id)                      -- one fingerprint record per asset
);
CREATE INDEX IF NOT EXISTS idx_afp_master ON asset_fingerprints(master_asset_id);
CREATE INDEX IF NOT EXISTS idx_afp_phash  ON asset_fingerprints(phash);

-- ── Embed Vectors ─────────────────────────────────────────────────────────
-- Stores dense float vectors for nearest-neighbour similarity (v1: DB-based).
CREATE TABLE IF NOT EXISTS embed_vectors (
  vector_id  TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  dim        INTEGER NOT NULL,
  vector     TEXT NOT NULL CHECK(json_valid(vector)),  -- JSON float array
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
