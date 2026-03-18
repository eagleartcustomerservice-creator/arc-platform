-- Migration 417: Creator Profiles + Portfolio Visibility

CREATE TABLE IF NOT EXISTS artist_profiles (
  profile_id          TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  person_id           TEXT NOT NULL UNIQUE,
  display_name        TEXT,
  bio                 TEXT,
  avatar_url          TEXT,
  cover_image_url     TEXT,
  website_url         TEXT,
  instagram_handle    TEXT,
  twitter_handle      TEXT,
  location            TEXT,
  medium_tags         TEXT,
  featured_work_ids   TEXT,
  portfolio_visibility TEXT NOT NULL DEFAULT 'public'
    CHECK(portfolio_visibility IN ('public','private','unlisted')),
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK(status IN ('active','suspended','deactivated')),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_artist_profiles_person ON artist_profiles(person_id);
CREATE INDEX IF NOT EXISTS idx_artist_profiles_status ON artist_profiles(status);
CREATE INDEX IF NOT EXISTS idx_artist_profiles_visibility ON artist_profiles(portfolio_visibility);

CREATE TABLE IF NOT EXISTS artist_work_visibility (
  visibility_id       TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_asset_id     TEXT NOT NULL UNIQUE,
  person_id           TEXT NOT NULL,
  visibility          TEXT NOT NULL DEFAULT 'public'
    CHECK(visibility IN ('draft','public','featured','archived')),
  featured_position   INTEGER,
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_artist_work_vis_person ON artist_work_visibility(person_id);
CREATE INDEX IF NOT EXISTS idx_artist_work_vis_visibility ON artist_work_visibility(visibility);
