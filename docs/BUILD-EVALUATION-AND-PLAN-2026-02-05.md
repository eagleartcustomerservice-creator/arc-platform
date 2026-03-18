# ARC Core — Build Evaluation + Forward Plan (2026-02-05)

This document evaluates the **current working build** in `arc-core` and proposes an execution plan to align the implementation with the **locked target contracts** in `docs/`.

Date: **2026-02-05**
Last updated: **2026-02-06** (after CAP-02 + CAPTURE-01 + META-01 + listings/browse hardening + holder rewards idempotency + blockchain config hardening + economic engine ledger/payout hardening + ledger immutability)

---

## 0) Executive Summary

### What’s solid today (validated)

- **App builds and integration tests pass**: `npm run app:test` ✅
- **DB migrations through 020 apply cleanly** (in-memory test DB and local `db/arc.sqlite`).
- **CAP-02 (CAPS) is enforced at runtime**: fail-closed route mapping + caps-based tokens + `/ops/*` GET fully protected.
- **CAPTURE-01 certification prerequisites are enforced**: master certification is blocked unless an approved capture session + QC + files exist.
- **META-01 ARC-META generation is schema-valid + digest-verifiable** (matches `schemas/arc-meta-v1.json` + canonical digest semantics).
- **Listings + public browse are real (Phase 2E)**: listings gate marketplace availability and public browse returns listed tokens (discover/search/artist/tier).
- **Search queries work without a manual reindex**: the FTS index is maintained on master creation + descriptive metadata writes.
- **Token tier fields are initialized at mint**: tier browse (`/marketplace/tokens/tier/:tier`) works for newly minted tokens.
- **Holder reward unlocks are idempotent per holder**: `(token_id, person_id, reward_type)` is unique and verified by a deterministic gate.
- **Settlement is hardened**: manual settlement is ops-only; buyer settlement requires Stripe proof-of-payment verification; settlement emits an audit event.
- **Marketplace surfaces are actor-scoped**: carts/orders/wishlists cannot be read or mutated across actors.
- **Metrics counters cover the full server** (not just `/metrics*`), avoiding Fastify encapsulation blind spots.
- **Shop-floor print workflow is hardened at the DB layer** (strict state machine + immutability triggers) and has a complete lab surface (`/lab/*`).
- **Economic engine ledger + payouts are coherent**: platform identity is seeded; revenue math conserves funds; payouts settle pending rows and write a `payout` ledger entry; ledger is DB-enforced append-only (validated by deterministic gates).
- **Blockchain is architected as optional/non-blocking** and validated safe in disabled mode (`docs/SPRINT5-VALIDATION-REPORT.md`).
- **Blockchain enablement/config is coherent**: platform_config is the single enable toggle; startup validation fails fast if enabled but misconfigured; mint job reads canonical config values.

### What’s *not* aligned with the locked target contracts (highest priority)

1) **Payouts/Connect surfaces are not ready to ship**.
   - Stripe Connect onboarding/payout endpoints exist in code but are not yet part of the locked route/cap contract (`docs/CAPS.md` + `ROUTE_MAP`).
2) **Ledger truth maturity (reporting + backfill + audit coverage)**
   - Idempotency keys exist; full reporting determinism and payout-job readiness still need focused work.

### Recommendation

Treat **Milestone 01** (`docs/MILESTONE-01-CERTIFIED-MASTER-TOKEN-LISTING.md`) and the **Spine** (`docs/SPINE.md`) as the near-term north star:

1) ✅ Keep **caps real** (token issuance, verification, per-route enforcement) and enforce route map discipline.
2) Make **capture prerequisites real** for certification.
3) Make **ARC‑META deterministic + verifiable** using the canonical schema + verifier (match `arc-trust`).
4) Make **listing + manual checkout stub** real (DB truth settlement; Stripe optional).
5) Tighten settlement/ledger **idempotency** and event/audit taxonomy.

---

## 1) Current Build Snapshot

### Runtime

- Language/runtime: **Node.js + TypeScript (ESM)**, Fastify server.
- DB: **SQLite (better-sqlite3)**.
- App build output: `dist-app/`
- ARC‑META tooling build output: `dist/` (from `ts/`).

