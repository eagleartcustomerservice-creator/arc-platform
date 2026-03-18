# ARC-META v1.0.0 — Specification Summary

**The Digital Provenance Trust Protocol**

---

## Overview

ARC-META is a JSON schema defining **immutable provenance metadata** for digital assets. It enables verifiable chains of custody, computational reproducibility, and rights management across distributed systems.

**Status:** FROZEN ❄️ (as of 2026-01-31)
**Canonical Hash:** `sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e`

---

## Core Principle

**An ARC-META object is a signed, verifiable claim about:**
1. What the asset is (`asset`)
2. Where it came from (`source`)
3. How it was processed (`transform`)
4. What we know about it (`payload`)
5. How we verify all of the above (`integrity`)

---

## Schema Structure

```
arc-meta-v1
├── asset           # Asset identification
│   ├── asset_id    # URI-like identifier (required)
│   ├── asset_digest# SHA-256 content hash
│   └── asset_kind  # Type/category
│
├── source          # Provenance & custody
│   ├── source_type # How it entered system (required)
│   ├── source_ref  # Original location (required)
│   ├── source_digest # Source content hash (required)
│   ├── captured_at # Timestamp
│   ├── operator    # Who ingested it
│   └── chain_of_custody # Event trail
│
├── transform       # Processing lineage
│   ├── engine      # Software/AI that processed it (required)
│   ├── engine_version # Version (required)
│   ├── transform_id # Unique transform identifier (required)
│   ├── run_id      # Execution instance
│   ├── inputs_digest # Hash of all inputs (required)
│   ├── parameters  # Configuration used
│   ├── model       # AI model details (if applicable)
│   └── c14n        # Canonicalization method (required)
│
├── payload         # Knowledge about asset
│   ├── facts       # Objective data (title, creator, medium, etc.)
│   ├── inferences  # AI-derived attributes (style, quality, flags)
│   ├── rights      # Copyright & licensing (required)
│   ├── commercial  # Edition, pricing, scarcity
│   ├── payload_digest # Hash of payload content (required)
│   └── schema_digest  # Hash of schema used (required)
│
├── integrity       # Verification layer
│   ├── digest_alg  # Always "sha256" (required)
│   ├── content_digest # Hash of entire object (required)
│   ├── signing     # Signature details (required)
│   │   ├── signed  # Boolean (required)
│   │   ├── signature # Cryptographic sig (if signed)
│   │   ├── sig_alg   # Signature algorithm (if signed)
│   │   ├── key_id    # Signing key identifier (required)
│   │   └── signed_at # Timestamp (if signed)
│   └── registry_link # Connection to public registry
│
└── audit           # Governance trail (optional)
    ├── review      # Human review status
    └── policy      # Policy compliance flags
```

---

## Key Features

### 1. Content Addressing
Every critical component has a `digest` field using SHA-256. This enables:
- Tamper detection
- Deduplication
- Cryptographic verification
- Immutable references

### 2. Computational Reproducibility
The `transform` object captures:
- Exact software version
- Model weights hash (for AI)
- Input digest
- Parameter snapshot
- Canonicalization method

**Goal:** Independent parties can verify "this output came from this input via this process."

### 3. Flexible Custody
`chain_of_custody` tracks:
- Created, received, transferred, processed, stored, exported, archived
- Actor IDs at each step
- Timestamped event trail

**Goal:** Auditable provenance from creation through distribution.

### 4. Rights Management
`payload.rights` explicitly tracks:
- Copyright ownership
- License state (unknown, cleared, restricted, disputed, expired)
- Allowed uses
- Territory restrictions
- Expiration dates

**Goal:** No ambiguity about commercial use rights.

### 5. Scarcity Signals
`payload.commercial` supports:
- Edition types (open, limited, master)
- Edition sizing
- Dynamic pricing multipliers
- SKU integration

**Goal:** Prepare for future tokenization without requiring it now.

---

## Validation Guarantees

An object that validates against `arc-meta-v1.0.0` is guaranteed to:

✅ Have cryptographic content digest
✅ Declare source and processing lineage
✅ Include rights/licensing state
✅ Be signable (even if not yet signed)
✅ Validate forever (schema is frozen)

---

## What This Schema Does NOT Do

