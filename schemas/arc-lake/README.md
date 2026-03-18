# ARC Data Lake

**Immutable provenance storage with indexed query surface**

---

## Overview

The ARC Data Lake provides write-once storage for ARC-META objects with content-addressed filenames, denormalized indexes, and a read-only query API.

**Status:** Phase 2 Complete ✅

**Key Principle:** Data gravity before features.

---

## Architecture

```
/arc-lake
├── /raw                    # Immutable object storage
│   └── /YYYY/MM/DD        # Date-partitioned directories
│       └── arc-meta-<hash>.json  # Content-addressed files
├── /index                  # Denormalized indexes
│   ├── assets.json        # Main asset index
│   ├── creators.json      # Creator → assets mapping
│   ├── licenses.json      # License state → assets mapping
│   ├── keywords.json      # Keyword → assets mapping
│   └── _stats.json        # Indexing statistics
└── [Python modules]        # Ingestion, indexing, query tools
```

---

## Components

### 1. Ingestion System (`ingest.py`)

Write-once storage with content-addressed filenames.

**Features:**
- Canonical JSON hashing (SHA-256)
- Automatic deduplication
- Date-partitioned storage
- Filesystem-level immutability (read-only permissions)

**Usage:**
```bash
python3 ingest.py example-asset.json
```

**Output:**
```json
{
  "status": "ingested",
  "content_digest": "sha256:1938618...",
  "storage_path": "/arc-lake/raw/2026/01/31/arc-meta-1938618....json",
  "ingested_at": "2026-01-31T23:58:09Z"
}
```

### 2. Index Builder (`index_builder.py`)

Extracts key fields and creates denormalized indexes for fast queries.

**Features:**
- Full lake scanning (incremental mode planned)
- Multiple index types (assets, creators, licenses, keywords)
- Error tracking
- Statistics generation

**Usage:**
```bash
python3 index_builder.py
```

**Indexes Created:**
- `assets.json` — All assets with flattened metadata
- `creators.json` — Creator ID → assets mapping
- `licenses.json` — License state → assets mapping
- `keywords.json` — Keyword → assets mapping
- `_stats.json` — Indexing run statistics

### 3. Query API (`query_api.py`)

Read-only REST API for querying indexed data.

**Features:**
- No mutation endpoints
- Filter by creator, license state, edition type, keywords
- Pagination support
- Full object retrieval on demand

**Usage:**
```bash
python3 query_api.py
```

**Endpoints:**

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/stats` | Index statistics |
| GET | `/assets` | List all assets (with filters) |
| GET | `/assets/{id}` | Get specific asset |
| GET | `/creators` | List all creators |
| GET | `/creators/{id}` | Get creator's assets |
| GET | `/licenses` | List license states |
| GET | `/licenses/{state}` | Get assets by license |
| GET | `/keywords` | List all keywords |
| GET | `/keywords/{keyword}` | Get assets by keyword |
| GET | `/query/cleared` | Get all cleared assets |

**Example Queries:**
```bash
# List all assets
curl http://localhost:5000/assets

# Filter by creator
curl http://localhost:5000/assets?creator_id=artist:eagle

# Filter by license state
curl http://localhost:5000/assets?license_state=cleared

# Get specific asset
curl http://localhost:5000/assets/arc:photo:2026:eagle:abstract-001

# Get full ARC-META object
curl http://localhost:5000/assets/arc:photo:2026:eagle:abstract-001?full=true

# List all cleared assets
curl http://localhost:5000/query/cleared
```

### 4. Test Query Client (`test_query.py`)

Demonstrates query patterns without running HTTP server.

**Usage:**
```bash
python3 test_query.py
```

---

## Workflow

### 1. Ingest Object
```bash
python3 ingest.py my-asset.json
```

Result: Object stored at content-addressed path, made read-only.

### 2. Build Indexes
```bash
python3 index_builder.py
```

Result: Denormalized indexes created in `/index` directory.

### 3. Query Data
```bash
# Option A: Use test client
python3 test_query.py

# Option B: Start API server
python3 query_api.py

# Then query via HTTP
curl http://localhost:5000/assets
```

---

## Storage Guarantees

### Immutability
- Files are written once with content-addressed names
- Filesystem permissions set to read-only (444)
- No update or delete operations provided
- Content digest mismatch = corruption detected

### Deduplication
- Identical objects (by canonical hash) stored only once
- Duplicate ingestion returns existing storage path

### Verification
Objects can be verified at any time:
```python
from ingest import ARCLakeIngestion

