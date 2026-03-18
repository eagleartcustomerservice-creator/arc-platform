# Phase 4: Full Marketplace Engine (Revenue Interface)

Status: LOCKED (MKT-ENG-01)
Applies to: public discovery/search, cart, checkout sessions, orders, and their persistence contract

Outcome:
- Public discovery/search exists.
- Carts and checkout sessions exist (guest-first, conversion friendly).
- Orders are created on settlement, with immutable item snapshots.

Process chain (locked):
Search/discover
  -> add to cart
    -> create checkout session
      -> payment processing
        -> marketplace order confirmation

Normative references:
- Build spine: `docs/SPINE.md`
- Settlement + custody posture: `docs/MARKETPLACE-TOKENS.md`
- Economic contract (instruments/ledgers/events): `docs/ECONOMY.md`
- Capabilities + authz: `docs/CAPS.md`

## 1) Public vs. Protected Surface

Public (no auth required):
- search + discovery read endpoints

Guest-first (no wallet required; auth optional):
- cart creation and management MAY be anonymous via `session_id`
- checkout session creation MAY be anonymous (email required)

Orders:
- Order confirmation is returned at settlement time.
- Order retrieval MUST NOT leak other users' orders. Allowed patterns:
  - authenticated buyer access, OR
  - opaque order identifier that is unguessable + scoped to session (explicitly documented)

## 2) Persistence Contract (SQLite Tables)

This phase is "real" only if these tables exist via migrations (no magic DB state).

Search index (FTS5):
- `asset_search` (FTS5)

Cart + checkout:
- `carts`
- `cart_items`
- `checkout_sessions`
- `marketplace_orders`

Token market primitives (used by marketplace settlement):
- `token_listings`
- `token_transfers` (append-only)
- `token_price_history` (append-only)
- `collector_wishlists` (optional)

## 3) Search & Discovery Contract

### 3.1 Indexing Invariant

The search index is a projection of source-of-truth records:
- `master_assets` (title, certification)
- `people` (creator display name)
- `asset_metadata` (keywords/description) when present

Index updates MUST be deterministic:
- Index rebuild must produce the same rows given the same DB state.
- An explicit `reindex` operation is allowed.

### 3.2 Query Contract

Search MUST support:
- full text query
- filters: creator, price range, edition type, tier, certified-only
- pagination + stable sort modes

## 4) Cart Contract

Cart invariants:
- A cart is identified by `cart_id`.
- A cart belongs to either:
  - `person_id` (authenticated), OR
  - `session_id` (guest), OR
  - both (if the guest later authenticates)

Cart item invariants:
- Cart items are append/remove operations; cart totals are computed from item snapshot data.
- Adding the same token twice is forbidden (quantity is 1 for digital editions).

Expiration:
- Carts MUST have an `expires_at`. Expired carts are not valid for checkout.

## 5) Checkout Session Contract

Checkout session invariants:
- A checkout session snapshots:
  - cart identity
  - buyer identity (optional)
  - contact email (required)
  - shipping/billing addresses (optional depending on item types)
  - computed totals
- Checkout session status is explicit:
  - `pending` -> `payment_processing` -> (`completed` | `failed` | `cancelled`)

Totals:
- `total_usd`, `tax_usd`, `shipping_usd` are explicit fields.
- Settlement must not depend on recomputing totals later (no drift).

## 6) Order Confirmation Contract

Order invariants:
- Orders are created only on settlement.
- Orders contain an immutable item snapshot (`items_json`).
- Repeated settlement calls for the same checkout session are idempotent:
  - return the existing order (no duplicate transfers, no duplicate ledger entries).

Settlement effects:
- Token ownership transfers and ledger entries are governed by `docs/MARKETPLACE-TOKENS.md` and `docs/ECONOMY.md`.

## 7) Completion Gates (Buildable / Auditable)

Phase 4 is complete only when:
- Search results are reproducible from DB state.
- Cart/checkout/order persistence is migration-backed and deterministic.
- Order confirmation is immutable (items snapshot) and idempotent.
- The system can be tested via inject gates (no port binding required).

