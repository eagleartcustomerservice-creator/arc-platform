# Marketplace Economy Contract (Instruments, Ledgers, Events)

Status: LOCKED (ECON-01)
Applies to: ARC Core marketplace + tokenization + fulfillment surfaces

This document locks the vocabulary and invariants needed to make the marketplace/economic layer buildable:

Define instruments -> define ledgers -> define events -> wire routes -> ship UI

## 1) Instruments (What Can Be Bought)

An instrument is the unit of purchase that can be settled, recorded, and audited.

Every instrument MUST have:
- A stable identifier (`instrument_ref`)
- A settlement concept ("what does it mean for this to be sold/granted/fulfilled?")
- A canonical event on success (e.g., `sale.settled`, `license.granted`, `print.fulfilled`)

### 1.1 Print Edition (Physical Fulfillment)

What it represents:
- A purchase of a physical print configuration derived from a `master_id`.

Minimum contract:
- `instrument_type`: `print_edition`
- `instrument_ref`: `print_edition:<master_id>:<print_spec_key>`
- `print_spec_key`: deterministic key derived from `{size, paper, finish, ...}` (canonicalized)

Settlement semantics:
- "Settled" means payment captured and an order exists.
- Fulfillment is tracked separately via status events; "fulfilled" is a later event.

Existing system anchors (current DB):
- `print_orders` + `print_queue` + `print_status_events`

### 1.2 Digital Edition (Tokenized Unit)

What it represents:
- A tokenized unit within an edition for a `master_id`.

Minimum contract:
- `instrument_type`: `digital_edition`
- `instrument_ref`: `digital_edition:<token_id>`

Settlement semantics:
- "Settled" means ownership transfer is recorded and any required settlement state is final.

Existing system anchors (current DB):
- `tokens` (unit state)
- `asset_ownership` (provenance history)

### 1.3 License (Scoped Rights Grant)

What it represents:
- A scoped grant of usage rights against a `master_id` (or `token_id` where applicable).

Minimum contract:
- `instrument_type`: `license`
- `instrument_ref`: `license:<license_id>`
- License scope MUST be explicit (no implied permissions). At minimum:
  - `use` (e.g., editorial, commercial, personal display)
  - `term` (start/end or duration)
  - `territory`
  - `exclusivity` (exclusive / non-exclusive)
  - `revocable` (boolean)

Settlement semantics:
- "Settled" means the grant is active and attributable to a grantee.

Existing system anchors (current DB):
- `licenses` (status gate exists; scope fields may evolve)

### 1.4 Ownership / Custodial Claim

What it represents:
- A claim about custody/ownership of the underlying work or master rights.

Minimum contract:
- `instrument_type`: `custody_claim`
- `instrument_ref`: `custody_claim:<master_id>:<owner_person_id>` (or a dedicated claim id if introduced)

Settlement semantics:
- "Settled" means custody/ownership state changed and was recorded.

Existing system anchors (current DB):
- `asset_ownership` (history)

## 2) Ledgers (Append-Only Economic Records)

Ledgers are append-only, audit-friendly records derived from events.

Ledger invariants:
- No in-place mutation. Corrections are new entries referencing a prior event/entry.
- Every ledger entry MUST reference an `event_id`.
- Ledger entries MUST be reproducible from event history (within defined tolerances).

### 2.1 Transaction Ledger

Purpose:
- Record consideration movement (sales, refunds, fees, fulfillment costs).

Minimum entry shape:
- `entry_id`
- `event_id`
- `instrument_ref`
- `kind` (sale, refund, fee, fulfillment_cost, adjustment)
- `amount_usd` (or `{ currency, amount }` if/when multi-currency is introduced)
- `occurred_at`
- `counterparty_ref` (buyer/seller/payment provider)

### 2.2 Royalty / Split Ledger

Purpose:
- Record accrual and distribution of royalties and revenue splits.

Minimum entry shape:
- `entry_id`
- `event_id`
- `instrument_ref`
- `payee_person_id`
- `basis` (gross, net)
- `amount_usd`
- `status` (accrued, paid)
- `occurred_at`

### 2.3 License Ledger

Purpose:
- Record grants, renewals, and revocations of licenses with scope snapshots.

Minimum entry shape:
- `entry_id`
- `event_id`
- `license_id`
- `instrument_ref`
- `grantee_ref`
- `scope_json` (canonical scope snapshot)
- `status` (active, revoked, expired)
- `occurred_at`