### DB migrations (applied)

Local `db/arc.sqlite` shows applied migrations:
`001` → `020` (including capture workflow, metadata, marketplace core, economic layer, hardened shop-floor print workflow, print fulfillment intent layer, print jobs authority, blockchain layer, settlement idempotency, audit taxonomy expansion, holder reward idempotency, tokens chain constraint alignment, platform identity seed, financial ledger immutability).

### Actual route surface (from `app.printRoutes()`)

High-level groups:
- Public:
  - `GET /health`
  - `POST /auth/token`, `POST /auth/refresh`, `POST /auth/logout`
  - `POST /public/verify-certificate`
  - `POST /webhooks/stripe` (public; signature verified when Stripe is enabled/configured)
  - `GET /marketplace/*` read surfaces
  - `GET /blockchain/*` read surfaces
- Ops:
  - `/ops/master-assets/*`, `/ops/tokens/*`, `/ops/print-orders/*`
  - `/ops/capture/*`, `/ops/metadata/*`, `/ops/arc-meta/*`, `/ops/provenance/*`
  - `/ops/certifications/*`, `/ops/revenue/*`, `/ops/financials/*`, `/ops/control-tower/*`
- Lab:
  - `/lab/queue/*` (shop-floor chain)
  - `/lab/fulfillment-queue/*` (intent layer → issued job)
- Metrics:
  - `/metrics`, `/metrics/json` (request counters cover the full server; not encapsulated)

### Validation runs (today)

- ✅ `npm run app:test`
  - Build succeeded.
  - Integration test suite completed successfully.
  - Notable: lab-workflow-from-intent path was skipped in test due to missing issued job fixture.
- ✅ Cap/route discipline gates (enforcing `docs/CAPS.md`) pass:
  - `node scripts/gate-runtime.mjs` ✅
  - `node scripts/gate-authz-normalization.mjs` ✅
  - `node scripts/gate-scopes.mjs` ✅
  - `node scripts/gate-routemap-drift.mjs` ✅
  - `node scripts/gate-cap-literals.mjs` ✅
  - `node scripts/gate-listings-public-browse.mjs` ✅
  - `node scripts/gate-holder-rewards-idempotency.mjs` ✅
  - `node scripts/gate-blockchain-source-of-truth.mjs` ✅
- ✅ Economic engine gate passes:
  - `node scripts/gate-economic-engine-ledger.mjs` ✅ (sale math + splits + payout semantics + ledger immutability)

---

## 2) Target Vision (Repo‑Authored Contracts)

### North Star (Product)

`docs/VISION.md` defines the 6-layer system:
1) Optical capture
2) Digital asset record / verified metadata
3) Tokenized rights
4) Marketplace engine
5) Economic engine (ledger truth)
6) AI automation (human-gated)

### Build order (non-negotiable)

`docs/SPINE.md` locks the build order:
Event spine → instruments → settlement → ledgers → payouts → UX → optional chain attestations.

### MVP contract focus: Milestone 01

`docs/MILESTONE-01-CERTIFIED-MASTER-TOKEN-LISTING.md` defines the minimum sellable funnel and the success criteria (exit conditions).

### Locked subsystem contracts

- AuthZ & route mapping: `docs/CAPS.md`
- Layer 1 capture contract: `docs/OPTICAL-CAPTURE.md`
- Layer 2 ARC‑META contract: `docs/ARC-META.md`
- Phase 2.5 tiers/pricing/utilities: `docs/TOKEN-TIERS.md`
- Phase 3 settlement + optional chain: `docs/MARKETPLACE-TOKENS.md`
- Phase 4 marketplace engine: `docs/MARKETPLACE-ENGINE.md`
- Phase 5 economic engine: `docs/ECONOMIC-ENGINE.md`
- Shop-floor print chain: `docs/SHOP-FLOOR-PRINT-WORKFLOW.md`
- Global print partner network: `docs/GLOBAL-PRINT-NETWORK-SPEC.md` (design phase; future)
- AI automation guardrails: `docs/AI-AUTOMATION.md` (future)

---

## 3) Alignment Matrix (Current Build vs Locked Contracts)

