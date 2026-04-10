-- db/migrations/454_cma_palette_groups.sql
CREATE TABLE IF NOT EXISTS cma_palette_groups (
  group_id        TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  owner_person_id TEXT NOT NULL,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_palette_groups_owner
  ON cma_palette_groups (owner_person_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS cma_palette_swatches (
  swatch_id   TEXT PRIMARY KEY,
  group_id    TEXT NOT NULL REFERENCES cma_palette_groups(group_id) ON DELETE CASCADE,
  hex         TEXT NOT NULL,
  name        TEXT DEFAULT NULL,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_palette_swatches_group
  ON cma_palette_swatches (group_id, sort_order ASC);
