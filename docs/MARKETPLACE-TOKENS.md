# Phase 3: Marketplace-Ready Tokens + Optional Blockchain (Buildable Contract)

Status: LOCKED (MKT-01)
Applies to: listings, purchases, settlement, transfers, custody posture, optional chain attestations

Outcome:
- Tokens can be listed, sold, transferred, and audited.
- Blockchain adds portability without controlling settlement.

Process chain (locked):
Purchase (DB truth)
  -> settle (ledger entries)
    -> mint/assign NFT (optional async job)
      -> optional claim to self-custody (wallet connect)

## 1) Non-Negotiable Decisions (Locked)

1) Platform-custodial by default
- Default custody is managed by the platform (conversion and UX win).
- A collector does not need a wallet to purchase.

2) Self-custody is an explicit claim flow
- A collector may claim a purchased token to self-custody after purchase.
- Claim is opt-in and auditable.

3) NFTs are optional attestations
- NFTs/chain writes MUST NOT be a checkout dependency.
- Chain failure MUST NOT block settlement, ledgers, or payouts.
- Chain writes are async, retriable, and non-authoritative.

## 2) Source of Truth (Settlement Spine)

The authoritative truth for ownership and settlement is the database:
- `marketplace_orders` (order snapshot + buyer + total)
- `token_transfers` (append-only ownership history)
- `financial_transactions` (append-only ledger entries; royalties/fees/splits)

Blockchain state is a derived export only.

## 3) Deterministic Settlement Contract

### 3.1 Settlement Must Be Idempotent

Settlement for a checkout session MUST be idempotent:
- repeated settlement requests for the same `checkout_session_id` return the same `order_id`
- no duplicate token transfers, no duplicate ledger entries

### 3.2 Price Snapshot (Display vs Settlement)

- Display price may be computed dynamically.
- Settlement price MUST be snapshotted as immutable data at the moment of settlement:
  - order item snapshot in `marketplace_orders.items_json`
  - optional `token_price_history` entry of type `sold`

### 3.3 Transfer Recording (Append-Only)

Every ownership change MUST produce a `token_transfers` row:
- `transfer_type` in: `mint|sale|gift|burn|claim`
- `transaction_ref` stores payment provider reference OR chain tx hash (when applicable)

## 4) Listings Contract

Listings represent "available for sale" in the marketplace.

Authoritative representation:
- `token_listings` row with `status=active`

Rule:
- A token MUST NOT be purchasable unless it is listed (active listing) or the system explicitly documents
  an "implicit listing" rule for minted tokens.

This document prefers explicit listings to avoid accidental sale exposure.

## 5) Custody Model

### 5.1 Default Custody

Default:
- token is held in platform custody on behalf of the buyer
- `tokens.owner_person_id` is authoritative for the holder identity

### 5.2 Self-Custody Claim (Post-Purchase)

Claim is a separate flow from checkout.

Claim invariants:
- must be explicitly initiated by the holder
- must be auditable and replay-safe
- must not change past settlement facts

When a claim succeeds:
- record a `token_transfers` row with `transfer_type='claim'`
- record the external reference (chain tx hash) in `transaction_ref`
- record custody linkage (wallet address / chain id) in an append-only way (implementation-specific)

## 6) Optional Chain Attestations (Async, Non-Blocking)

Chain attestation is an asynchronous job that may mint or assign an NFT representing an attestation of:
- the settled order snapshot, and/or
- the token transfer history up to a point-in-time, and/or
- an ARC-META digest binding the asset to the token

Hard rules:
- attestation MUST reference a deterministic digest from DB truth
- attestation failure MUST NOT affect settlement status
- attestation must be retriable without creating conflicting truth (idempotent job key)

## 7) Event Taxonomy (Minimum)

These economic events MUST exist (as `audit_events` or an event spine table):
- `listing.created`
- `sale.settled`
- `token.transferred`
- `token.claimed` (self-custody)
- `chain.attested` (optional, derived)

Events are the bridge between "what happened" and deterministic ledger projections.

## 8) Completion Gates (No "Complexity Monster")

Phase 3 is complete only when:
- Settlement is idempotent and append-only.
- Ownership changes are reproducible from `token_transfers`.
- Ledger correctness is reproducible from events (no hidden side effects).
- Chain attestations are optional and do not gate settlement.