### 2.4 Value History Ledger

Purpose:
- Track valuation marks for `master_id` and `token_id` over time.

Minimum entry shape:
- `entry_id`
- `event_id`
- `subject_ref` (`master:<master_id>` or `token:<token_id>`)
- `value_usd`
- `source` (last_sale, appraisal, model_mark)
- `occurred_at`

## 3) Event Taxonomy (Canonical Domain Events)

Events are the authoritative, audit-grade statements of what happened.

Event invariants:
- Event type names are stable contracts.
- Events are immutable once recorded.
- Every event has an actor (or an explicit `system` actor identity).

### 3.1 Event Envelope (Minimum)

All events SHOULD conform to this envelope shape:
- `event_id`
- `type` (taxonomy key, e.g., `asset.certified`)
- `occurred_at`
- `actor_person_id`
- `object_type`
- `object_id`
- `payload_json` (canonical payload; schema evolves by event type)

Note: the existing `audit_events` table can serve as the event spine by storing:
- `reason_code` as `type`
- `action` as a coarse classification (create/update/transition/etc.)
- `before_snapshot_json`/`after_snapshot_json` as state deltas

### 3.2 MVP Taxonomy (Locked Vocabulary Candidate)

Asset lifecycle:
- `asset.captured`
- `asset.certified`
- `asset.activated`
- `asset.distributed`
- `asset.archived`

Token lifecycle:
- `token.minted`
- `token.reserved`

Marketplace:
- `listing.created`
- `sale.settled`

Licenses:
- `license.granted`

Economics:
- `royalty.distributed`

Fulfillment:
- `print.ordered`
- `print.shipped`
- `print.fulfilled`

## 4) Wiring Rules (Spec-First Execution)

When routes are wired:
- Route handlers MUST emit (or cause emission of) a domain event on success.
- Ledger entries MUST be derived from those events (directly or via a deterministic projection job).
- UI screens MUST be explainable as projections of instruments + events + ledgers.

## 5) Route -> Event -> Ledger Mapping (Existing Routes)

This section documents what existing routes MUST mean economically. Read-only endpoints are omitted.

Notes:
- "Ledger" entries may be immediate writes or deterministic projections (the invariant is that the ledger view is reproducible from events).
- Authorization is governed by `docs/CAPS.md`; this section describes only the economic meaning.

| Route | Required Event(s) On Success | Instrument(s) | Ledger(s) |
| --- | --- | --- | --- |
| `POST /ops/master-assets` | `asset.captured` | (n/a) | (n/a) |
| `PATCH /ops/master-assets/:master_id/certify` | `asset.certified` | (n/a) | (n/a) |
| `PATCH /ops/master-assets/:master_id/activate` | `asset.activated` | (n/a) | (n/a) |
| `PATCH /ops/master-assets/:master_id/distribute` | `asset.distributed` | (n/a) | (n/a) |
| `PATCH /ops/master-assets/:master_id/archive` | `asset.archived` | (n/a) | (n/a) |
| `POST /ops/tokens` | `token.minted` | `digital_edition` | value history (optional mark) |
| `PATCH /ops/tokens/:token_id/reserve` | `token.reserved` | `digital_edition` | transaction ledger (optional pre-auth hold) |
| `POST /ops/print-orders` | `print.ordered` | `print_edition` | transaction ledger (optional fulfillment cost) |
| `POST /lab/queue/:queue_id/mark-shipped` | `print.shipped` | `print_edition` | (n/a) |
| `POST /lab/queue/:queue_id/mark-delivered` | `print.fulfilled` | `print_edition` | (n/a) |
| `POST /marketplace/checkout/:id/complete` | `sale.settled` | `digital_edition` / `print_edition` / `license` | transaction ledger + royalty/split ledger + value history ledger |

## 6) Change Control (Critical)

Allowed without version bump:
- Adding a new instrument type (with a new `instrument_type` and documented settlement semantics)
- Adding a new event type (additive) and mapping it to a new route
- Adding a new ledger kind (additive) as long as existing entries remain reproducible

Breaking changes (require versioned update):
- Renaming/removing an instrument type, event type, or ledger kind
- Changing settlement semantics for an instrument without changing event types and documentation
- Changing a route's economic meaning (route -> event -> ledger mapping)

Forbidden changes:
- Silent behavior changes that alter economic meaning without updating this document
- Writing ledger entries that cannot be reproduced from event history (non-deterministic side effects)
