# ARC Core ML Integration Schematic

> **Status:** Design note — no mechanical build yet.
> **Principle:** ML suggests; ARC policy enforces. Models don't "decide." They recommend. The system remains deterministic and auditable.

---

## Core Insertion Model (Control-Plane Safe)

```
[Event] -> [Feature Builder] -> [Model] -> [Recommendation] -> [Policy Gate] -> [State Change?]
```

ARC Core is the control plane: it already has state, entities, events, and policy. ML becomes a **decision service** that writes **recommendations (not truth)** back into records, and the policy/state machine decides whether they become final.

---

## Deployment Architecture (Clean Boundary)

ML lives as a **separate service** with strict interfaces so it can evolve without destabilizing ARC Core / provider operations.

```
                              +----------------------+
ARC Core Events  ----------->|    Feature Store      |
                              |   (DB views + ETL)    |
                              +----------+-----------+
                                         |
                                         v
                              +----------------------+
                              |  ML Inference API    |
                              |    (stateless)        |
                              +----------+-----------+
                                         |
                                         v
                              +----------------------+
                              | Recommendations Table |
                              | + confidence + audit  |
                              +----------+-----------+
                                         |
                                         v
                              +----------------------+
                              | Policy / State Machine|
                              | (accept/reject/apply) |
                              +----------------------+
```

---

## ARC Core Platform ML Modules

### 1. Metadata Automation (fastest platform win)

- **Auto-tagging / classification:** style, medium, subject, genre, era, color palette, aspect ratio
- **Entity extraction:** artist name, location, exhibition history from stored text
- **Similarity search / dedupe:** detect near-duplicates, re-uploads, same master asset variants

**Operational impact:** Less manual metadata labor, more consistent discovery, cleaner catalog, better search.

```
Ingest Master Asset
 -> Extract visual + text features
 -> Predict tags / taxonomy nodes
 -> Confidence scoring
 -> Human review only when confidence < threshold
 -> Commit to ARC-META fields + audit trail
```

### 2. Trust / Compliance Scoring (platform risk control)

- Detect suspicious behavior: unusual upload patterns, fake artist accounts, marketplace manipulation
- Provenance anomaly detection: mismatched fingerprints, inconsistent capture/device signatures, metadata drift

```
User + Asset events
 -> anomaly features (velocity, mismatch, repetition)
 -> risk model score
 -> policy gate: auto-hold / manual review / allow
 -> log decision for audit
```

### 3. Marketplace Ranking & Recommendations (revenue multiplier)

- "People like you also viewed" but for art: improves conversion without discounting
- Personalized home feed, related works, "complete the collection" logic

```
Browse + purchase events
 -> session embeddings
 -> candidate generation (similarity + popularity)
 -> re-rank model (conversion likelihood)
 -> serve feed + track uplift
```

### 4. Pricing Intelligence (data-dependent)

- Suggest price bands based on: edition size, artist velocity, comparable works, demand, print sizes
- Protect from underpricing and random pricing

```
Work attributes + market signals
 -> price band model (not exact price)
 -> policy constraints (min margin, brand floors)
 -> recommend tier packages
```

> If meaningful transaction volume doesn't exist yet, pricing ML should be **rules first, ML later**.

---

## EFA Print Provider ML Modules (Factory Side)

Manufacturing optimization layer. Biggest wins: quality control and production planning.

```
[Order + File + Printer Telemetry] -> [QC/Planner Models] -> [Job Ticket Decisions] -> [Operator UI]
```

### 1. Preflight Risk Scoring (stop bad prints before they happen)

Predict likelihood of:
- Banding risk, clipping risk, low-res risk, sharpening halos, gamut issues
- Wrong paper/profile pairing

```
Inbound file + job ticket
 -> extract image quality features
 -> predict per-defect risk scores
 -> flag high-risk jobs for operator review
 -> auto-approve low-risk jobs
```

---

## Integration Points with Existing ARC Core

| ML Module | Reads From | Writes To | Policy Gate |
|-----------|-----------|-----------|-------------|
| Metadata automation | `master_assets`, media files | `asset_metadata` (type: ai) | Confidence threshold -> human review queue |
| Trust scoring | `audit_events`, `domain_events`, `people` | Recommendations table | Risk score -> auto-hold / allow |
| Marketplace ranking | `tokens`, `marketplace_orders`, browse events | Personalization cache | Served as suggestions only |
| Pricing intelligence | `tokens`, `token_price_history`, market signals | Price band recommendations | Policy constraints (min margin, brand floors) |
| Preflight QC | `print_fulfillment_queue`, job files | QC scores on job ticket | Risk threshold -> operator review / auto-approve |

---

## Key Design Constraints

1. **ML is advisory only** — never mutates state directly
2. **All recommendations carry confidence scores** — enables threshold-based policy
3. **Full audit trail** — every ML decision logged with model version, input hash, output, confidence
4. **Stateless inference** — ML API has no side effects; Feature Store handles state
5. **Graceful degradation** — if ML service is down, platform continues with manual workflows
6. **Existing schema supports this** — `asset_metadata.source` already accepts `'ai'`, `confidence` field exists
