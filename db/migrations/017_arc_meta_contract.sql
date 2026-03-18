-- Migration 014: ARC-META contract hardening (META-01)
-- Adds locked digest/signing fields required by docs/ARC-META.md

PRAGMA foreign_keys = ON;

-- These columns are required by the locked contract for new ARC-META documents.
-- Existing rows (if any) may have NULLs and should be regenerated.
ALTER TABLE arc_meta_documents ADD COLUMN schema_digest TEXT;
ALTER TABLE arc_meta_documents ADD COLUMN key_id TEXT;
ALTER TABLE arc_meta_documents ADD COLUMN sig_alg TEXT;

CREATE INDEX IF NOT EXISTS idx_arc_meta_schema_digest ON arc_meta_documents(schema_digest);
CREATE INDEX IF NOT EXISTS idx_arc_meta_key_id ON arc_meta_documents(key_id);

-- Recommended uniqueness: prevent storing the same digest twice per master
CREATE UNIQUE INDEX IF NOT EXISTS uq_arc_meta_master_content_digest ON arc_meta_documents(master_id, content_digest);

