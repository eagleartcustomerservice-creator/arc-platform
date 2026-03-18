# ARC Capability Taxonomy & Enforcement Contract
Status: LOCKED (CAP-02)
Applies to: ARC Core Server, Kernel Boundary, AuthZ Guards

## 1. Purpose
Capabilities ("caps") are the authoritative authorization primitive in ARC.
- Caps determine what an actor can do.
- Roles are optional telemetry only (observability, analytics, UI hints).
- All authorization decisions MUST be based on caps.
- Tokens without valid caps are invalid.

This document freezes:
- Capability naming
- Issuance semantics
- Verification semantics
- Route → capability mappings
- Change control rules

Any deviation from this document is a security defect.

## 2. Canonical Capability Format

### 2.1 Naming Schema (LOCKED)
`cap:<domain>.<resource>.<verb>`

Rules:
- Lowercase only
- Dot-separated
- ASCII only
- No whitespace
- No wildcards

Examples:
- `cap:ops.master_assets.read`
- `cap:ops.tokens.create`
- `cap:ops.print_orders.update`

### 2.2 Allowed Verbs (FINITE SET)
Only the following verbs are permitted:
`read | create | update | delete | admin`

Rules:
- No synonyms (write/modify/etc. are forbidden)
- `admin` implies elevated non-CRUD authority and must be used sparingly
- If a new verb is needed, this document must be versioned

### 2.3 What Caps Must NOT Contain
Caps must never encode:
- Human roles (admin, staff, operator, etc.)
- Organizational structure
- Environment names
- UI concepts

Those belong in roles (telemetry) or external policy layers — not in caps.

## 3. Token Semantics (CAP-02)

### 3.1 Authoritative Fields
Access tokens MUST contain:
```
{
  "sub": "<actor_person_id>",
  "caps": ["cap:ops.master_assets.read", "..."],
  "exp": 1234567890
}
```

### 3.2 Optional / Non-Authoritative Fields
These fields are allowed but never used for authz:
```
{
  "roles": ["operator", "staff"],
  "tier": "emerging",
  "email": "user@example.com"
}
```

Important: presence or absence of roles has zero effect on authorization.

### 3.3 Verification Rules (STRICT)
`verifyAccessToken` MUST reject the token if any of the following are true:
- `caps` is missing
- `caps` is not an array
- `caps` is empty
- Any cap is not a non-empty string
- Any cap is not defined in this document
- `exp` is missing or invalid

Failure mode: `401 INVALID_TOKEN`

## 4. Capability Issuance Rules

### 4.1 `caps_requested` Clamp Model
Token issuance uses a clamp model:
`caps_granted = clamp(caps_requested, caps_allowed_by_roles_or_policy)`

- Clients may request caps (`caps_requested`)
- Server clamps to what the actor is allowed to receive
- If the result is empty → issuance fails

### 4.2 Empty Grant Is Forbidden
If `caps_granted.length === 0`:
`400 NO_CAPS_GRANTED`

No token may exist without at least one valid cap.

## 5. Route → Capability Mapping (LOCKED)

### 5.1 Public (Kernel-Only, No Caps)
- `GET /health` (liveness)
- `GET /public/*` (static assets)
- `POST /auth/token` (token issuance)
- `POST /auth/refresh` (token refresh)
- `POST /auth/logout` (session termination)
- `POST /webhooks/stripe` (Stripe webhooks; signature-verified)
- `POST /public/verify-certificate` (public certificate verification)
- `GET /marketplace/search`
- `GET /marketplace/discover`
- `GET /marketplace/artists/:id`
- `GET /marketplace/tokens/tier/:tier`
- `GET /blockchain/status/:token_id`
- `GET /blockchain/config`

### 5.2 Ops – Control Tower (Read-Only)
- `GET /ops/control-tower/summary` → `cap:ops.control_tower.read`

### 5.2b Ops – Capture Sessions
- `POST /ops/capture/sessions` → `cap:ops.capture_sessions.create`
- `PATCH /ops/capture/sessions/:id/upload` → `cap:ops.capture_sessions.update`
- `POST /ops/capture/sessions/:id/qc` → `cap:ops.capture_sessions.update`
- `POST /ops/capture/sessions/:id/approve` → `cap:ops.capture_sessions.update`
- `GET /ops/capture/sessions` → `cap:ops.capture_sessions.read`
- `GET /ops/capture/sessions/:id` → `cap:ops.capture_sessions.read`

