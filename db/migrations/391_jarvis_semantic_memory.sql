-- 391_cortex_semantic_memory.sql
-- Vector store for semantic memory search.
-- Stores text embeddings alongside Cortex long-term memory records
-- for similarity-based recall.

CREATE TABLE IF NOT EXISTS cortex_memory_vectors (
  vector_id     TEXT PRIMARY KEY,
  memory_id     TEXT NOT NULL,
  source_text   TEXT NOT NULL,
  embedding_model TEXT NOT NULL DEFAULT 'text-embedding-3-small',
  embedding_dim INTEGER NOT NULL,
  embedding_vector BLOB NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_jmv_memory_id ON cortex_memory_vectors(memory_id);
CREATE INDEX IF NOT EXISTS idx_jmv_model ON cortex_memory_vectors(embedding_model);
