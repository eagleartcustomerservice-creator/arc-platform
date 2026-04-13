-- 442 CMA Layer Persistence
-- Adds per-layer metadata and pixel blob storage for the Chroma Master Artist editor.

CREATE TABLE IF NOT EXISTS cma_layers (
  layer_id     TEXT    PRIMARY KEY,
  doc_id       TEXT    NOT NULL REFERENCES cma_documents(doc_id) ON DELETE CASCADE,
  name         TEXT    NOT NULL DEFAULT 'Layer',
  opacity      INTEGER NOT NULL DEFAULT 100,
  blend_mode   TEXT    NOT NULL DEFAULT 'normal',
  visible      INTEGER NOT NULL DEFAULT 1,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_cma_layers_doc_order
  ON cma_layers (doc_id, sort_order ASC);

CREATE TABLE IF NOT EXISTS cma_layer_pixels (
  layer_id    TEXT    PRIMARY KEY REFERENCES cma_layers(layer_id) ON DELETE CASCADE,
  pixels      BLOB    NOT NULL,
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