Legend:
- ✅ aligned/implemented
- ⚠️ partial / implemented but not contract‑compliant
- ❌ missing

### Authorization (CAP-02)

- Token verification based on `actor.caps` only: ✅ (roles permitted as telemetry only)
- Route → cap mapping enforced: ✅ (ROUTE_MAP + fail-closed runtime enforcement)
- Protected `/ops/*` endpoints require auth even on GET: ✅ (fully protected)

### Layer 1 (CAPTURE-01)

- Capture sessions + upload + QC + approve: ✅ (routes + DB tables exist)
- Certification prerequisite enforcement (approved session + QC passed + files exist): ✅

### Layer 2 (META-01)

- Metadata + provenance endpoints: ✅
- ARC‑META generation: ✅ (schema-valid + stored in `arc_meta_documents`)
- Deterministic canonicalization + schema_digest/payload_digest semantics: ✅

### Phase 2.5 (TIER-01)

- Tier fields + config tables exist: ✅
- Pricing reproducible with explicit `as_of`: ✅ (endpoint supports `as_of`; defaults to “now” when omitted)
- Utilities/unlocks centralized + idempotent per `(token_id, person_id, grant)`: ✅ (enforced by unique index + deterministic gate)

### Phase 3–5 (Marketplace/Economic)

- Listings contract (must be listed to be purchasable): ✅ (cart + browse surfaces are listing-driven)
- Checkout session + settlement + immutable order snapshot: ✅ (manual stub works; Stripe path verifies proof-of-payment; settlement emits an audit event)
- Settlement idempotency enforced (schema + runtime): ✅ (unique indexes + idempotent runtime checks)
- Ledger truth append-only and idempotent: ⚠️ (idempotency indexes exist; backfill/audit coverage remains incomplete)
- Stripe Connect payouts downstream of ledger: ❌ (code exists, but not shipped under the locked route/cap contract yet)

### Shop-floor print workflow

- Canonical chain guarded by DB triggers: ✅
- Lab endpoints bracket physical actions with state transitions + events: ✅
- Intent layer between commerce and manufacturing: ✅ (tables + endpoints exist)

### Blockchain integration

- Optional/non-blocking by design: ✅
- Single source of truth for “enabled” state: ✅ (platform_config + fail-fast validation)
- Admin gating on mutation endpoints: ✅ (caps-only authz via ROUTE_MAP)

---

## 4) Prioritized Gaps & Risks

### P0 — Contract violations / trust & safety risks

No current P0 contract violations identified (as of **2026-02-06**) after settlement + audit hardening.

### P1 — Major product gaps blocking Milestone 01 “sellable funnel”

4) **Stripe enablement still needs production posture**
   - Webhooks + PaymentIntent creation exist; remaining hardening is operational (replay/monitoring/alerting, Connect payout lifecycle).
5) **Payouts/Connect route surface is not yet contract-shipped**
   - Before shipping, add caps + routemap entries + locked docs coverage; ensure payout actions are auditable + idempotent.

### P2 — Determinism / idempotency / scalability risks

7) **Ledger truth backfill/audit coverage**
   - Idempotency indexes exist; full audit/reporting determinism is still incomplete.

---

## 5) Execution Plan (Comprehensive, Spine-Aligned)

This is the recommended plan to align the build with the locked contracts and unlock execution.

### Phase 0 — Decide the source of truth (1–2 days)

Deliverables:
- Confirm that **locked docs in `docs/` are authoritative** for arc-core runtime (CAPS, SPINE, Milestone 01, etc.).
- Clarify repo boundaries:
  - Are we treating this as a monorepo (arc-trust + arc-core) or should arc-trust be a separate submodule/dependency?

Acceptance criteria:
- A written “Scope + Contracts” note (short) stating which docs are binding and what the MVP surface is.

### Phase 1 — Make CAPS real + make gates pass (COMPLETED)

Delivered:
- Central auth preHandler enforces `ROUTE_MAP` and caps-only authz; unmapped routes fail closed.
- All `/ops/*` and `/lab/*` routes are mapped and protected (including `/ops/*` GET).
- `/auth/token` and `/auth/refresh` issue caps-based tokens via clamp model (roles retained telemetry-only).
- `/ops/_authz-check` exists and is guarded like production endpoints.
- Gate suite + `docs/CAPS.md` are updated to reflect and enforce the live route surface.

