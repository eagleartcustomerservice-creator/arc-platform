# Phase 3 Integration Guide

## AI Metadata Engine - Integration & Setup

This guide covers how to integrate the AI Metadata Engine into your application.

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Installation](#installation)
3. [Configuration](#configuration)
4. [Database Setup](#database-setup)
5. [Service Integration](#service-integration)
6. [API Routes](#api-routes)
7. [Usage Examples](#usage-examples)
8. [Testing](#testing)
9. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required Dependencies

```bash
npm install sharp  # Image processing (already added to package.json)
```

### External Dependencies

1. **Tesseract OCR** (for text extraction)
   ```bash
   # macOS
   brew install tesseract

   # Ubuntu/Debian
   sudo apt-get install tesseract-ocr

   # Windows
   # Download from: https://github.com/UB-Mannheim/tesseract/wiki
   ```

2. **OpenAI API Key** (for vision analysis and embeddings)
   - Sign up at https://platform.openai.com
   - Create API key in dashboard
   - Add to `.env` file

### Optional: CLIP Model Service

For production-grade vector embeddings with CLIP (better than OpenAI embeddings for visual similarity):

1. Deploy a CLIP inference service (Python FastAPI recommended)
2. Update `embeddingGeneration.ts` to call your CLIP service
3. See `docs/AI_METADATA_ENGINE.md` for CLIP setup details

---

## Installation

### Step 1: Install Dependencies

```bash
npm install
```

### Step 2: Run Database Migration

```bash
# The migration was already created in db/migrations/023_ai_metadata_engine.sql
# Run it manually or use your migration runner

sqlite3 arc-core.db < db/migrations/023_ai_metadata_engine.sql
```

Verify tables were created:

```bash
sqlite3 arc-core.db "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%metadata%' OR name LIKE '%vision%' OR name LIKE '%ocr%' OR name LIKE '%embedding%';"
```

You should see:
- `metadata_revision`
- `image_derivative`
- `vision_analysis`
- `ocr_extraction`
- `image_embedding`
- `optical_precision_signals`

---

## Configuration

### Environment Variables

Copy `.env.example` to `.env` and configure:

```bash
# Required for derivatives
UPLOAD_DIR=./uploads

# Required for AI features
OPENAI_API_KEY=sk_...

# Optional: Custom tesseract path
TESSERACT_PATH=tesseract

# Optional: Embedding model
EMBEDDING_MODEL=openai-embedding-3-small
```

### Service Configuration

The services are initialized in `src/routes/ai-metadata.ts`:

```typescript
const storageDir = process.env.UPLOAD_DIR || './uploads';
const openaiKey = process.env.OPENAI_API_KEY;
const tesseractPath = process.env.TESSERACT_PATH || 'tesseract';

const derivativeService = new ImageDerivativeService(db, storageDir, logger);
const visionService = new VisionAnalysisService(db, openaiKey, logger);
const ocrService = new OCRExtractionService(db, logger, tesseractPath);
const embeddingService = new EmbeddingGenerationService(db, logger, openaiKey);
const searchService = new HybridSearchService(db, embeddingService, logger);
const metadataService = new MetadataRevisionService(db, logger);
```

---

## Service Integration

### Register Routes in Server

Add to your `src/server.ts` or main app file:

```typescript
import aiMetadataRoutes from './routes/ai-metadata.js';

// After other route registrations
await fastify.register(aiMetadataRoutes, { prefix: '/api' });
```

### Initialize FTS on Startup

The hybrid search service automatically initializes FTS5 when routes are registered:

```typescript
// This happens automatically in ai-metadata.ts
searchService.initializeFTS();
```

If you need to rebuild the FTS index later:

```typescript
searchService.rebuildFTS();
```

---

## API Routes

### Image Derivatives

#### Generate All Derivatives
```http
POST /api/ai-metadata/derivatives/:masterId
```

Creates 4 derivatives:
- `thumbnail`: 400x400px (gallery)
- `web`: 2048px (detail view)
- `print`: Full resolution (print-ready)
- `analysis`: 1024px (AI input)

Response:
```json
{
  "master_id": "uuid",
  "derivatives": {
    "thumbnail": {
      "derivative_id": "uuid",
      "width": 400,
      "height": 400,
      "file_size_bytes": 45678
    },
    "web": { ... },
    "print": { ... },
    "analysis": { ... }
  }
}
```

#### Get Derivatives
```http
GET /api/ai-metadata/derivatives/:masterId
```

### Vision Analysis

#### Run Vision Analysis
```http
POST /api/ai-metadata/vision/:masterId
```

Analyzes image with GPT-4 Vision for:
- Style/genre classification
- Subject matter detection
- Medium detection
- Color palette
- Quality signals

Creates AI metadata revision automatically.

Response:
```json
{
  "master_id": "uuid",
  "analysis_id": "uuid",
  "revision_id": "uuid",
  "analysis": {
    "style_classification": {
      "genre": "Abstract",
      "style": "Contemporary",
      "confidence": 0.92
    },
    "subject_matter": {
      "subjects": ["geometric", "texture"],
      "primary_subject": "geometric",
      "confidence": 0.88
    },
    "palette": {
      "dominant_colors": [
        {"color": "blue", "percentage": 45},
        {"color": "white", "percentage": 30}
      ],
      "temperature": "cool"
    }
  }
}
```

#### Get Vision Analysis
```http
GET /api/ai-metadata/vision/:masterId
```

### OCR Text Extraction

#### Run OCR
```http
POST /api/ai-metadata/ocr/:masterId?language=eng
```

Extracts text from image using Tesseract:
- Signatures
- Dates
- Inscriptions
- Labels

Response:
```json
{
  "master_id": "uuid",
  "extraction_id": "uuid",
  "revision_id": "uuid",
  "extraction": {
    "full_text": "Signed: J. Smith 1995",
    "structured_data": {
      "signatures": ["J. Smith"],
      "dates": ["1995"]
    },
    "confidence": 0.87
  }
}
```

#### Get OCR Extraction
```http
GET /api/ai-metadata/ocr/:masterId
```

### Embeddings

#### Generate Embedding
```http
POST /api/ai-metadata/embeddings/:masterId?model=openai-embedding-3-small
```

Creates vector embedding for visual similarity search.

Models:
- `openai-embedding-3-small` (1536 dimensions, fast, cheaper)
- `openai-embedding-3-large` (3072 dimensions, better quality)
- `clip-vit-b-32` (512 dimensions, requires CLIP service)

Response:
```json
{
  "master_id": "uuid",
  "embedding_id": "uuid",
  "model": "openai-embedding-3-small"
}
```

### Full Pipeline

#### Process Asset
```http
POST /api/ai-metadata/process/:masterId
```

Runs complete AI pipeline:
1. Generate all derivatives
2. Vision analysis
3. OCR extraction
4. Generate embeddings

Response:
```json
{
  "master_id": "uuid",
  "steps": {
    "derivatives": { ... },
    "vision": {
      "analysis_id": "uuid",
      "revision_id": "uuid"
    },
    "ocr": {
      "extraction_id": "uuid"
    },
    "embeddings": {
      "embedding_id": "uuid"
    }
  }
}
```

### Search

#### Keyword Search
```http
GET /api/ai-metadata/search?q=abstract+blue&limit=20
```

#### Visual Similarity Search
```http
GET /api/ai-metadata/search?similar_to=master-uuid&limit=20
```

#### Hybrid Search (Keyword + Visual)
```http
GET /api/ai-metadata/search?q=abstract&similar_to=master-uuid&lexical_weight=0.3&vector_weight=0.7&limit=20
```

#### Search with Filters
```http
GET /api/ai-metadata/search?q=landscape&creator_id=uuid&medium=Oil&year_min=2000&year_max=2023
```

Response:
```json
{
  "query": {
    "q": "abstract blue",
    "similar_to": "uuid"
  },
  "total": 42,
  "results": [
    {
      "master_id": "uuid",
      "title": "Blue Composition",
      "creator_name": "Jane Doe",
      "score": 0.89,
      "rank": 1,
      "match_type": "hybrid"
    }
  ]
}
```

#### Get Search Facets
```http
GET /api/ai-metadata/search/facets?q=abstract
```

Returns facets for filtering:
```json
{
  "facets": {
    "creators": [
      {"person_id": "uuid", "name": "Jane Doe", "count": 42}
    ],
    "mediums": [
      {"medium": "Oil", "count": 156}
    ],
    "styles": [
      {"style": "Abstract", "count": 89}
    ],
    "years": [
      {"year": "2023", "count": 34}
    ]
  }
}
```

### Metadata QC Workflow

#### Get Revision History
```http
GET /api/ai-metadata/metadata/:masterId/revisions
```

Returns all metadata revisions with status tracking.

#### Certify AI Metadata
```http
POST /api/ai-metadata/metadata/:masterId/certify/:revisionId
Content-Type: application/json

{
  "certified_by": "user-uuid"
}
```

Promotes AI draft to certified metadata.

#### Reject AI Metadata
```http
POST /api/ai-metadata/metadata/:masterId/reject/:revisionId
Content-Type: application/json

{
  "rejected_by": "user-uuid",
  "reason": "Incorrect genre classification"
}
```

### Statistics

#### Get AI Stats
```http
GET /api/ai-metadata/stats
```

Returns stats across all AI services:
```json
{
  "stats": {
    "derivatives": {
      "total": 1250,
      "by_type": {
        "thumbnail": 312,
        "web": 312,
        "print": 312,
        "analysis": 314
      },
      "total_size_bytes": 5234567890
    },
    "vision": {
      "total_analyses": 298,
      "total_cost_usd": 5.96,
      "avg_processing_time_ms": 2456
    },
    "ocr": {
      "total_extractions": 298,
      "avg_confidence": 0.76,
      "with_text_count": 187
    },
    "embeddings": {
      "total_embeddings": 298,
      "by_model": {
        "openai-embedding-3-small": 298
      }
    }
  }
}
```

---

## Usage Examples

### Example 1: Process New Upload

When a user uploads a new artwork:

```typescript
// After file upload and master_assets creation
const masterId = 'new-master-uuid';

// Run full AI pipeline
const response = await fetch(`/api/ai-metadata/process/${masterId}`, {
  method: 'POST'
});

const result = await response.json();
console.log('AI processing completed:', result);

// Show draft metadata to curator for review
const revisions = await fetch(`/api/ai-metadata/metadata/${masterId}/revisions`);
const drafts = revisions.filter(r => r.status === 'draft');
```

### Example 2: Human QC Workflow

Curator reviews and certifies AI metadata:

```typescript
const masterId = 'master-uuid';

// Get all draft revisions
const revisions = await fetch(`/api/ai-metadata/metadata/${masterId}/revisions`);
const drafts = revisions.filter(r => r.status === 'draft');

// Show drafts to curator in UI
// If approved:
await fetch(`/api/ai-metadata/metadata/${masterId}/certify/${revisionId}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ certified_by: currentUserId })
});

// If rejected:
await fetch(`/api/ai-metadata/metadata/${masterId}/reject/${revisionId}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    rejected_by: currentUserId,
    reason: 'Style classification incorrect'
  })
});
```

### Example 3: "Find Works Like This" Feature

```typescript
// User clicks "Find similar" on an artwork
const masterId = 'current-artwork-uuid';

const response = await fetch(
  `/api/ai-metadata/search?similar_to=${masterId}&limit=12`
);

const { results } = await response.json();

// Display similar artworks in grid
results.forEach(result => {
  console.log(`${result.title} - Similarity: ${result.score}`);
});
```

### Example 4: Hybrid Search with Filters

```typescript
// User searches "abstract blue" and filters by artist
const response = await fetch(
  `/api/ai-metadata/search?q=abstract+blue&creator_id=artist-uuid&year_min=2020&limit=20`
);

const { results } = await response.json();
```

---

## Testing

### Manual Testing

1. **Test Derivatives**
   ```bash
   curl -X POST http://localhost:3000/api/ai-metadata/derivatives/{master-uuid}
   ```

2. **Test Vision Analysis** (requires OpenAI key)
   ```bash
   curl -X POST http://localhost:3000/api/ai-metadata/vision/{master-uuid}
   ```

3. **Test OCR** (requires Tesseract)
   ```bash
   curl -X POST http://localhost:3000/api/ai-metadata/ocr/{master-uuid}
   ```

4. **Test Search**
   ```bash
   curl "http://localhost:3000/api/ai-metadata/search?q=abstract"
   ```

### Integration Tests

Create `tests/ai-metadata.test.ts`:

```typescript
import { test } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import ImageDerivativeService from '../src/services/imageDerivative.js';

test('ImageDerivativeService generates thumbnails', async () => {
  const db = new Database(':memory:');
  // Setup test DB schema
  // Create test image
  // Run service
  // Assert derivatives created
});
```

---

## Troubleshooting

### Common Issues

#### 1. Tesseract Not Found

**Error:** `Failed to spawn Tesseract`

**Solution:**
```bash
# Verify installation
which tesseract

# Set path in .env
TESSERACT_PATH=/usr/local/bin/tesseract
```

#### 2. OpenAI API Errors

**Error:** `OpenAI API error: 401`

**Solution:**
- Check API key is correct in `.env`
- Verify key has sufficient credits
- Check rate limits (TPM/RPM)

#### 3. Sharp Installation Issues

**Error:** `Cannot find module 'sharp'`

**Solution:**
```bash
npm install --platform=darwin --arch=arm64 sharp  # Mac M1/M2
npm install --platform=linux --arch=x64 sharp     # Linux
npm rebuild sharp                                  # Generic rebuild
```

#### 4. FTS5 Not Available

**Error:** `no such module: fts5`

**Solution:**
Ensure SQLite was compiled with FTS5:

```bash
sqlite3 arc-core.db "PRAGMA compile_options;" | grep FTS5
```

If not available, reinstall better-sqlite3:
```bash
npm rebuild better-sqlite3
```

#### 5. Embedding Similarity Returns Empty

**Issue:** No results from similarity search

**Checklist:**
- Verify embeddings were generated: `GET /ai-metadata/stats`
- Check embedding model matches query model
- Ensure at least 2 artworks have embeddings
- Try increasing similarity threshold

---

## Performance Optimization

### 1. Batch Processing

Process multiple assets in parallel:

```typescript
const masterIds = ['uuid1', 'uuid2', 'uuid3'];

await Promise.all(
  masterIds.map(id =>
    fetch(`/api/ai-metadata/process/${id}`, { method: 'POST' })
  )
);
```

### 2. Background Jobs

For large catalogs, use job queues:

```typescript
// Add to job queue
queue.add('ai-metadata-process', {
  master_id: masterId,
  priority: 'low'
});

// Worker processes in background
worker.process('ai-metadata-process', async (job) => {
  await fetch(`/api/ai-metadata/process/${job.data.master_id}`, {
    method: 'POST'
  });
});
```

### 3. Caching

Cache search results and embeddings:

```typescript
// Use Redis or in-memory cache
const cacheKey = `search:${query}:${filters}`;
const cached = await cache.get(cacheKey);
if (cached) return cached;

const results = await searchService.search(query, options);
await cache.set(cacheKey, results, { ttl: 3600 }); // 1 hour
```

### 4. Index Optimization

Create indexes for common queries:

```sql
CREATE INDEX idx_vision_master ON vision_analysis(master_id);
CREATE INDEX idx_ocr_master ON ocr_extraction(master_id);
CREATE INDEX idx_embedding_master ON image_embedding(master_id, embedding_model);
CREATE INDEX idx_derivative_master_type ON image_derivative(master_id, derivative_type);
```

---

## Next Steps

1. **Deploy Services**
   - Set up OpenAI API key
   - Install Tesseract on production servers
   - Configure storage paths

2. **Integrate UI**
   - Add "Find similar" button to artwork detail pages
   - Create metadata review dashboard for curators
   - Add search filters and facets

3. **Monitor & Optimize**
   - Track AI costs via `/api/ai-metadata/stats`
   - Monitor processing times
   - Set up alerts for failures

4. **Scale**
   - Deploy CLIP service for better embeddings
   - Add job queue for batch processing
   - Implement caching layer

---

## Related Documentation

- `docs/AI_METADATA_ENGINE.md` - Full architecture design
- `docs/SECURITY.md` - Security best practices
- `docs/EVENT_SPINE_DESIGN.md` - Analytics integration

---

## Support

For issues or questions:
- Check logs: `tail -f logs/app.log`
- Enable debug logging: `LOG_LEVEL=debug`
- Review error responses for details
