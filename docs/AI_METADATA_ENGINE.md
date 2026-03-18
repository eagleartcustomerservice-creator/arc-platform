# Chroma Master Studio (CMS) - Architecture Design

> Legacy document name retained for compatibility.
> Canonical module name: **Chroma Master Studio (CMS)** (formerly AME / AI Metadata Engine).

## Overview

CMS automates image analysis, metadata generation, and enrichment while maintaining human oversight and never silently overwriting certified metadata.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                     INGEST PIPELINE                         │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                  DERIVATIVE GENERATION                      │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐   │
│  │Thumbnail │  │Web (2K)  │  │Print     │  │Analysis  │   │
│  │ 400px    │  │2048px    │  │300dpi    │  │ 1024px   │   │
│  └──────────┘  └──────────┘  └──────────┘  └──────────┘   │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    VISION ANALYSIS                          │
│  ┌────────────────────────────────────────────────────┐    │
│  │ GPT-4 Vision / Claude Vision                       │    │
│  │ - Style/genre classification                       │    │
│  │ - Subject matter detection                         │    │
│  │ - Composition analysis                             │    │
│  │ - Medium detection                                 │    │
│  │ - Dominant palette extraction                      │    │
│  │ - Orientation & aspect ratio                      │    │
│  └────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                   OCR TEXT EXTRACTION                       │
│  ┌────────────────────────────────────────────────────┐    │
│  │ Tesseract / Google Cloud Vision                    │    │
│  │ - Artist signature detection                       │    │
│  │ - Inscriptions and text                           │    │
│  │ - Title plates                                     │    │
│  │ - Date stamps                                      │    │
│  └────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                 EMBEDDING GENERATION                        │
│  ┌────────────────────────────────────────────────────┐    │
│  │ CLIP / OpenAI Embeddings                           │    │
│  │ - 768-dim or 1536-dim vectors                      │    │
│  │ - For similarity search                            │    │
│  │ - Style clustering                                 │    │
│  │ - "Find works like this"                           │    │
│  └────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│              OPTICAL PRECISION SIGNALS                      │
│  ┌────────────────────────────────────────────────────┐    │
│  │ - Calibration session linkage                      │    │
│  │ - Color target checks (X-Rite/SpyderCheckr)       │    │
│  │ - Sharpness/MTF proxy metrics                     │    │
│  │ - Glare detection (histogram analysis)            │    │
│  │ - Dynamic range assessment                         │    │
│  └────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                 METADATA DRAFT CREATION                     │
│  ┌────────────────────────────────────────────────────┐    │
│  │ metadata_revision table                            │    │
│  │ - revision_id (UUID)                               │    │
│  │ - master_id (FK)                                   │    │
│  │ - revision_number (auto-increment)                 │    │
│  │ - source ('ai_vision', 'human', 'ocr')            │    │
│  │ - status ('draft', 'pending_review', 'certified') │    │
│  │ - confidence_scores (JSON)                         │    │
│  │ - metadata_json (complete metadata)                │    │
│  │ - diff_from_previous (JSON patch)                  │    │
│  │ - created_at, created_by                           │    │
│  │ - certified_at, certified_by                       │    │
│  └────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    HUMAN QC WORKFLOW                        │
│  ┌────────────────────────────────────────────────────┐    │
│  │ 1. AI generates metadata (status: draft)          │    │
│  │ 2. Human reviews diff + confidence scores          │    │
│  │ 3. Human approves/rejects/edits                   │    │
│  │ 4. Approved → status: certified                    │    │
│  │ 5. Publish to master_assets table                 │    │
│  └────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    HYBRID SEARCH                            │
│  ┌──────────────────────┐  ┌──────────────────────────┐    │
│  │ Lexical Search (FTS) │  │ Vector Search (CLIP)     │    │
│  │ - Keywords           │  │ - Visual similarity      │    │
│  │ - Artist name        │  │ - Style similarity       │    │
│  │ - Tags               │  │ - "Find works like this" │    │
│  └──────────────────────┘  └──────────────────────────┘    │
│                   Hybrid Ranking (RRF)                      │
└─────────────────────────────────────────────────────────────┘
```

## Database Schema

### metadata_revision Table

```sql
CREATE TABLE metadata_revision (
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
  UNIQUE(master_id, revision_number)
);

