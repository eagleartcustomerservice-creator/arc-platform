-- AI Metadata Engine Migration
-- Image analysis, metadata versioning, and hybrid search

-- =============================================================================
-- METADATA VERSIONING
-- =============================================================================

CREATE TABLE IF NOT EXISTS metadata_revision (
  -- Identity
  revision_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,
  revision_number INTEGER NOT NULL,  -- Auto-increment per master

  -- Source & Status
  source TEXT NOT NULL CHECK(source IN (
    'ai_vision',
    'ai_ocr',
    'ai_embeddings',
    'human',
    'system'
  )),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN (
    'draft',          -- AI generated, not reviewed
    'pending_review', -- Awaiting human QC
    'certified',      -- Human approved
    'rejected'        -- Human rejected
  )),

  -- Metadata Content
  metadata_json TEXT NOT NULL,  -- Complete metadata object (JSON)
  confidence_scores TEXT,        -- Confidence per field (JSON)
  diff_from_previous TEXT,       -- JSON patch from previous revision

  -- Audit Trail
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT,  -- Person or 'system'
  certified_at TEXT,
  certified_by TEXT,
  rejection_reason TEXT,

  -- Signature (integrity)
  metadata_hash TEXT NOT NULL,  -- SHA-256 of metadata_json

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  UNIQUE(master_id, revision_number),
  CHECK(json_valid(metadata_json)),
  CHECK(confidence_scores IS NULL OR json_valid(confidence_scores)),
  CHECK(diff_from_previous IS NULL OR json_valid(diff_from_previous))
);

CREATE INDEX IF NOT EXISTS idx_metadata_revision_master ON metadata_revision(master_id, revision_number DESC);
CREATE INDEX IF NOT EXISTS idx_metadata_revision_status ON metadata_revision(status);
CREATE INDEX IF NOT EXISTS idx_metadata_revision_source ON metadata_revision(source);
CREATE INDEX IF NOT EXISTS idx_metadata_revision_certified ON metadata_revision(master_id, status) WHERE status = 'certified';

-- =============================================================================
-- IMAGE DERIVATIVES
-- =============================================================================

CREATE TABLE IF NOT EXISTS image_derivative (
  derivative_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,
  source_file_id TEXT NOT NULL,  -- FK to media_files

  -- Derivative Info
  derivative_type TEXT NOT NULL CHECK(derivative_type IN (
    'thumbnail',    -- 400x400px
    'web',          -- 2048px longest edge
    'print',        -- 300dpi, full resolution
    'analysis'      -- 1024px for AI analysis
  )),

  -- File Info
  file_id TEXT NOT NULL,  -- FK to media_files (the derivative file)
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  file_size_bytes INTEGER NOT NULL,

  -- Generation Info
  generated_at TEXT NOT NULL DEFAULT (datetime('now')),
  generator TEXT NOT NULL,  -- 'sharp', 'imagemagick', etc.
  generation_params TEXT,   -- JSON: quality, format, etc.

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(source_file_id) REFERENCES media_files(file_id),
  FOREIGN KEY(file_id) REFERENCES media_files(file_id),
  UNIQUE(master_id, derivative_type)
);

CREATE INDEX IF NOT EXISTS idx_image_derivative_master ON image_derivative(master_id);
CREATE INDEX IF NOT EXISTS idx_image_derivative_type ON image_derivative(derivative_type);

-- =============================================================================
-- VISION ANALYSIS
-- =============================================================================

CREATE TABLE IF NOT EXISTS vision_analysis (
  analysis_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,
  image_file_id TEXT NOT NULL,  -- Which image was analyzed

  -- AI Model Info
  model_provider TEXT NOT NULL,  -- 'openai', 'anthropic', 'google'
  model_name TEXT NOT NULL,      -- 'gpt-4-vision', 'claude-3', etc.
  model_version TEXT,

  -- Analysis Results (JSON objects)
  style_classification TEXT NOT NULL,  -- {genre, style, confidence}
  subject_matter TEXT NOT NULL,        -- {subjects: [...], confidence}
  composition TEXT NOT NULL,           -- {rule_of_thirds, balance, etc.}
  medium_detection TEXT NOT NULL,      -- {medium, materials, confidence}
  palette TEXT NOT NULL,               -- {dominant_colors: [...], harmony}
  orientation TEXT NOT NULL,           -- {orientation, aspect_ratio}
  quality_signals TEXT NOT NULL,       -- {sharpness, glare, dynamic_range}

  -- Metadata
  analyzed_at TEXT NOT NULL DEFAULT (datetime('now')),
  processing_time_ms INTEGER,
  cost_usd REAL,

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(image_file_id) REFERENCES media_files(file_id),
  CHECK(json_valid(style_classification)),
  CHECK(json_valid(subject_matter)),
  CHECK(json_valid(composition)),
  CHECK(json_valid(medium_detection)),
  CHECK(json_valid(palette)),
  CHECK(json_valid(orientation)),
  CHECK(json_valid(quality_signals))
);

CREATE INDEX IF NOT EXISTS idx_vision_analysis_master ON vision_analysis(master_id);
CREATE INDEX IF NOT EXISTS idx_vision_analysis_date ON vision_analysis(analyzed_at);

-- =============================================================================
-- OCR EXTRACTION
-- =============================================================================

