-- Migration: Duplicate Match Tracking for Fraud Detection
-- Purpose: Records pairwise perceptual hash near-matches between master assets,
--          providing the data store for fraudDetectionStats.ts /duplicates endpoint.
-- Dependencies: master_assets (001_init.sql), fraud_detection_scans (079_fraud_detection_system.sql)

CREATE TABLE IF NOT EXISTS duplicate_matches (
  match_id         TEXT PRIMARY KEY,
  master_id_1      TEXT NOT NULL,
  master_id_2      TEXT NOT NULL,
  hash_type        TEXT NOT NULL CHECK(hash_type IN ('phash','dhash','ahash','whash','colorhash')),
  hamming_distance INTEGER NOT NULL,
  similarity_pct   REAL NOT NULL CHECK(similarity_pct >= 0 AND similarity_pct <= 100),
  status           TEXT NOT NULL DEFAULT 'pending'
                   CHECK(status IN ('pending','confirmed_duplicate','false_positive','under_review')),
  detected_at      TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (master_id_1) REFERENCES master_assets(master_id),
  FOREIGN KEY (master_id_2) REFERENCES master_assets(master_id),
  CHECK (master_id_1 < master_id_2)
);

-- Partial index for fast similarity lookups on near-matches only
CREATE INDEX IF NOT EXISTS idx_dup_matches_sim
  ON duplicate_matches(similarity_pct DESC, detected_at DESC)
  WHERE hamming_distance < 10;

-- Index for per-asset lookup
CREATE INDEX IF NOT EXISTS idx_dup_matches_master1
  ON duplicate_matches(master_id_1);

CREATE INDEX IF NOT EXISTS idx_dup_matches_master2
  ON duplicate_matches(master_id_2);