CREATE INDEX idx_metadata_revision_master ON metadata_revision(master_id, revision_number DESC);
CREATE INDEX idx_metadata_revision_status ON metadata_revision(status);
CREATE INDEX idx_metadata_revision_source ON metadata_revision(source);
```

### image_derivative Table

```sql
CREATE TABLE image_derivative (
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

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(source_file_id) REFERENCES media_files(file_id),
  FOREIGN KEY(file_id) REFERENCES media_files(file_id),
  UNIQUE(master_id, derivative_type)
);

CREATE INDEX idx_image_derivative_master ON image_derivative(master_id);
CREATE INDEX idx_image_derivative_type ON image_derivative(derivative_type);
```

### vision_analysis Table

```sql
CREATE TABLE vision_analysis (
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
  FOREIGN KEY(image_file_id) REFERENCES media_files(file_id)
);

CREATE INDEX idx_vision_analysis_master ON vision_analysis(master_id);
CREATE INDEX idx_vision_analysis_date ON vision_analysis(analyzed_at);
```

### ocr_extraction Table

```sql
CREATE TABLE ocr_extraction (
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
  FOREIGN KEY(image_file_id) REFERENCES media_files(file_id)
);

CREATE INDEX idx_ocr_extraction_master ON ocr_extraction(master_id);
```

### image_embedding Table

```sql
CREATE TABLE image_embedding (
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

CREATE INDEX idx_image_embedding_master ON image_embedding(master_id);
CREATE INDEX idx_image_embedding_model ON image_embedding(embedding_model);
```

### optical_precision_signals Table

```sql
CREATE TABLE optical_precision_signals (
  signal_id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  master_id TEXT NOT NULL,
  capture_session_id TEXT,  -- FK if linked to capture session

  -- Calibration
  color_target_detected BOOLEAN DEFAULT FALSE,
  color_target_type TEXT,  -- 'x-rite', 'spydercheckr', etc.
  calibration_delta_e REAL,  -- ΔE if checked

  -- Quality Metrics
  sharpness_score REAL,     -- 0.0-1.0 (MTF proxy)
  glare_detected BOOLEAN DEFAULT FALSE,
  glare_severity TEXT,      -- 'none', 'minor', 'moderate', 'severe'
  dynamic_range_stops REAL, -- Estimated DR in stops

  -- Lighting
  illumination_uniformity REAL,  -- 0.0-1.0
  color_temperature_k INTEGER,

  -- Metadata
  analyzed_at TEXT NOT NULL DEFAULT (datetime('now')),

  FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE,
  FOREIGN KEY(capture_session_id) REFERENCES capture_sessions(session_id)
);

CREATE INDEX idx_optical_signals_master ON optical_precision_signals(master_id);
```

## Metadata Versioning

### Core Principle
**Never silently overwrite certified metadata.**

### Workflow

1. **AI Generates Draft** (revision_number=1, status='draft')
   - Source: 'ai_vision'
   - Confidence scores per field
   - Status: 'draft'

2. **Human Reviews Draft**
   - View diff from previous (if any)
   - See confidence scores
   - Approve/reject/edit

3. **Human Edits** (revision_number=2, status='certified')
   - Source: 'human'
   - Creates new revision
   - Status: 'certified'
   - Previous revision kept (audit trail)

4. **AI Re-runs** (revision_number=3, status='draft')
   - Source: 'ai_vision'
   - Does NOT overwrite certified metadata
   - Creates new draft revision
   - Human must review to certify

### Certified Metadata Protection

```typescript
// Get certified metadata (latest certified revision)
function getCertifiedMetadata(masterId: string) {
  return db.prepare(`
    SELECT * FROM metadata_revision
    WHERE master_id = ?
      AND status = 'certified'
    ORDER BY revision_number DESC
    LIMIT 1
  `).get(masterId);
}

// AI can only create drafts, never overwrite certified
function createAIMetadata(masterId: string, metadata: object) {
  const certified = getCertifiedMetadata(masterId);

  if (certified) {
    // Certified metadata exists - create draft for review
    return createRevision(masterId, metadata, {
      source: 'ai_vision',
      status: 'draft',  // Must be reviewed
      diff: calculateDiff(certified.metadata_json, metadata)
    });
  } else {
    // No certified metadata - AI can suggest directly
    return createRevision(masterId, metadata, {
      source: 'ai_vision',
      status: 'pending_review'
    });
  }
}
```

## Hybrid Search

### Lexical Search (FTS5)

```sql
-- Full-text search virtual table
CREATE VIRTUAL TABLE master_assets_fts USING fts5(
  master_id UNINDEXED,
  title,
  description,
  tags,
  artist_name,
  medium,
  style,
  subject_matter,
  content=master_assets,
  content_rowid=rowid
);

-- Search query
SELECT master_id, rank
FROM master_assets_fts
WHERE master_assets_fts MATCH 'landscape photography'
ORDER BY rank
LIMIT 20;
```

### Vector Search (Cosine Similarity)

```sql
-- Find similar images by embedding
SELECT
  e.master_id,
  cosine_similarity(e.embedding_vector, ?) as similarity
FROM image_embedding e
WHERE e.embedding_model = 'clip-vit-b-32'
ORDER BY similarity DESC
LIMIT 20;
```

### Hybrid Ranking (Reciprocal Rank Fusion)

```typescript
function hybridSearch(query: string, embedding?: Float32Array) {
  // 1. Lexical search
  const lexicalResults = lexicalSearch(query, limit=50);

  // 2. Vector search (if embedding provided)
  const vectorResults = embedding
    ? vectorSearch(embedding, limit=50)
    : [];

  // 3. Reciprocal Rank Fusion
  return rrfMerge(lexicalResults, vectorResults);
}

function rrfMerge(results1: Result[], results2: Result[], k=60): Result[] {
  const scores = new Map<string, number>();

  results1.forEach((r, i) => {
    const score = 1 / (k + i + 1);
    scores.set(r.id, (scores.get(r.id) || 0) + score);
  });

  results2.forEach((r, i) => {
    const score = 1 / (k + i + 1);
    scores.set(r.id, (scores.get(r.id) || 0) + score);
  });

  return Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id, score]) => ({ id, score }));
}
```

## Model Governance

### AI Suggested vs Human Certified

Every metadata field tracks:
- **Source**: Who/what provided this value
- **Confidence**: How confident is the source (0.0-1.0)
- **Status**: draft | certified
- **Certified By**: Person who approved

```typescript
interface MetadataField {
  value: any;
  source: 'ai_vision' | 'human' | 'ocr' | 'system';
  confidence?: number;  // 0.0-1.0
  certified: boolean;
  certified_by?: string;
  certified_at?: string;
}

