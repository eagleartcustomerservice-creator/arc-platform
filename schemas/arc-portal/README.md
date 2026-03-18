# ARC Operator Portal

**Operations Console for ARC-META Asset Management**

---

## Overview

The ARC Operator Portal provides three core screens for managing ARC-META objects:

1. **INGEST** — Upload assets, validate, and store in lake
2. **VERIFY** — Check digests, signatures, and schema compliance
3. **REGISTRY VIEW** — View asset timeline, provenance, certification

**What This Is:**
- Operations console for trusted operators
- Validation and verification tooling
- Provenance tracking interface

**What This Is NOT:**
- ❌ Artist profile system
- ❌ Marketplace or buying/selling platform
- ❌ Social network
- ❌ Wallet or payment system

---

## Installation

```bash
# Required: jsonschema
pip install jsonschema

# Optional (for web version): Flask
# Currently implemented as CLI-only
```

---

## Core Tools

### 1. Validator (`validator.py`)

Validates ARC-META objects against the frozen v1.0.0 schema.

**Features:**
- JSON Schema validation
- Digest format checking
- Signature consistency validation
- Schema hash verification

**Usage:**
```bash
python3 validator.py <arc-meta-object.json>
```

**Example Output:**
```
✅ VALIDATION PASSED
Messages:
  ✅ Object is valid against arc-meta-v1.0.0
```

### 2. Operator CLI (`operator_cli.py`)

Command-line interface for all operator functions.

**Commands:**

```bash
# Screen 1: Ingest
python3 operator_cli.py ingest <file>

# Screen 2: Verify
python3 operator_cli.py verify <file>

# Screen 3: Registry View
python3 operator_cli.py registry <asset_id>

# Rebuild indexes
python3 operator_cli.py rebuild-index
```

---

## SCREEN 1: INGEST

Upload asset + metadata → Run validator → Store in lake

### Process Flow

```
Upload File
    ↓
Validate Against Schema
    ↓
    ├─ PASS → Ingest to Lake → Update Index
    └─ FAIL → Show Errors → Abort
```

### Usage

```bash
python3 operator_cli.py ingest example-asset.json
```

### Output

```
======================================================================
ARC OPERATOR PORTAL - ASSET INGEST
======================================================================

STEP 1: VALIDATION
----------------------------------------------------------------------
✅ VALIDATION PASSED
  ✅ Object is valid against arc-meta-v1.0.0

STEP 2: INGESTION
----------------------------------------------------------------------
✅ INGESTED SUCCESSFULLY
  Content Digest: sha256:1938618fc9c8392...
  Storage Path: /arc-lake/raw/2026/01/31/arc-meta-1938618...json
  Ingested At: 2026-01-31T23:58:09Z

STEP 3: INDEX UPDATE (recommended)
----------------------------------------------------------------------
Run: python3 operator_cli.py rebuild-index
```

### What This Prevents

❌ Invalid objects entering the system
❌ Schema violations
❌ Malformed digests
❌ Inconsistent metadata

---

## SCREEN 2: VERIFY

Comprehensive asset verification including digests, signatures, and schema compliance.

### Verification Checks

1. **Asset Identification**
   - Asset ID display
   - Asset digest display

2. **Content Digest Verification**
   - Compare declared vs. computed digest
   - Detect tampering/corruption

3. **Signature Verification**
   - Check if object is signed
   - Display signature metadata
   - Note: Full cryptographic verification not yet implemented

4. **Schema Verification**
   - Verify payload.schema_digest matches canonical v1 hash
   - Detect version mismatches

5. **Full Schema Validation**
   - Run complete JSON Schema validation
   - Report all errors

### Usage

```bash
python3 operator_cli.py verify example-asset.json
```

### Example Output

```
CONTENT DIGEST VERIFICATION
----------------------------------------------------------------------
Declared Digest:  sha256:fedcba098765...
Computed Digest:  sha256:fedcba098765...
✅ Content digest matches (object integrity verified)

SIGNATURE VERIFICATION
----------------------------------------------------------------------
✅ Object is signed
  Algorithm: ECDSA-SHA256
  Key ID: artist:eagle:signing-key-2026-01
  Signed At: 2026-01-15T16:00:00Z

SCHEMA VERIFICATION
----------------------------------------------------------------------
Payload Schema Digest: sha256:6d15e232c003...
Canonical v1 Hash:     sha256:6d15e232c003...
✅ Schema digest matches arc-meta-v1.0.0 canonical hash
```

### What This Enables

✅ Tamper detection
✅ Corruption detection
✅ Version verification
✅ Trust establishment

---

## SCREEN 3: REGISTRY VIEW

Complete asset information with timeline, provenance, and certification status.

### Display Sections

1. **Asset Summary**
   - ID, title, creator, medium, kind

2. **Provenance Chain**
   - Chronological custody events
   - Actor IDs and timestamps
   - Event notes

