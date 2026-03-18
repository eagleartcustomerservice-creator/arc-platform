# Layer 2: Metadata & ARC-META Engine (Buildable Contract)

Status: LOCKED (META-01)
Applies to: structured metadata, provenance chain, ARC-META generation + export

Outcome:
- Metadata is structured, queryable, and publishable.
- Provenance is an append-only chain.
- ARC-META is the canonical export envelope (schema + digest + optional signature).

Process chain:
Add metadata (human + AI with confidence)
  -> generate ARC-META document (canonical JSON + digest)
    -> store + version
      -> attach provenance events

## 1) Canonical ARC-META Document

ARC-META documents MUST validate against:
- `schemas/arc-meta-v1.json`

### 1.1 Canonicalization + Digest (Non-Negotiable)

The canonical content digest MUST be computed exactly as the verifier does:

1) Canonicalize JSON:
- `jq -c -S -f tools/c14n-meta.jq <meta.json>`

2) Compute `sha256` over the canonical bytes (UTF-8) with no trailing newline changes.

3) Store digest as:
- `integrity.content_digest = "sha256:<hex>"`
- `<meta>.sha256` contains `<hex>` (no prefix)

4) Signature (optional but supported):
- Minisign signs the `.sha256` file (the hex digest bytes).
- Signature is stored alongside as `<meta>.sig`.
- If `integrity.signing.signed=true`, the signature fields MUST be present.

### 1.2 Payload Digest + Schema Digest (Strict)

The schema requires these fields:
- `payload.payload_digest` (sha256:<hex>)
- `payload.schema_digest` (sha256:<hex>)

Definitions (locked):
- `payload_digest` is sha256 over the canonicalized `payload` object *excluding*:
  - `payload.payload_digest`
  - `payload.schema_digest`
- `schema_digest` is sha256 over the canonicalized schema JSON:
  - `jq -c -S . schemas/arc-meta-v1.json`

Tokens that claim a payload_digest/schema_digest MUST be internally verifiable by the server when generating and when serving ARC-META.

## 2) Database Contract (MVP Tables)

Layer 2 must be expressed as migrations (no "magic DB state").

### 2.1 `asset_metadata` (typed metadata + confidence)

Purpose:
- Store structured, typed metadata with provenance and confidence.

Required fields:
- `metadata_id` TEXT PRIMARY KEY
- `master_id` TEXT NOT NULL (FK -> master_assets.master_id)
- `metadata_type` TEXT NOT NULL CHECK in ('descriptive','technical','rights','provenance')
- `key` TEXT NOT NULL
- `value` TEXT NOT NULL
- `value_type` TEXT NOT NULL CHECK in ('string','number','date','json')
- `source` TEXT NOT NULL (person_id OR 'ai' OR 'import' etc.)
- `confidence` REAL (NULL or 0..1)
- `created_at` TEXT NOT NULL

Recommended indexes:
- `(master_id, metadata_type, key)`
- `(master_id, created_at)`

### 2.2 `provenance_events` (timeline chain)

Purpose:
- Append-only provenance timeline for `master_id`.

Required fields:
- `event_id` TEXT PRIMARY KEY
- `master_id` TEXT NOT NULL (FK -> master_assets.master_id)
- `event_type` TEXT NOT NULL
- `event_date` TEXT NOT NULL (date-time)
- `location` TEXT
- `parties_involved` TEXT (JSON array)
- `documentation` TEXT
- `recorded_at` TEXT NOT NULL
- `recorded_by` TEXT NOT NULL (FK -> people.person_id)

Recommended indexes:
- `(master_id, event_date)`

### 2.3 `arc_meta_documents` (canonical export, versioned)

Purpose:
- Store immutable ARC-META documents, keyed by digest and versioned over time.

Required fields:
- `document_id` TEXT PRIMARY KEY
- `master_id` TEXT NOT NULL (FK -> master_assets.master_id)
- `version` TEXT NOT NULL (e.g. 'v1')
- `content_json` TEXT NOT NULL (the ARC-META document JSON)
- `content_digest` TEXT NOT NULL (sha256:<hex>)
- `payload_digest` TEXT NOT NULL (sha256:<hex>)
- `schema_digest` TEXT NOT NULL (sha256:<hex>)
- `signed` INTEGER NOT NULL DEFAULT 0 (0/1)
- `signature` TEXT (nullable)
- `key_id` TEXT (nullable)
- `sig_alg` TEXT (nullable)
- `published_at` TEXT NOT NULL

Versioning rules (locked):
- New versions are new rows. No in-place edits.
- Recommended unique index: `(master_id, content_digest)`.
- "Latest" is max(`published_at`).

## 3) API Surface (MVP)

These endpoints are the minimum viable Layer-2 surface.

Metadata:
- `POST /ops/metadata/:master_id` (add metadata)
- `GET /ops/metadata/:master_id` (read metadata)

ARC-META:
- `POST /ops/arc-meta/:master_id/generate` (generate + store)
- `GET /ops/arc-meta/:master_id` (fetch latest + verify)

Provenance:
- `POST /ops/provenance/:master_id/events` (append event)
- `GET /ops/provenance/:master_id` (read chain)

## 4) Provenance -> ARC-META Mapping

`provenance_events` MUST be included in the ARC-META export.

Mapping target (schema):
- `source.chain_of_custody[]`

Note: ARC-META `chain_of_custody.event_type` uses a custody vocabulary
(`created|received|transferred|processed|stored|exported|archived`).
If `provenance_events.event_type` uses a different domain vocabulary
(e.g., `exhibition|sale|restoration`), the generator MUST:
- either map to the custody vocabulary for `source.chain_of_custody`
- or store the richer event in a schema-compliant location (e.g., as a documented
  `payload.facts` extension only if permitted by schema; otherwise omit from export)

## 5) Build Gates (Determinism + Export Integrity)

Layer 2 is complete only when:
- ARC-META generation produces schema-valid JSON.
- Digests verify deterministically (no whitespace/newline drift).
- Tampering any field causes verification failure.

Minimum gate suite:
- Generate ARC-META for a seeded master_id
- Run:
  - schema validate (`ts/bin/arc-meta-validate.ts`)
  - digest/signature verify (`tools/verify-meta.sh`) when signature artifacts exist
- Tamper `meta.json` and prove verification fails

