# Phase 5: Economic Engine (Money Truth Layer)

Status: LOCKED (ECON-ENG-01)
Applies to: royalties, splits, platform fees, payouts, earnings summaries, reporting/analytics

Outcome:
- Royalties, splits, and fees are computed deterministically.
- The transactions ledger is the source of monetary truth (append-only).
- Payout initiation is downstream of ledger truth (Stripe Connect), never a prerequisite.
- Earnings summaries and reporting are reproducible from ledger history.

Process chain (locked):
Order confirmed
  -> compute splits (gross/net)
    -> write transactions ledger
      -> initiate payouts (Stripe Connect)
        -> earnings summaries + reporting

Normative references:
- Build spine: `docs/SPINE.md`
- Economy contract (instruments/ledgers/events): `docs/ECONOMY.md`
- Marketplace settlement + custody posture: `docs/MARKETPLACE-TOKENS.md`
- Capability + authz: `docs/CAPS.md`

## 1) Source of Truth (Non-Negotiable)

The authoritative record of money movement is the database ledger:
- `financial_transactions` (append-only)

Everything else is derived/projection:
- earnings summaries (`artist_earnings`)
- payout state (`stripe_connect_accounts`, external references)
- reporting exports

No feature may bypass the ledger.

## 2) Persistence Contract (SQLite Tables)

This phase is "real" only if these tables exist via migrations (no magic DB state):
- `revenue_splits`
- `financial_transactions`
- `artist_earnings`
- `stripe_connect_accounts`
- `platform_config`

## 3) Split Model (Gross/Net)

### 3.1 Split Types (Vocabulary)

`revenue_splits.split_type` is the canonical split taxonomy:
- `primary_sale`
- `secondary_sale`
- `print_sale`
- `license_fee`

### 3.2 Basis (Gross vs Net)

`revenue_splits.split_basis`:
- `gross`: split is computed on gross consideration
- `net`: split is computed on net consideration after platform fee (and other explicitly defined deductions)

Rule:
- Net basis must be fully defined (which deductions apply) before it is used in production payouts.

## 4) Transactions Ledger (Append-Only)

### 4.1 Transaction Types (Vocabulary)

`financial_transactions.transaction_type` is the canonical ledger taxonomy:
- `sale` (seller proceeds)
- `royalty` (artist royalty on secondary sale)
- `platform_fee`
- `payout`
- `refund`
- `adjustment`

### 4.2 Status Semantics (Deterministic)

`financial_transactions.status`:
- `pending`: owed but not yet paid out (or awaiting external settlement)
- `completed`: paid/settled and final
- `failed`: payout attempt failed; requires explicit remediation
- `reversed`: explicitly reversed with corresponding compensating entries

Hard rule:
- No in-place mutation of amounts. Corrections are compensating entries.

### 4.3 Idempotency (No Double-Spend)

Economic side effects must be idempotent.

At minimum:
- A single checkout settlement produces exactly one set of ledger entries.
- Re-running settlement returns the same order and does not create duplicates.

Recommended enforcement (schema-level when promoted):
- unique constraints on `(transaction_type, related_order_id, related_transfer_id, to_person_id, amount_usd)`
- OR a single "economic_event_id" that all derived transactions reference (preferred long-term).

## 5) Platform Fees + Royalties (Default Policy)

Default policy inputs live in `platform_config`:
- `platform_fee_percentage`
- `artist_royalty_percentage`
- `payout_minimum_usd`
- `payout_schedule`
- `stripe_enabled`

Rules:
- Platform fee is recorded as a `platform_fee` transaction.
- Artist royalty is recorded as a `royalty` transaction only for secondary sales
  (seller != creator).
- Seller proceeds are recorded as a `sale` transaction.

Custom `revenue_splits` are additive on top of defaults and must be explicit.

## 6) Payouts (Stripe Connect Downstream)

### 6.1 Stripe Connect Accounts

`stripe_connect_accounts` stores onboarding state:
- onboarding completion
- payouts/charges enabled flags
- capability/requirements JSON snapshots

### 6.2 Payout Initiation Rule

Payout initiation MUST be downstream of ledger truth:
- Ledger entries are recorded first.
- Payout job/flow reads pending balances and initiates Stripe transfers.

If Stripe is disabled (`stripe_enabled=false`):
- payouts may be created with manual references
- ledger truth remains authoritative

### 6.3 Minimum Payout Threshold

The platform must enforce:
- `payout_minimum_usd` threshold for automated payouts

## 7) Earnings Summaries + Reporting

`artist_earnings` is a reproducible projection from `financial_transactions`.

Rules:
- Earnings are computed over a closed period `[period_start, period_end)`.
- Summaries do not invent money; they only aggregate ledger entries.
- If the ledger changes via compensating entries, summaries must be recomputed (or a new summary period created).

## 8) Completion Gates (Institutional-Grade)

Phase 5 is complete only when:
- Ledger writes are append-only and idempotent.
- Split computation is deterministic for a given settlement snapshot.
- Payout initiation never precedes ledger truth.
- Reporting/earnings are reproducible from the ledger.
- Inject gates prove:
  - settlement produces expected ledger entries once
  - rerun settlement produces no duplicates
  - secondary sale triggers royalty entry; primary sale does not
  - payout threshold is enforced deterministically

