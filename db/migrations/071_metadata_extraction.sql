-- Metadata Extraction Migration
-- Adds metadata_json to master_assets and metadata_extractions tracking table

-- ============================================================================
-- Master Assets Metadata JSON
-- ============================================================================

ALTER TABLE master_assets ADD COLUMN metadata_json TEXT;
-- Stores the current certified/promoted metadata as JSON object

-- ============================================================================
-- Metadata Extractions Tracking
-- ============================================================================

CREATE TABLE IF NOT EXISTS metadata_extractions (
  extraction_id TEXT PRIMARY KEY,
  master_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  vision_analysis_id TEXT,
  ocr_analysis_id TEXT,

  -- Field decisions
  fields_accepted TEXT NOT NULL,  -- JSON array of field names with confidence >= 80%
  fields_pending_review TEXT NOT NULL,  -- JSON array of field names with 60-80% confidence
  fields_rejected TEXT NOT NULL,  -- JSON array of field names with confidence < 60%

  -- Results
  metadata_revision_id TEXT,  -- Link to created metadata_revision
  auto_promoted INTEGER NOT NULL DEFAULT 0,  -- 1 if automatically promoted to master_assets

  -- Metadata
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  processing_ms INTEGER,

  FOREIGN KEY (master_id) REFERENCES master_assets(master_id),
  FOREIGN KEY (vision_analysis_id) REFERENCES vision_analysis(analysis_id),
  FOREIGN KEY (ocr_analysis_id) REFERENCES ocr_extraction(analysis_id),
  FOREIGN KEY (metadata_revision_id) REFERENCES metadata_revision(revision_id),

  CHECK (source_type IN ('vision', 'ocr', 'merged')),
  CHECK (auto_promoted IN (0, 1)),
  CHECK (json_valid(fields_accepted) = 1),
  CHECK (json_valid(fields_pending_review) = 1),
  CHECK (json_valid(fields_rejected) = 1)
);

CREATE INDEX IF NOT EXISTS idx_metadata_extractions_master
  ON metadata_extractions(master_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_metadata_extractions_source
  ON metadata_extractions(source_type, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_metadata_extractions_auto_promoted
  ON metadata_extractions(auto_promoted, created_at DESC);
