-- db/migrations/450_cma_font_assets.sql
-- Scaffold for Phase 3 font system. google_fonts_id is populated when an
-- artist imports a font via the Google Fonts API key (set in Settings).

CREATE TABLE IF NOT EXISTS cma_font_assets (
  font_id         TEXT PRIMARY KEY,
  family          TEXT NOT NULL,
  style           TEXT NOT NULL,
  category        TEXT NOT NULL CHECK(category IN ('display','serif','sans','script','vintage','decorative','monospace')),
  file_path       TEXT NOT NULL,
  is_builtin      INTEGER NOT NULL DEFAULT 1,
  google_fonts_id TEXT DEFAULT NULL,
  owner_person_id TEXT DEFAULT NULL,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_font_assets_category
  ON cma_font_assets (category);
