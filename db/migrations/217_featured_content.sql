-- Migration 217: Featured Content
-- Replaces mock featured-content logic in adminApi with a proper table.

CREATE TABLE IF NOT EXISTS featured_content (
  featured_id   TEXT PRIMARY KEY,
  content_type  TEXT NOT NULL CHECK(content_type IN ('token','master_asset','collection','artist')),
  content_id    TEXT NOT NULL,          -- FK to the relevant table (tokens, master_assets, etc.)
  title         TEXT NOT NULL,
  description   TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('draft','active','expired','removed')),
  display_order INTEGER NOT NULL DEFAULT 0,
  start_date    TEXT,                   -- ISO timestamp; NULL = immediately visible
  end_date      TEXT,                   -- ISO timestamp; NULL = no expiry
  created_by    TEXT,                   -- person_id of curator who featured this
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_featured_status ON featured_content(status);
CREATE INDEX IF NOT EXISTS idx_featured_order  ON featured_content(display_order);
CREATE INDEX IF NOT EXISTS idx_featured_type   ON featured_content(content_type);