3. **Rights & Licensing**
   - License state
   - Copyright owner
   - Expiration (if applicable)

4. **Commercial Status**
   - Edition type and size
   - SKU

5. **Certification Status**
   - Review state
   - Signature status
   - Key ID (if signed)

6. **Storage Information**
   - Content digest
   - Storage path
   - Index timestamp

### Usage

```bash
python3 operator_cli.py registry arc:photo:2026:eagle:abstract-001
```

### Example Output

```
PROVENANCE CHAIN
----------------------------------------------------------------------
1. CREATED - 2026-01-15T14:32:00Z
   Actor: artist:eagle
   Notes: Original capture in studio

2. PROCESSED - 2026-01-15T15:45:00Z
   Actor: operator:studio-001
   Notes: RAW development in Darktable

RIGHTS & LICENSING
----------------------------------------------------------------------
License State: cleared
Copyright Owner: artist:eagle

CERTIFICATION STATUS
----------------------------------------------------------------------
Review State: approved
Cryptographically Signed: Yes
  Key ID: artist:eagle:signing-key-2026-01
```

### What This Provides

✅ Complete asset history
✅ Audit trail visibility
✅ Rights tracking
✅ Certification transparency

---

## Operator Workflows

### Workflow 1: New Asset Ingestion

```bash
# 1. Validate first (optional but recommended)
python3 validator.py new-asset.json

# 2. Ingest if valid
python3 operator_cli.py ingest new-asset.json

# 3. Rebuild index
python3 operator_cli.py rebuild-index

# 4. Verify ingestion
python3 operator_cli.py registry <asset_id>
```

### Workflow 2: Asset Verification

```bash
# Verify any object (from file or lake)
python3 operator_cli.py verify asset.json
```

### Workflow 3: Registry Inspection

```bash
# View any asset in registry
python3 operator_cli.py registry <asset_id>
```

---

## Phase 3 Exit Criteria

### A non-technical operator can:

✅ **Ingest an asset**
```bash
python3 operator_cli.py ingest asset.json
```

✅ **Verify it**
```bash
python3 operator_cli.py verify asset.json
```

✅ **Retrieve it later**
```bash
python3 operator_cli.py registry <asset_id>
```

### Zero trust placed on users

✅ All objects validated before ingestion
✅ No mutation of existing objects
✅ No bypass mechanisms
✅ Schema enforcement is mandatory

---

## What's NOT Here (By Design)

❌ **Artist Profiles** — This is not a social platform
❌ **Buying/Selling** — This is not a marketplace
❌ **Social Features** — No follows, likes, comments
❌ **Wallets** — No payment or token handling
❌ **Public Access** — Operator-only tools

**This is how institutions adopt systems.**

---

## Future Enhancements

### Near Term
- Web UI (Flask-based dashboard)
- Batch ingestion
- Export tools (CSV, JSON)
- Audit logs

### Medium Term
- Multi-operator authentication
- Role-based access control
- Cryptographic signature verification (full)
- Automated quality checks

### Long Term
- API integration
- Automated metadata extraction
- AI-assisted tagging
- Blockchain anchoring (optional)

---

## Security Model

### Current State (MVP)

- **Authentication:** None (operator-only deployment)
- **Authorization:** None (all operators have full access)
- **Validation:** Mandatory schema validation on ingestion
- **Immutability:** Write-once storage enforced

### Production Requirements

- **Authentication:** SSO/OAuth for operator login
- **Authorization:** Role-based permissions (ingest, verify, admin)
- **Audit:** Log all operator actions
- **Network:** Internal network only (no public internet)

---

## Files

| File | Purpose |
|------|---------|
| `validator.py` | Schema validation engine |
| `operator_cli.py` | Main CLI interface (3 screens) |
| `README.md` | This file |

---

## Integration with Data Lake

The Operator Portal is built on top of the ARC Data Lake:

```
Operator Portal (Phase 3)
    ↓
Data Lake (Phase 2)
    ↓
Schema (Phase 1)
```

**Dependencies:**
- `/arc-lake/ingest.py` — Write-once storage
- `/arc-lake/index_builder.py` — Index management
- `/mnt/schemas/arc-meta-v1.json` — Frozen schema

---

## Questions?

**Q: Can non-operators access this?**
A: No. This is an operations console for trusted personnel only. Public access comes later (if ever).

**Q: How do I add a new operator?**
A: Currently no authentication. Production would use SSO/OAuth with role assignment.

**Q: Can operators delete objects?**
A: No. Immutability is core. Mark as "deleted" in metadata instead.

**Q: What happens if validation fails?**
A: Ingestion is aborted. The object must be fixed and resubmitted.

**Q: Can I modify an existing object?**
A: No. Create a new version with updated data. The old version remains in the lake.

---

**Status:** Phase 3 Complete ✅
**Next:** Phase 4 - Token Deferral Documentation
