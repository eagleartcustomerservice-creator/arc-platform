# Phase 2.5: Token Tiers + Utility Overlays (Economic Productization)

Status: LOCKED (TIER-01)
Applies to: token tier fields, deterministic pricing, utility entitlements, time-based unlocks, rewards tracking

Outcome:
- A token becomes a programmable financial instrument (not just a record).
- Pricing is reproducible from a defined input set.
- Utility entitlement enforcement is centralized (one rule set).
- Unlocks are deterministic and auditable (ledgered).

Process chain:
Mint token with tier
  -> compute scarcity + demand price
    -> enforce utility entitlements
      -> unlock time-based privileges
        -> notify holders + record rewards

## 1) Token Tier Vocabulary (Locked)

Tier codes:
- `OE-D` (Open Edition - Digital)
- `LE-D` (Limited Edition - Digital)
- `ME-D` (Master Edition - Digital)

Tier is economic productization. It is not an authorization primitive.

## 2) Deterministic Pricing Contract

Pricing must be reproducible (same inputs -> same output).

### 2.1 Canonical Input Set

The pricing function MUST use only:
- token fields:
  - `tier`
  - `edition_type`, `edition_size`
  - `base_price_usd` (fallback to `price_usd` only for back-compat)
- scarcity configuration:
  - `token_scarcity_config` row for tier
- demand inputs derived from append-only history:
  - `token_transfers` (e.g., sale velocity over a fixed window)

No hidden inputs:
- no runtime randomness
- no "current time" dependence unless `as_of` is an explicit parameter
- no external APIs in the price calculation path

### 2.2 Pricing Function Signature (Normative)

`price_usd = f(token, scarcity_config, demand_inputs, as_of)`

Where:
- `as_of` is the reference timestamp used for any windowed calculations (e.g., "sales in last 7 days").
- Rounding is deterministic: round to 2 decimals at the end.

### 2.3 Display vs. Settlement (Hard Rule)

Dynamic pricing may change over time; settlement must not.

- "Display price" may be computed on-demand using `as_of=now`.
- "Settlement price" MUST be snapshotted into an immutable record at checkout/settlement time
  (e.g., `token_price_history` and/or order item snapshot JSON).

## 3) Scarcity + Demand Configuration

### 3.1 `token_scarcity_config` (Tier Config)

This is the only source of tier pricing curve parameters.

Fields:
- `tier` (OE-D|LE-D|ME-D)
- `base_multiplier`
- `elasticity_factor`
- `demand_curve_type` (linear|exponential|logarithmic)

Invariants:
- exactly one active row per tier (enforced via unique index)
- additive changes only; curve meaning changes require versioned update

## 4) Utility Overlays (Entitlements)

Utilities are entitlements granted to holders based on tier and time held.

Hard rule:
- Enforcement must not be scattered across routes.
- A single service MUST compute entitlements for a token and answer:
  - "what is unlocked now?"
  - "what is locked and when does it unlock?"

### 4.1 `token_utility_grants` (Tier -> Grants)

Grants define what exists, independent of any individual holder:
- `tier`
- `utility_type` (access|viewing|licensing)
- `privilege_level` (string identifier)
- `time_unlock_days` (0 = immediate)

### 4.2 Unlock Calculation (Deterministic)

Inputs:
- `tokens.holder_since` (timestamp)
- `tokens.owner_person_id`
- `token_utility_grants` for `tokens.tier`

Derived:
- `days_held = floor((as_of - holder_since) / 86400s)`
- `unlocked_grants = grants where time_unlock_days <= days_held`

### 4.3 Rewards Ledger (`holder_rewards`)

Purpose:
- append-only record used for:
  - notifications ("something new unlocked")
  - audit trail ("this holder received this entitlement at this time")

Invariants:
- idempotent unlocks:
  - there must never be duplicate unlocks for the same `(token_id, person_id, privilege_level)`
- reward records are immutable once written

## 5) API Surface (MVP)

Pricing:
- `GET /ops/tokens/:token_id/pricing`
  - returns the computed display pricing factors + current price

Utilities:
- `GET /ops/tokens/:token_id/utility`
  - returns current + locked utilities, and `daysHeld`

Unlock processing:
- `POST /ops/tokens/:token_id/check-rewards`
  - computes unlocks and records new rewards
  - returns newly unlocked grants (may be empty)

Holder view:
- `GET /ops/people/:person_id/rewards`
  - returns rewards ledger rows

## 6) Build Gates (Complexity Monster Guardrail)

Phase 2.5 is complete only when:
- Pricing output is reproducible given an explicit `as_of`.
- Entitlement enforcement is centralized (no route checks tier/grants ad hoc).
- Unlocks are idempotent (no duplicate rewards for same grant).
- A deterministic gate suite proves:
  - price computation does not use hidden inputs
  - utilities computed match grants + days_held
  - reward unlocks create ledger rows exactly once