CREATE TABLE IF NOT EXISTS ocr_extraction (
  extraction_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,
  image_file_id TEXT NOT NULL,

  -- OCR Provider
  ocr_provider TEXT NOT NULL,  -- 'tesseract', 'google_vision', 'aws_textract'
  language TEXT NOT NULL DEFAULT 'eng',

  -- Extracted Text
  full_text TEXT,
  structured_data TEXT,  -- JSON: signatures, dates, inscriptions
  confidence REAL,       -- 0.0-1.0

  -- Bounding Boxes (JSON array)
  text_regions TEXT,     -- [{text, bbox, confidence}, ...]

  -- Metadata
  extracted_at TEXT NOT NULL DEFAULT (datetime('now')),
  processing_time_ms INTEGER,

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(image_file_id) REFERENCES media_files(file_id),
  CHECK(structured_data IS NULL OR json_valid(structured_data)),
  CHECK(text_regions IS NULL OR json_valid(text_regions))
);

CREATE INDEX IF NOT EXISTS idx_ocr_extraction_master ON ocr_extraction(master_id);
CREATE INDEX IF NOT EXISTS idx_ocr_full_text ON ocr_extraction(full_text) WHERE full_text IS NOT NULL;

-- =============================================================================
-- IMAGE EMBEDDINGS (for vector search)
-- =============================================================================

CREATE TABLE IF NOT EXISTS image_embedding (
  embedding_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,
  image_file_id TEXT NOT NULL,

  -- Embedding Info
  embedding_model TEXT NOT NULL,  -- 'clip-vit-b-32', 'openai-embedding-3'
  embedding_dim INTEGER NOT NULL, -- 768, 1536, etc.
  embedding_vector BLOB NOT NULL, -- Binary array of floats

  -- Metadata
  created_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(image_file_id) REFERENCES media_files(file_id),
  UNIQUE(master_id, embedding_model)
);

CREATE INDEX IF NOT EXISTS idx_image_embedding_master ON image_embedding(master_id);
CREATE INDEX IF NOT EXISTS idx_image_embedding_model ON image_embedding(embedding_model);

-- =============================================================================
-- OPTICAL PRECISION SIGNALS
-- =============================================================================

CREATE TABLE IF NOT EXISTS optical_precision_signals (
  signal_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,
  capture_session_id TEXT,  -- FK if linked to capture session

  -- Calibration
  color_target_detected INTEGER DEFAULT 0,  -- Boolean (0/1)
  color_target_type TEXT,  -- 'x-rite', 'spydercheckr', etc.
  calibration_delta_e REAL,  -- ΔE if checked

  -- Quality Metrics
  sharpness_score REAL,     -- 0.0-1.0 (MTF proxy)
  glare_detected INTEGER DEFAULT 0,  -- Boolean (0/1)
  glare_severity TEXT CHECK(glare_severity IN ('none', 'minor', 'moderate', 'severe')),
  dynamic_range_stops REAL, -- Estimated DR in stops

  -- Lighting
  illumination_uniformity REAL,  -- 0.0-1.0
  color_temperature_k INTEGER,

  -- Metadata
  analyzed_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(capture_session_id) REFERENCES capture_sessions(session_id)
);

CREATE INDEX IF NOT EXISTS idx_optical_signals_master ON optical_precision_signals(master_id);
CREATE INDEX IF NOT EXISTS idx_optical_signals_session ON optical_precision_signals(capture_session_id);

-- =============================================================================
-- FULL-TEXT SEARCH (FTS5)
-- =============================================================================

-- Note: FTS5 virtual table for master assets
-- Created only if needed (application handles this)

-- =============================================================================
-- VIEWS FOR METADATA
-- =============================================================================

-- Latest certified metadata per master
CREATE VIEW IF NOT EXISTS v_certified_metadata AS
SELECT
  mr.*,
  ma.title as master_title,
  ma.creator_person_id
FROM metadata_revision mr
INNER JOIN (
  SELECT master_id, MAX(revision_number) as max_rev
  FROM metadata_revision
  WHERE status = 'certified'
  GROUP BY master_id
) latest ON mr.master_id = latest.master_id AND mr.revision_number = latest.max_rev
INNER JOIN master_assets ma ON mr.master_id = ma.master_id;

-- Pending review queue
CREATE VIEW IF NOT EXISTS v_metadata_review_queue AS
SELECT
  mr.revision_id,
  mr.master_id,
  ma.title,
  mr.source,
  mr.created_at,
  mr.confidence_scores,
  (SELECT COUNT(*) FROM metadata_revision WHERE master_id = mr.master_id AND status = 'certified') as has_certified
FROM metadata_revision mr
INNER JOIN master_assets ma ON mr.master_id = ma.master_id
WHERE mr.status = 'pending_review'
ORDER BY mr.created_at ASC;

-- AI-generated drafts (needs review)
CREATE VIEW IF NOT EXISTS v_ai_metadata_drafts AS
SELECT
  mr.revision_id,
  mr.master_id,
  ma.title,
  mr.source,
  mr.created_at,
  mr.confidence_scores
FROM metadata_revision mr
INNER JOIN master_assets ma ON mr.master_id = ma.master_id
WHERE mr.status = 'draft'
  AND mr.source LIKE 'ai_%'
ORDER BY mr.created_at DESC;

-- Metadata audit trail
CREATE VIEW IF NOT EXISTS v_metadata_audit_trail AS
SELECT
  mr.revision_id,
  mr.master_id,
  ma.title,
  mr.revision_number,
  mr.source,
  mr.status,
  mr.created_at,
  mr.created_by,
  mr.certified_at,
  mr.certified_by,
  LENGTH(mr.diff_from_previous) as diff_size
FROM metadata_revision mr
INNER JOIN master_assets ma ON mr.master_id = ma.master_id
ORDER BY mr.master_id, mr.revision_number DESC;