Acceptance criteria:
- `node scripts/gate-runtime.mjs` ✅
- `node scripts/gate-authz-normalization.mjs` ✅
- `node scripts/gate-scopes.mjs` ✅
- `node scripts/gate-routemap-drift.mjs` ✅
- `npm run app:test` ✅

### Phase 2 — Make Milestone 01 exit criteria true (5–10 days)

Workstream C — Layer 1: capture prerequisites enforced (COMPLETED)
- Certification issuance must require:
  - an approved capture session for `master_id`
  - QC checkpoints exist and none failed
  - at least one file in `asset_files` for that session

Workstream D — Layer 2: ARC‑META canonical generation + verification (COMPLETED)
- Use the canonical schema (`arc-trust/schemas/arc-meta-v1.json` or root `schemas/...`) and validate output.
- Implement canonicalization/digest semantics to match verifier expectations.
- Extend `arc_meta_documents` schema to store required digests (`content_digest`, `payload_digest`, `schema_digest`) and signing metadata (even if unsigned for MVP).

Workstream E — Listings + public browse (COMPLETED)
- Listing creation/cancel endpoints (protected) write `token_listings`.
- Discover/search/browse surfaces are listing-driven (only active listings appear).
- Search index is maintained so `q=` queries work without a manual reindex.
- Tier browse works for newly minted tokens (tier initialized at mint).
- Gate: `node scripts/gate-listings-public-browse.mjs` ✅

Workstream F — Manual checkout stub + settlement hardening (COMPLETED)
- Add a first-class “manual payment reference” settlement path that:
  - does not depend on Stripe
  - produces immutable `marketplace_orders.items_json`
  - writes `token_transfers`
  - writes `financial_transactions` deterministically
  - enqueues print fulfillment intents for print items
- Add schema/runtime idempotency keys:
  - one order per checkout session (unique)
  - prevent duplicate transfers/ledger writes for the same settlement event
- Buyer-driven settlement enforces proof-of-payment when Stripe is enabled; Stripe-disabled flows require ops-only manual settlement.
- Settlement emits an audit event (`audit_events.action='settle'`).

Acceptance criteria:
- A fresh flow proves Milestone 01 steps end-to-end via inject gates:
  - capture → QC → approve → certify
  - metadata → generate ARC‑META → verify (tamper fails)
  - mint token → pricing endpoint works deterministically with explicit `as_of`
  - create listing → public browse shows listed tokens
  - manual checkout settle → order + transfer + ledger entries created once

### Phase 3 — Productionization increments (2–4 weeks, parallelizable)

Workstream G — Stripe integration (optional after manual stub)
- Replace StripeService stub with real Stripe SDK usage.
- Verify webhooks with raw-body support and signature verification.
- Make webhook settlement idempotent and replay-safe.

Workstream H — Economic engine maturity
- Net-basis splits, compensating entries, payout job, reporting determinism.
- Stripe Connect onboarding and payout downstream of ledger truth.

Workstream I — Global print network (design → build)
- Implement partner nodes + routing engine from `docs/GLOBAL-PRINT-NETWORK-SPEC.md` (schema foundations now in `db/migrations/024_global_print_network.sql`) once Milestone 01 is stable.
- Execution plan + acceptance criteria: `docs/FULFILLMENT-DEPARTMENT.md`.
- A++ quality bars as gates: `docs/A_PLUS_GATES.md`.

Workstream J — AI automation (last)
- Implement proposal artifacts + human approval gates per `docs/AI-AUTOMATION.md`.

---

## 6) Contract Decisions (Confirmed)

1) **`docs/CAPS.md` is binding for all shipped routes.**
   - Additive changes (new routes + new caps) are allowed without version bump.
   - Breaking changes require versioned update (cap rename/removal/remap).
2) `/ops/*` GET endpoints are **fully protected** (no public ops read surface).
3) ARC‑META for arc-core uses the **same schema + verifier as arc-trust**.
