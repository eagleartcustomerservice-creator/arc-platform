# ARC Build Spine (Non-Negotiable Process Chain)

Status: LOCKED (SPINE-01)
Applies to: ARC Core kernel + server + marketplace/economic layer build order

This document defines the mandatory build order for ARC. The intent is to preserve:
- determinism
- auditability
- payout integrity

If a feature violates this build order, it is a correctness defect (even if it "works").

## The Spine (Correct Build Order)

Event Spine
  -> Instruments (assets / tokens / listings)
    -> Settlement (orders / fulfillment)
      -> Ledgers (royalties / splits / fees / value history)
        -> Payments & Payouts (Stripe + Connect)
          -> Marketplace UX (search / cart / checkout)
            -> Optional Chain Attestations (async, non-blocking)

Notes:
- "Event Spine" is the only source of truth for "what happened".
- Everything economic (ledgers/payouts) is a deterministic projection of events.
- UX is never the source of truth. UX is a view of instruments + events + ledgers.

## Normative References (Authoritative)

- Capability enforcement: `docs/CAPS.md`
- Layer 1 optical capture contract: `docs/OPTICAL-CAPTURE.md`
- Layer 2 metadata + ARC-META contract: `docs/ARC-META.md`
- Phase 2.5 token tiers + utility overlays contract: `docs/TOKEN-TIERS.md`
- Phase 3 marketplace-ready tokens + optional blockchain contract: `docs/MARKETPLACE-TOKENS.md`
- Phase 4 marketplace engine (search/cart/checkout/orders): `docs/MARKETPLACE-ENGINE.md`
- Phase 5 economic engine (fees/splits/royalties/payouts): `docs/ECONOMIC-ENGINE.md`
- Phase 6 AI automation with human gates: `docs/AI-AUTOMATION.md`
- Marketplace economy contract (instruments, ledgers, events): `docs/ECONOMY.md`
- Security boundary and threat assumptions:
  - `docs/SECURITY-MODEL.md`
  - `docs/THREAT-MODEL.md`
  - `docs/KEY-MANAGEMENT.md`

## Operational References

- Implementation risks + mitigations: `docs/IMPLEMENTATION-RISKS.md`
- Milestone 01 (first sellable funnel): `docs/MILESTONE-01-CERTIFIED-MASTER-TOKEN-LISTING.md`

## Design Guardrails

- No "side effects first" flows:
  - Payments MUST NOT be the first write. Settlement is recorded via events, then projected.
- No silent state changes:
  - Any state mutation MUST emit a domain event with a stable taxonomy key.
- No payout logic in route handlers:
  - Route handlers emit events; payout logic consumes ledgers derived from those events.
- Chain attestations are optional and async:
  - They must not block settlement or ledger correctness.