// Example
{
  title: {
    value: "Sunset Over Mountains",
    source: "ai_vision",
    confidence: 0.85,
    certified: false
  },
  medium: {
    value: "Photography",
    source: "human",
    confidence: 1.0,
    certified: true,
    certified_by: "artist-uuid",
    certified_at: "2026-02-05T12:00:00Z"
  }
}
```

### Policies

1. **AI Never Overwrites Certified**
   - Certified metadata is immutable by AI
   - AI creates new draft revision for review

2. **Confidence Thresholds**
   - High confidence (>0.9): Auto-suggest
   - Medium confidence (0.7-0.9): Suggest with warning
   - Low confidence (<0.7): Mark as uncertain

3. **Human Override Always Wins**
   - Human edits always create certified revisions
   - AI suggestions require human approval

4. **Audit Trail**
   - All revisions kept forever
   - Diffs tracked for compliance

## Acceptance Criteria

### ✅ "Metadata generation is automated but never silently overwrites certified truth"

**Implementation**:
- `metadata_revision` table with status tracking
- Certified metadata protected by workflow
- AI creates drafts, humans certify
- Audit trail of all changes

### ✅ "Search supports both keyword and 'find works like this'"

**Implementation**:
- FTS5 for keyword search
- CLIP embeddings for visual similarity
- Hybrid ranking (RRF) for best results
- `/search?q=...` and `/search/similar?master_id=...`

## Next Steps

1. Implement derivative generation (thumbnails, web, print, analysis)
2. Build vision analysis pipeline (GPT-4 Vision)
3. Add OCR extraction (Tesseract)
4. Generate CLIP embeddings
5. Implement metadata versioning system
6. Build QC workflow UI/API
7. Create hybrid search endpoints

---

**Version**: 1.0
**Last Updated**: 2026-02-05
