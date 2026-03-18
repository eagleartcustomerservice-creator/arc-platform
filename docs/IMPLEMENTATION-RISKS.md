# Top Implementation Risks (and Mitigations)

Status: LOCKED (RISK-01)
Applies to: ARC Core implementation sequencing and guardrails

This document freezes the highest-leverage risks and the mitigations that keep ARC buildable, auditable, and payout-safe.

## 1) Blockchain-First Temptation

Risk:
- Treating chain state as settlement truth introduces non-determinism, outages, and irreversible mistakes.

Mitigation (locked):
- Database settlement first, always.
- Chain mint/assign is optional, async, and non-authoritative.

Controls:
- Enforced by `docs/MARKETPLACE-TOKENS.md` (MKT-01) and `docs/SPINE.md` (SPINE-01).
- Gate requirement: settlement must succeed even if chain attestation is disabled/failing.

## 2) File Storage Integrity Drift

Risk:
- Trusting filenames, paths, or metadata instead of bytes allows silent corruption and breaks provenance.

Mitigation (locked):
- Hash on upload, store `content_hash_*`, verify after write; never trust filenames.

Controls:
- Enforced by `docs/OPTICAL-CAPTURE.md` (CAPTURE-01).
- Implementation anchor: `src/services/fileStorage.ts` content-addressed storage + post-write verification.
- Gate requirement: tamper any stored file bytes -> integrity check fails deterministically.

## 3) Pricing Engine Non-Determinism

Risk:
- Pricing that depends on hidden state (time, randomness, external APIs) becomes un-auditable and cannot be reproduced.

Mitigation (locked):
- Version pricing inputs/config; recompute from stored facts.
- Snapshot settlement price into an immutable record.

Controls:
- Enforced by `docs/TOKEN-TIERS.md` (TIER-01).
- Implementation anchors:
  - `token_scarcity_config` (tier parameters)
  - `token_transfers` (demand inputs)
  - `token_price_history` + `marketplace_orders.items_json` (settlement snapshots)
- Gate requirement: same inputs + `as_of` -> same output.

## 4) Entitlement Sprawl

Risk:
- Utility enforcement scattered across routes creates bypasses and inconsistent UX.

Mitigation (locked):
- Centralize entitlement calculation/enforcement in one service/middleware.
- Rewards/unlocks are ledgered (append-only), idempotent.

Controls:
- Enforced by `docs/TOKEN-TIERS.md` (TIER-01).
- Implementation anchor: `src/services/holderRewards.ts` (unlock computation + `holder_rewards` ledger).
- Gate requirement: no route hardcodes tier/grant logic; unlocks cannot double-grant.

## 5) Payout Compliance Surprises

Risk:
- KYC/AML, payout enablement, and account capability constraints can block payouts late and retroactively.

Mitigation (locked):
- Stripe Connect + onboarding posture early, not late.
- Payout initiation is downstream of ledger truth.

Controls:
- Enforced by `docs/ECONOMIC-ENGINE.md` (ECON-ENG-01).
- Persistence anchors: `stripe_connect_accounts`, `platform_config`, `financial_transactions`, `artist_earnings`.
- Gate requirement: settlement never requires Stripe; payouts can be disabled without breaking ledger truth.

## 6) Search Relevance Disappointment

Risk:
- Search that feels random or missing key fields kills marketplace conversion.

Mitigation (locked):
- Start with SQLite FTS5 + curated fields; graduate later to a dedicated search service.
- Keep indexing deterministic and rebuildable.

Controls:
- Enforced by `docs/MARKETPLACE-ENGINE.md` (MKT-ENG-01).
- Implementation anchor: `src/services/search.ts` + `asset_search` FTS5 table.
- Gate requirement: reindex produces consistent results given the same DB state.