### 5.3 Ops – Master Assets
- `GET /ops/master-assets` → `cap:ops.master_assets.read`
- `GET /ops/master-assets/:master_id` → `cap:ops.master_assets.read`
- `GET /ops/master-assets/:master_id/transitions` → `cap:ops.master_assets.read`
- `POST /ops/master-assets` → `cap:ops.master_assets.create`
- `PATCH /ops/master-assets/:master_id/certify` → `cap:ops.master_assets.update`
- `PATCH /ops/master-assets/:master_id/activate` → `cap:ops.master_assets.admin`
- `PATCH /ops/master-assets/:master_id/distribute` → `cap:ops.master_assets.admin`
- `PATCH /ops/master-assets/:master_id/archive` → `cap:ops.master_assets.admin`

### 5.3b Ops – Metadata / ARC-META / Provenance
- `POST /ops/metadata/:master_id` → `cap:ops.metadata.create`
- `GET /ops/metadata/:master_id` → `cap:ops.metadata.read`
- `POST /ops/arc-meta/:master_id/generate` → `cap:ops.arc_meta.create`
- `GET /ops/arc-meta/:master_id` → `cap:ops.arc_meta.read`
- `POST /ops/provenance/:master_id/events` → `cap:ops.provenance.create`
- `GET /ops/provenance/:master_id` → `cap:ops.provenance.read`

### 5.3c Ops – Certifications
- `POST /ops/certifications` → `cap:ops.certifications.create`
- `GET /ops/certifications/:cert_id` → `cap:ops.certifications.read`
- `GET /ops/certifications/master/:master_id` → `cap:ops.certifications.read`
- `POST /ops/certifications/:cert_id/physical` → `cap:ops.certifications.update`
- `GET /ops/certifications/:cert_id/pdf` → `cap:ops.certifications.read`

### 5.4 Ops – Tokens
- `GET /ops/tokens` → `cap:ops.tokens.read`
- `GET /ops/tokens/:token_id` → `cap:ops.tokens.read`
- `GET /ops/tokens/:token_id/utility` → `cap:ops.tokens.read`
- `GET /ops/tokens/:token_id/pricing` → `cap:ops.tokens.read`
- `POST /ops/tokens` → `cap:ops.tokens.create`
- `POST /ops/tokens/:token_id/check-rewards` → `cap:ops.tokens.update`
- `PATCH /ops/tokens/:token_id/reserve` → `cap:ops.tokens.update`
- `POST /ops/tokens/batch` → `cap:ops.tokens.create`

### 5.4b Ops – Holder Rewards
- `GET /ops/people/:person_id/rewards` → `cap:ops.holder_rewards.read`

### 5.4c Ops – Listings
- `POST /ops/listings` → `cap:ops.listings.create`
- `POST /ops/listings/:listing_id/cancel` → `cap:ops.listings.update`

### 5.4d Ops – Marketplace Manual Settlement
- `POST /ops/marketplace/manual-settle` → `cap:ops.marketplace.settle`
- `GET /ops/marketplace/checkout-sessions/:id` → `cap:ops.marketplace.settle`

### 5.5 Ops – Print Orders
- `GET /ops/print-orders` → `cap:ops.print_orders.read`
- `GET /ops/print-orders/:order_id` → `cap:ops.print_orders.read`
- `GET /ops/print-orders/:order_id/events` → `cap:ops.print_orders.read`
- `POST /ops/print-orders` → `cap:ops.print_orders.create`
- `POST /ops/print-orders/:order_id/issue-job` → `cap:ops.print_orders.create`
- `POST /ops/print-orders/:order_id/assign-partner` → `cap:ops.print_orders.update`
- `POST /ops/print-orders/batch` → `cap:ops.print_orders.create`

### 5.5b Ops – Print Partners
- `GET /ops/print-partners` → `cap:ops.print_partners.read`
- `GET /ops/print-partners/:partner_id` → `cap:ops.print_partners.read`
- `POST /ops/print-partners` → `cap:ops.print_partners.create`
- `PATCH /ops/print-partners/:partner_id` → `cap:ops.print_partners.update`
- `POST /ops/print-partners/:partner_id/capacity` → `cap:ops.print_partners.update`
- `GET /ops/print-partners/:partner_id/capacity` → `cap:ops.print_partners.read`

### 5.6 Ops – AuthZ Diagnostics
- `GET /ops/_authz-check` → `cap:ops.authz.check`

This route exists solely to validate authz behavior and must use the same guard path as real routes.