❌ **Mandate blockchain** — registries can be centralized, federated, or distributed
❌ **Enforce signature** — `signing.signed: false` is valid (for draft states)
❌ **Require AI processing** — schema supports manual/human workflows
❌ **Dictate storage format** — JSON is the metadata, not the asset itself
❌ **Implement tokens** — schema prepares for tokenization but doesn't execute it

---

## Usage Patterns

### Pattern 1: Camera Capture
```json
{
  "asset": {
    "asset_id": "arc:photo:2026:eagle:abstract-001",
    "asset_digest": "sha256:a1b2c3..."
  },
  "source": {
    "source_type": "camera_capture",
    "source_ref": "Canon_EOS_R5_IMG_4521.CR3",
    "source_digest": "sha256:d4e5f6...",
    "captured_at": "2026-01-15T14:32:00Z"
  },
  "transform": {
    "engine": "darktable",
    "engine_version": "4.6.1",
    "transform_id": "raw_to_jpeg_srgb",
    "inputs_digest": "sha256:d4e5f6..."
  },
  "payload": {
    "facts": {
      "title": "Abstract Light Study #1",
      "creator": {
        "creator_id": "artist:eagle",
        "display_name": "Eagle"
      }
    },
    "rights": {
      "copyright_owner": {
        "owner_id": "artist:eagle"
      },
      "license_state": "cleared"
    }
  }
}
```

### Pattern 2: AI Generation
```json
{
  "asset": {
    "asset_id": "arc:gen:flux:portrait-042"
  },
  "source": {
    "source_type": "ai_inference",
    "source_ref": "prompt:elegant_portrait_natural_light.txt",
    "source_digest": "sha256:abc123..."
  },
  "transform": {
    "engine": "flux-pro",
    "engine_version": "1.1",
    "model": {
      "provider": "black-forest-labs",
      "model_id": "flux-1.1-pro",
      "weights_digest": "sha256:xyz789..."
    },
    "parameters": {
      "steps": 50,
      "guidance": 3.5,
      "seed": 42
    }
  },
  "payload": {
    "inferences": {
      "style": {
        "labels": ["portrait", "realistic", "natural-light"],
        "confidence": 0.94
      }
    },
    "rights": {
      "copyright_owner": {
        "owner_id": "user:123"
      },
      "license_state": "cleared"
    },
    "commercial": {
      "edition_type": "limited",
      "edition_size": 100
    }
  }
}
```

---

## Stability Guarantee

### Schema Freeze

The following are **immutable** in v1:
- Core object structure (asset, source, transform, payload, integrity)
- Required fields
- Enum values
- Validation patterns
- Field types

### Allowed Additions (without v2)
- New fields under `payload.inferences.*`
- New fields under `audit.*`

### Breaking Changes → v2
Any other modification requires:
- New schema ID (`arc-meta-v2`)
- New canonical hash
- Migration tooling
- Minimum 12-month parallel support

**This schema is a protocol, not a product. Treat the hash as constitutional law.**

---

## Verification

```bash
# Download canonical schema
curl -O https://arccodex.example/schemas/arc-meta-v1.c14n.json

# Verify hash
sha256sum arc-meta-v1.c14n.json

# Expected:
# 6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e
```

Any deviation = schema corruption or version mismatch.

---

## Why This Matters

### For Artists
- Provable ownership
- Portable rights across platforms
- Anti-fraud via cryptographic verification

### For Platforms
- Interoperable metadata
- Verifiable content authenticity
- Built-in rights management

### For Collectors/Institutions
- Auditable provenance
- Legal defensibility
- Future-proof archival

---

## Resources

- **Schema Files:**
  - `arc-meta-v1.json` (human-readable)
  - `arc-meta-v1.c14n.json` (canonical)
  - `arc-meta-v1.sha256` (hash verification)

- **Governance:**
  - `SCHEMA-GOVERNANCE.md` (rules & amendment process)
  - `VERSION-POLICY.md` (versioning & deprecation)

- **Implementation:**
  - Validator libraries: [Coming soon]
  - Example objects: [Coming soon]
  - Registry reference implementation: [Coming soon]

---

## License

**Schema License:** [To be determined — likely CC0 or Apache 2.0]
**Governance:** [To be established]

---

## Contact

**Questions?** [Contact information to be added]
**Issues?** [GitHub repository to be added]
**Security Concerns?** [Security contact to be added]

---

**Version:** `arc-meta-v1.0.0`
**Released:** 2026-01-31
**Status:** ACTIVE ✅
**Hash:** `sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e`

**This object will validate forever.**
