-- Migration 418: Creator Analytics — snapshots + view tracking

CREATE TABLE IF NOT EXISTS creator_analytics_snapshots (
  snapshot_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id         TEXT NOT NULL,
  total_works       INTEGER DEFAULT 0,
  public_works      INTEGER DEFAULT 0,
  total_sales       INTEGER DEFAULT 0,
  total_revenue_cents INTEGER DEFAULT 0,
  follower_count    INTEGER DEFAULT 0,
  following_count   INTEGER DEFAULT 0,
  badge_count       INTEGER DEFAULT 0,
  reputation_score  REAL,
  trust_score       REAL,
  avg_delta_e       REAL,
  snapshot_date     TEXT NOT NULL,
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_creator_snap_person ON creator_analytics_snapshots(person_id);
CREATE INDEX IF NOT EXISTS idx_creator_snap_date ON creator_analytics_snapshots(snapshot_date);

CREATE TABLE IF NOT EXISTS creator_work_views (
  view_id           TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_asset_id   TEXT NOT NULL,
  viewer_id         TEXT,
  source            TEXT DEFAULT 'direct'
    CHECK(source IN ('profile','marketplace','search','direct','community')),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_creator_views_asset ON creator_work_views(master_asset_id);
CREATE INDEX IF NOT EXISTS idx_creator_views_created ON creator_work_views(created_at);