### 5.7 Lab Queue
- `GET /lab/queue` → `cap:lab.queue.read`
- `POST /lab/queue/:queue_id/claim` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/start-printing` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/mark-printed` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/qc-pass` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/qc-fail` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/pack` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/create-shipment` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/mark-shipped` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/complete` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/mark-delivered` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/reprint` → `cap:lab.queue.update`
- `POST /lab/queue/:queue_id/fail` → `cap:lab.queue.update`

### 5.7b Print Fulfillment Queue (Intent Layer)
- `GET /lab/fulfillment-queue` → `cap:lab.queue.read`
- `POST /lab/fulfillment-queue/:intent_id/issue` → `cap:lab.queue.update`
- `POST /lab/fulfillment-queue/:intent_id/cancel` → `cap:lab.queue.update`

### 5.8 Auth
- `GET /auth/me` → `cap:auth.me.read`

### 5.9 Ops – Metrics (Planned Enforcement)
- `GET /metrics` → `cap:ops.metrics.read`
- `GET /metrics/json` → `cap:ops.metrics.read`

### 5.10 Ops – Revenue Splits & Financials
- `POST /ops/revenue/splits` → `cap:ops.revenue_splits.create`
- `GET /ops/revenue/splits/:master_id` → `cap:ops.revenue_splits.read`
- `GET /ops/financials/transactions` → `cap:ops.financials.read`
- `GET /ops/financials/reconcile/order/:order_id` → `cap:ops.financials.read`
- `GET /ops/financials/reconcile/event/:event_id` → `cap:ops.financials.read`
- `GET /ops/financials/earnings/:artist_id` → `cap:ops.financials.read`
- `POST /ops/financials/payouts` → `cap:ops.financials.create`
- `GET /ops/financials/config` → `cap:ops.financials.read`
- `PATCH /ops/financials/config/:key` → `cap:ops.financials.update`

### 5.11 Marketplace (Authenticated Surfaces)
- `POST /marketplace/cart` → `cap:marketplace.cart.create`
- `GET /marketplace/cart/:id` → `cap:marketplace.cart.read`
- `POST /marketplace/cart/:id/items` → `cap:marketplace.cart.update`
- `DELETE /marketplace/cart/items/:item_id` → `cap:marketplace.cart.delete`
- `POST /marketplace/checkout` → `cap:marketplace.checkout.create`
- `POST /marketplace/checkout/:id/complete` → `cap:marketplace.checkout.update`
- `GET /marketplace/orders/:id` → `cap:marketplace.orders.read`
- `POST /marketplace/wishlist` → `cap:marketplace.wishlist.create`

### 5.12 Blockchain (Admin Surfaces)
- `POST /blockchain/mint/:token_id` → `cap:ops.blockchain.admin`
- `POST /blockchain/retry/:queue_id` → `cap:ops.blockchain.admin`
- `GET /blockchain/queue/stats` → `cap:ops.blockchain.admin`

### 5.13 Reserved (No Routes Yet)
These capabilities are reserved for future routes and are valid caps, but are not currently required by any server route:
- `cap:ops.master_assets.delete`
- `cap:ops.tokens.delete`
- `cap:ops.listings.admin`
- `cap:ops.print_orders.delete`

## 6. Guard Semantics
- All protected routes MUST use the canonical guard
- Guards read only `actor.caps`
- Missing actor:
  - GET → `401 AUTH_REQUIRED`
  - Mutation gate misconfiguration → `500 ACTOR_MISSING`
- Missing required cap → `403 FORBIDDEN` with reason `CAPABILITY_REQUIRED`

## 7. Change Control (CRITICAL)

### 7.1 Allowed Without Version Bump
- Adding a new cap
- Adding a new route with a new cap

### 7.2 Breaking Changes (Require Versioned Update)
- Renaming a cap
- Removing a cap
- Changing what a cap authorizes
- Re-mapping a route to a different cap

### 7.3 Forbidden Changes
- Changing authorization behavior without changing caps
- Using roles for authorization
- Adding "temporary" or "internal" caps without documentation

## 8. Examples

### 8.1 Minimal Valid Access Token Payload
```
{
  "sub": "person_123",
  "caps": ["cap:ops.master_assets.read"],
  "exp": 1700000000
}
```

### 8.2 Invalid Token (Rejected)
```
{
  "sub": "person_123",
  "roles": ["admin"],
  "exp": 1700000000
}
```
Reason: `caps` missing → `401 INVALID_TOKEN`

## 9. Final Invariant
If a capability is not defined here, it does not exist.
If a route is not mapped here, it is misconfigured.
If behavior changes without updating this document, the system is broken.