lake = ARCLakeIngestion()
obj = lake.retrieve("sha256:1938618...")
is_valid = lake.validate_digest(obj, "sha256:1938618...")
```

---

## Index Refresh Strategy

**Current (MVP):** Full scan on demand

**Future (Production):**
- Incremental indexing (track last indexed timestamp)
- Scheduled rebuilds (nightly cron job)
- Event-driven updates (on ingestion)
- Partitioned indexing (process date ranges in parallel)

**Rebuild Command:**
```bash
# Full rebuild
python3 index_builder.py

# Check stats
cat /arc-lake/index/_stats.json
```

---

## Query Patterns

The data lake answers these questions **without** UI:

### 1. "Show me everything this artist owns"
```python
creators = load_index('creators')
assets = creators['artist:eagle']
```

### 2. "Show me all cleared assets"
```python
licenses = load_index('licenses')
cleared = licenses['cleared']
```

### 3. "Show me all abstract works"
```python
keywords = load_index('keywords')
abstract = keywords['abstract']
```

### 4. "What assets were captured on 2026-01-15?"
```python
assets = load_index('assets')
filtered = [a for a in assets if a['captured_at'].startswith('2026-01-15')]
```

---

## Phase 2 Exit Criteria

✅ **You can answer:**
- "Show me everything this artist owns" → Creators index
- "Show me all cleared assets" → Licenses index

✅ **No mutation paths exist** → Read-only operations only

✅ **At this point, ARC becomes useful even without UI** → TRUE

---

## What's NOT Here (By Design)

❌ **Authentication** — Not yet needed (operator-only in Phase 3)
❌ **Authorization** — No user roles (Phase 3 handles this)
❌ **BigQuery/Snowflake** — SQLite or JSON is sufficient for MVP
❌ **Real-time updates** — Indexing is batch-based
❌ **Search engine** — Simple filters only (ElasticSearch future)
❌ **GraphQL** — REST is enough for now

---

## Production Considerations

### Scalability
- **Storage:** S3-compatible backends supported (just change `lake_root`)
- **Indexing:** Partition by date range, parallelize
- **Query:** Add Redis cache layer for hot indexes
- **Search:** Integrate ElasticSearch for full-text queries

### Monitoring
- Track ingestion rate
- Monitor index build time
- Alert on indexing errors
- Track query performance

### Backup
```bash
# Backup raw lake
rsync -av /arc-lake/raw/ /backup/arc-lake-raw/

# Indexes can be rebuilt from raw data
```

### Security
- Read-only filesystem mounts for query API
- API rate limiting (future)
- Authentication layer (Phase 3)
- Content scanning on ingestion (future)

---

## Files

| File | Purpose |
|------|---------|
| `ingest.py` | Write-once ingestion system |
| `index_builder.py` | Index extraction and building |
| `query_api.py` | REST API for queries |
| `test_query.py` | Query demonstration client |
| `example-asset.json` | Sample ARC-META object |
| `README.md` | This file |

---

## Next Steps (Phase 3)

With the data lake operational, Phase 3 adds an operator-first user portal:

- **Ingest UI:** Upload assets, run validator, show pass/fail
- **Verify UI:** Digest check, signature check, hash display
- **Registry View:** Asset timeline, provenance chain, certification status

**No artist profiles, no marketplace, no social features.**

This is an operations console, not a consumer app.

---

## Questions?

**Q: Can I use PostgreSQL instead of JSON files?**
A: Yes! Modify `index_builder.py` to write to PostgreSQL instead of JSON. The architecture supports this.

**Q: How do I handle millions of objects?**
A: Partition indexing by date range, use parallel workers, consider ElasticSearch for search.

**Q: Can I delete objects?**
A: Not in this design. Immutability is core. For legal removal, mark as "deleted" in metadata rather than actually deleting.

**Q: What about duplicate asset_ids?**
A: Content addressing prevents duplicate content, but the same asset_id could theoretically appear in different objects. Indexing would show both.

---

**Status:** Phase 2 Complete ✅
**Next:** Phase 3 - Operator Portal
