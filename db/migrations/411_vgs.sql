-- Migration 411: ARC Visual Governance System (VGS)
-- Artist trust scoring and continuous rescan infrastructure.

CREATE TABLE IF NOT EXISTS vgs_artist_trust_scores (
  trust_id              TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  artist_id             TEXT NOT NULL,
  trust_score           REAL NOT NULL DEFAULT 100.0,
  nsfw_violations       INTEGER DEFAULT 0,
  ip_violations         INTEGER DEFAULT 0,
  total_violations      INTEGER DEFAULT 0,
  scan_aggressiveness   TEXT NOT NULL DEFAULT 'standard'
    CHECK(scan_aggressiveness IN ('standard','elevated','strict')),
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','suspended','banned')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_vgs_trust_artist ON vgs_artist_trust_scores(artist_id);
CREATE INDEX IF NOT EXISTS idx_vgs_trust_status ON vgs_artist_trust_scores(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vgs_trust_artist_active
  ON vgs_artist_trust_scores(artist_id) WHERE status != 'banned';

CREATE TABLE IF NOT EXISTS vgs_rescan_schedule (
  rescan_id             TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  scan_type             TEXT NOT NULL
    CHECK(scan_type IN ('nightly','weekly','monthly','model_update')),
  scope                 TEXT NOT NULL
    CHECK(scope IN ('recent_uploads','marketplace','full_archive')),
  last_run_at           TEXT,
  items_scanned         INTEGER DEFAULT 0,
  items_flagged         INTEGER DEFAULT 0,
  status                TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending','running','completed','failed')),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_vgs_rescan_type ON vgs_rescan_schedule(scan_type);
CREATE INDEX IF NOT EXISTS idx_vgs_rescan_status ON vgs_rescan_schedule(status);
