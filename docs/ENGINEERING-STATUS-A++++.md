# Engineering Status: Path to A++++

> **Current Grade:** A- backbone, NOT A++++ end-to-end yet
> **Date:** 2025-02-08
> **Test Count:** 855 passing (858 total, 3 pre-existing Stripe stubs)

---

## Subsystem Grades

| Subsystem | Grade | Notes |
|-----------|-------|-------|
| Auth + Route Governance | A- | Mutation gate, capability model, audit spine all mechanical |
| Marketplace + Order Flow | A | Cart -> checkout -> order -> fulfillment chain works |
| Print Network Core | A- | Provider adapter, job packaging, hot-folder ready |
| Payments + Payouts | **C** | **Hard blocker** — wiring fault, not feature gap |
| Certification Artifact | B- | QR is not standards-compliant, won't scan |
| AI Metadata Engine | B- | Embeddings are stub, vision is brittle |
| Data Lake / CDC / Outbox | B | Present but not operationally complete |
| Front-End Portals | B | Real skeletons exist, needs production wiring |
| Blockchain Optionality | B | Optional works, ops hardening remains |

---

## A++++ Blockers (Must Fix)

### 1. Payments Integration is Internally Inconsistent

**Problem:** Two incompatible Stripe client patterns coexist.

- `src/routes/payments.ts`, `src/services/payout.ts`, `src/services/reconciliation.ts` all expect `fastify.stripe` to be a **raw Stripe SDK client** (calling `stripe.accounts.create`, `stripe.transfers.create`, `stripe.balance.retrieve`)
- **Nowhere** in `src/server.ts` does `decorate('stripe', ...)` exist — routes will throw at runtime
- Meanwhile `src/services/stripe.ts` + `stripe-impl.ts` creates a `StripeServiceImpl` wrapper class, and `server.ts` uses that wrapper in cron boot
- The wrapper is **not** what the routes/services expect

**Impact:** If you run: test order -> pay -> settle -> route to fulfillment -> reconcile, it breaks. This is a wiring fault, not a missing feature.

**Fix (Option A — recommended, fastest):**
- Standardize everything on raw Stripe SDK
- In `server.ts`: instantiate Stripe SDK when enabled, `app.decorate('stripe', stripe)`
- When disabled: decorate a stub that throws clean "Stripe disabled" error
- This single decision turns payments/payouts/reconciliation from "looks done" into "actually runs"

**Fix (Option B — more work):**
- Refactor every caller to use `StripeServiceImpl` methods
- Expand the wrapper to expose accounts/transfers/balance/etc.

---

### 2. Certificate QR is Not a Real QR Code

**Problem:** `src/services/certificatePDF.ts` generates a QR-like matrix by hashing payload bits and drawing finder patterns. This is **not** a standards-compliant QR encoding. Most phone cameras will not scan it.

**What works:** The public verify endpoint (`/public/verify-certificate`) and PDF endpoint (`/ops/certifications/:cert_id/pdf`) both exist and are wired correctly.

**What doesn't:** The QR marker itself is not interoperable. The certification moat must be verifiable by anyone with commodity tools. If the QR doesn't scan, the certificate is narrative, not artifact.

**Fix:**
- Replace custom QR generator with a real QR library (e.g., `qrcode` npm package)
- Embed standards-compliant QR into PDF generation
- Keep payload structure exactly as-is; just encode it correctly

---

### 3. Embeddings Are Explicitly Stubbed

**Problem:** `src/services/embeddingGeneration.ts` generates deterministic pseudo-embeddings from a hash of file bytes / IDs. Great for bootstrapping pipelines, but not "AI metadata engine" in the production sense.

**Impact:** Search UX feels like it exists, but relevance won't match real semantic intent. "Image recognition + metadata engine + discovery" is the promise; hash-based pseudo-vectors don't deliver it.

**Fix (phased):**
1. Replace stub embeddings with a real embeddings provider (OpenAI, Cohere, or open-source model)
2. Decide where vectors live:
   - **SQLite-only MVP:** Store vectors + approximate similarity in-process (works for small archives)
   - **Production:** Migrate to Postgres + pgvector (best long-term), or dedicated vector DB

---

## Strong A Areas (Real Infrastructure)

### 4. Route Registration + Operational Layering

`src/server.ts` registers a broad domain map:
- Master assets, listings, marketplace, print orders/partners, lab, archive, certification, webhooks, provider APIs, monitoring, control tower, AI metadata routes

This is not a toy backend. It's a real domain map with real policy enforcement at every mutation boundary.

### 5. Provider Security Model

`src/services/efaProviderAdapter.ts` implements:
- Time-limited, scoped, HMAC tokens for derivative access
- Explicit "provider never gets master by default"
- Download counting and expiry concepts

This is the architecture that lets the platform compete with commodity print providers while preserving the closed-system quality moat.

---

## Priority Order for A++++

| Priority | Blocker | Effort | Impact |
|----------|---------|--------|--------|
| **P0** | Stripe client wiring (payments) | 1-2 days | Unblocks entire commerce flow |
| **P1** | QR code standards compliance | 0.5 day | Certification becomes real artifact |
| **P2** | Real embeddings provider | 2-3 days | AI metadata engine becomes functional |
| **P3** | CDC/Outbox operational completeness | 1-2 days | Data lake becomes production-grade |
| **P4** | Front-end production wiring | Ongoing | User-facing value delivery |
