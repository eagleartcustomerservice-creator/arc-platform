-- 220_chroma_raw_metadata.sql
-- Capture-truth metadata for RAW assets (immutable once set).

ALTER TABLE chroma_raw_assets
  ADD COLUMN metadata_json TEXT DEFAULT NULL;
