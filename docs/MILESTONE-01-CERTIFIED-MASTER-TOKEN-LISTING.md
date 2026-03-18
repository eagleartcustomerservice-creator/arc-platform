# Milestone 01: Certified Master + Token Listing (DB-Only) + Manual Checkout Stub

Status: LOCKED (MS-01)
Purpose: fastest path to something sellable without faking trust

This milestone produces a legitimate funnel:
- certified master (Layer 1)
- minimal structured metadata + ARC-META export (Layer 2)
- token minted with tier + deterministic pricing output (Phase 2.5)
- listing created + public browse (Phase 3/4 subset)
- checkout/settlement is DB-truth (manual payment stub acceptable)

Normative references:
- Build spine: `docs/SPINE.md`
- Layer 1: `docs/OPTICAL-CAPTURE.md`
- Layer 2: `docs/ARC-META.md`
- Token tiers: `docs/TOKEN-TIERS.md`
- Settlement posture: `docs/MARKETPLACE-TOKENS.md`
- Marketplace engine: `docs/MARKETPLACE-ENGINE.md`
- Economic engine: `docs/ECONOMIC-ENGINE.md`

## Success Criteria (Exit Conditions)

End-to-end, in a fresh clone, with inject gates:

1) Master certified
- A capture session exists, files are uploaded + hash-verified, QC passed, session approved.
- Certification is blocked unless CAPTURE-01 prerequisites are satisfied.

2) ARC-META export exists and verifies
- `POST /ops/arc-meta/:master_id/generate` produces schema-valid output.
- Digest verification fails on tamper.

3) Token minted + tiered pricing is reproducible
- `POST /ops/tokens` with tier fields results in deterministic pricing output via `/ops/tokens/:id/pricing`.

4) Listing exists and can be browsed publicly
- A listing can be created for a minted token (DB truth).
- Public browse endpoint returns listed tokens (no auth required) with stable filters.

5) Manual checkout stub confirms the spine
- A checkout session can be created and settled with a manual payment reference
  (no blockchain, no Stripe dependency).
- Settlement produces:
  - immutable order snapshot
  - token transfer record
  - ledger entries (platform fee/sale/royalty where applicable)

## Implementation Checklist (In Order)

### A) Layer 1: Capture -> QC -> Approve -> Certify

- Capture session create/upload/qc/approve endpoints are complete and gated.
- Certification enforces CAPTURE-01 prerequisites (approved session + QC + at least one file).

### B) Layer 2: Metadata + Provenance + ARC-META

- Migrations exist for `asset_metadata`, `provenance_events`, `arc_meta_documents`.
- ARC-META generation uses the locked canonicalization/digest semantics.

### C) Phase 2.5: Tiers + Deterministic Pricing + Utilities (read-only exposure)

- Tier fields exist on tokens (`OE-D|LE-D|ME-D`).
- Pricing uses only canonical inputs (config + transfers + as_of).
- Utility endpoints are centralized; unlock ledger is idempotent.

### D) Listing + Public Browse (DB-only)

- Listing creation endpoint (protected) writes `token_listings` (status=active).
- Public browse endpoint returns listed tokens with curated fields and stable paging.
- Search may remain FTS5-based; listing filter is explicit.

### E) Manual Checkout Stub (DB-truth settlement)

- Checkout session can be created and settled with `payment_intent_id` as a manual reference.
- Settlement is idempotent and produces order + transfer + ledger truth.

## “Don’t Ship” Disqualifiers

- Any chain write is required for checkout or settlement.
- Any price is computed from hidden inputs (time/randomness/external API without explicit `as_of`).
- Any entitlement check is implemented ad hoc inside a route handler.
- Any file hash is derived from path/filename instead of bytes.

