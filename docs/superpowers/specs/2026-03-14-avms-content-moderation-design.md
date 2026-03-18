# ARC Visual Moderation System (AVMS) Design

**Date:** 2026-03-14
**Scope:** Backend — content moderation + IP protection pipeline
**Depends on:** Existing upload path (`eagleCustomer.ts`)

## Objective

Build a 3-layer content moderation system that scans uploads for NSFW content, copyrighted logos/brands, and IP character similarity before publication. Real NSFW detection via external API, logo and character detection as stubs ready for YOLO/CLIP models.

## Architecture

```
Upload → Scan Gateway → [NSFW Detector, Logo Detector, Character Detector]
  → Confidence Scoring → Decision Engine
  → Auto-Approve / Auto-Block / Human Review Queue
  → Moderation Logs + Feedback Loop
```

## Data Model (migration `410_avms.sql`)

### `avms_scan_results`
Scan results per upload: nsfw_score, logo_score, character_score, detected_entities_json, perceptual_hash, decision (approved/blocked/pending_review/pending_scan), decision_reason, reviewer fields.

### `avms_moderation_queue`
Human review queue: priority (low/medium/high/critical), status (pending/in_review/resolved), moderator_decision (approve/reject/escalate).

### `avms_ip_reference`
Known IP entities: entity_name, entity_type (character/logo/brand), rights_holder, embedding_vector (JSON for future CLIP/FAISS).

### `avms_dmca_complaints`
DMCA takedown tracking: complainant info, asset reference, status (received/investigating/upheld/dismissed).

Seed: ~10 IP reference entries (Disney, Marvel, Nike, Apple, Pokemon, Star Wars, McDonald's, DC Comics, Nintendo, Lucasfilm).

## Services (8 total, in `src/services/avms/`)

1. **nsfwDetector** — Real HTTP call to external moderation API (`AVMS_NSFW_API_URL`), stub fallback
2. **logoDetector** — Stub for YOLOv8 integration
3. **characterDetector** — Stub for CLIP+FAISS integration
4. **scanGateway** — Orchestrates all 3 detectors, stores scan results
5. **moderationDecisionEngine** — Threshold logic: NSFW>0.70 block, logo>0.85 block, character>0.80 review
6. **moderationQueueService** — Human review workflow with state machine
7. **dmcaService** — DMCA complaint filing, investigation, resolution
8. **moderationFeedbackService** — Logs decisions for model retraining, accuracy metrics

## Testing (~25 tests → 280 total)

6 test files covering scan gateway, decision engine, review queue, DMCA, feedback, NSFW detector.
