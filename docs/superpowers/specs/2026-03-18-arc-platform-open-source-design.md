# ARC Platform Open-Source Release — Design Spec

**Date:** 2026-03-18
**Status:** Draft
**License:** Apache 2.0
**Target Repo:** `github.com/efa-arc/arc-platform` (same org as private `arc-core`)

---

## 1. Motivation

ARC is an integrated creative-technology platform spanning AI orchestration (Cortex, formerly Cortex), production-grade RIP/color management (EFOS/Eagle), and a GPU-accelerated image editor (Chroma Master Studio). The platform was built as a monolith — tightly coupled auth, database, shared types, and event system — making surgical extraction of individual subsystems impractical.

**Decision:** Open-source the entire platform under Apache 2.0, removing only the commerce/order-fulfillment layer. The provenance/trust chain (AIx, fingerprint stack, blockchain attestation, policy enforcement) ships open — a trust system is more trustworthy when transparent.

**Goals:**
- Get the platform into developers' hands for use, experimentation, and contribution
- Grow a community around creative-technology tooling
- Establish ARC's provenance chain as an open standard

**Non-goals:**
- Enabling competitors to run a competing print-fulfillment business with our code
- Splitting into multiple repos (monorepo stays monorepo)

---

## 2. What Ships Open-Source

### 2.1 ARC Cortex (AI Constellation) — renamed from "Cortex"
- **Frontend:** `web/cortex/` (port 3960), `web/cortex-lab/` (port 3965)
- **Backend:** `src/cortex/` — kernel, brain, governance, memory, knowledge, goals, agents, workflows, adapters, runtime
- **Routes:** 13 route files (chat, tasks, goals, governance, EFOS diagnostics, email, PoQ, wake)
- **Visualization:** 3D tesseract, brain module topology, portal constellation

### 2.2 EFOS RIP & Configuration Engine
- **RIP Pipeline:** `packages/efos/src/efos/rip/` — deterministic screening, error diffusion, halftoning, tile generation
- **Color Management:** `packages/efos/src/efos/cmm/` — LCMS2 native adapter, proofing, color transforms
- **Configuration:** ICC profiles, preset bundles, channel sets, media catalog, site topology, dispatch queues
- **Print Production Management:** Eagle print job lifecycle (11-status state machine), print order state machine, production workflow — these are production orchestration, not commerce
- **Policy Enforcement:** 8-gate policy enforcement — sealed color transforms, deterministic screening
- **CMS Kernel:** `src/cms/kernel/` — LUTs, proof rendering, color science, halftoning

### 2.3 Chroma Master Studio
- **Frontend:** `web/chroma-portal/` — 60+ studio components, 47 WebGL shaders, paint/brush engine, selection tools
- **WebGL Pipeline:** `ShaderPipeline.ts` (110K+ LOC) — multi-pass FBO chain for real-time adjustments
- **Backend:** CMS session/graph/render lifecycle, CMA document API
- **ML:** ONNX-based subject/background segmentation

### 2.4 Trust & Provenance Chain (ships open)
- AIx (Authenticity Index) scoring
- Fingerprint stack — content-addressed dedup, Merkle accumulation
- Blockchain attestation — immutability proofs
- 8-gate policy enforcement — sealed color transforms, deterministic screening
- **Note:** Provisional patent to be filed before publication to establish priority date

### 2.5 Supporting Infrastructure
- Auth system (JWT + CBAC, 160+ capabilities)
- SQLite database (WAL mode, better-sqlite3) with full migration chain
- Event bus, telemetry, audit logging
- Shared types and API client (`web/shared/`)

### 2.6 Frontend Portals That Ship

All portals ship open-source **unless explicitly listed for deletion in Section 3.6**:

| Portal | Path | Ships | Notes |
|--------|------|-------|-------|
| Cortex | `web/cortex/` | Yes | Full (renamed from Cortex) |
| Cortex Lab | `web/cortex-lab/` | Yes | Full (renamed from Cortex Lab) |
| Chroma Portal | `web/chroma-portal/` | Yes | Commerce pages stripped (Section 3.7) |
| Eagle Portal | `web/eagle-portal/` | Yes | Commerce pages stripped (Section 3.7) |
| Eagle Customer | `web/eagle-customer/` | Yes | Commerce pages stripped (Section 3.7) |
| ARC Community | `web/arc-community/` | Yes | Full |
| ARC Exchange | `web/arc-exchange/` | Yes | Commerce pages stripped if present |
| ARC Portal | `web/arc-portal/` | Yes | Full |
| ARC Hub | `web/arc-hub/` | Yes | Full |
| Admin | `web/admin/` | Yes | Full |
| Artist Portal | `web/artist-portal/` | Yes | Full |
| Chroma Artist Portal | `web/chroma-artist-portal/` | Yes | Full |
| Developer Portal | `web/developer-portal/` | Yes | Full |
| Eagle Public | `web/eagle-public/` | Yes | Full |
| Gallery Exchange | `web/gallery-exchange/` | Yes | Commerce pages stripped if present |
| Cortex Dashboard | `web/cortex-dashboard/` | Yes | Full (renamed from Cortex Dashboard) |
| Licensing Portal | `web/licensing-portal/` | Yes | Full |
| Public Portal | `web/public-portal/` | Yes | Full |
| Marketplace | `web/marketplace/` | Yes | Commerce pages stripped (Section 3.7) |
| Chroma (legacy) | `web/chroma/` | Yes | Full |
| Eagle Merch | `web/eagle-merch/` | **No** | Deleted — entire commerce storefront |

---

## 3. What Gets Stripped (Commerce Layer)

### 3.1 Backend Routes — Delete

**Payment/Payout:**
- `src/routes/payments.ts`
- `src/routes/payouts.ts`
- `src/routes/payoutMonitoring.ts`

**Billing:**
- `src/routes/billing.ts`
- `src/routes/adminBilling.ts`
- `src/routes/adminCreditNotes.ts`
- `src/routes/adminRecurring.ts`
- `src/routes/adminReports.ts`

**Business Management:**
- `src/routes/adminEstimates.ts`
- `src/routes/adminExpenses.ts`
- `src/routes/adminTaxRates.ts`
- `src/routes/adminCustomers.ts`
- `src/routes/adminVendors.ts`
- `src/routes/adminProducts.ts`
- `src/routes/adminProductCategories.ts`
- `src/routes/adminPurchaseOrders.ts`

**Pricing:**
- `src/routes/pricing.ts`
- `src/routes/printPricing.ts`
- `src/routes/printCOGS.ts`
- `src/routes/marketplacePricing.ts`
- `src/routes/digitalTokenPricing.ts`

**Orders (Commerce only — NOT production management):**
- `src/routes/manualSettlement.ts`
- `src/routes/financials.ts`

**Marketplace Commerce:**
- `src/routes/marketplace.ts`
- `src/routes/secondaryMarketplace.ts`
- `src/routes/listings.ts`

**Fractional Trading:**
- `src/routes/fractionalOwnership.ts`
- `src/routes/fractionalOwnershipStats.ts`

**Merch (not registered in server.ts but deleted as dead code):**
- `src/routes/eagleMerch.ts`
- `src/routes/eagleMerchAccount.ts`
- `src/routes/eagleMerchB2b.ts`

**Booking Checkout (surgery — see Section 4.5):**
- `src/routes/chromaBooking.ts` — strip checkout/payment handlers, keep availability/holds/intake

**Print Production Routes — KEEP (not commerce):**
- `src/routes/printOrders.ts` — **KEEP** — this is production management (11-status state machine, job issuance, partner assignment, batch ops). Surgery needed: remove any pricing import calls, replace with no-op.
- `src/routes/printPartners.ts` — **KEEP** — partner/fleet management

### 3.2 Backend Services — Delete

**Payment Processing:**
- `src/services/stripe.ts`
- `src/services/stripe-impl.ts`
- `src/services/paymentSplits.ts`
- `src/services/payout.ts`
- `src/services/payoutFreeze.ts`
- `src/services/payoutJobs.ts`
- `src/services/payoutMonitoring.ts`
- `src/services/reconciliation.ts`

**Billing:**
- `src/services/billingService.ts`
- `src/services/billingEmail.ts`
- `src/services/taxService.ts`
- `src/services/taxAndShipping.ts`
- `src/services/ledger.ts`
- `src/services/creditNoteService.ts`
- `src/services/recurringInvoiceService.ts`
- `src/services/financialReportService.ts`

**Pricing:**
- `src/services/pricingEngine.ts`
- `src/services/printPricing.ts`
- `src/services/printPricingService.ts`
- `src/services/printPricing.config.ts`
- `src/services/printCOGS.ts`
- `src/services/marketplacePricing.ts`
- `src/services/tokenPricing.ts`
- `src/services/digitalTokenPricing.ts`

**Marketplace & Trading:**
- `src/services/marketplace.ts`
- `src/services/fractionalOwnership.ts`
- `src/services/orderMatchingEngine.ts`

**Orders & Fulfillment (commerce-specific):**
- `src/services/purchaseOrderService.ts`
- `src/services/estimateService.ts`
- `src/services/richQuote.ts`

**Business Management:**
- `src/services/productService.ts`
- `src/services/productRecommendationService.ts`
- `src/services/vendorService.ts`
- `src/services/customerService.ts`
- `src/services/expenseService.ts`
- `src/services/inventoryService.ts`
- `src/services/inventoryManager.ts`

**Commerce Checkout:**
- `src/services/chromaCheckout.ts`
- `src/services/chromaWebhook.ts`

**Financial:**
- `src/services/revenue.ts`
- `src/services/disputeService.ts`

**Ownership Wallet — KEEP (trust/provenance, not commerce):**
- `src/services/ownershipWallet.ts` — handles wallet lifecycle, holdings, ownership transfer. These are provenance/trust concerns. The `ownershipWalletRoutes` registration in server.ts also stays.

**Print Production Services — KEEP (not commerce):**
- `src/services/printOrderStateMachine.ts` — **KEEP** — production state machine
- `src/services/printOrderHook.ts` — **KEEP** — production lifecycle hooks
- `src/services/printWorkflow.ts` — **KEEP** — production workflow orchestration

### 3.3 Backend Jobs — Delete

- `src/jobs/financialCron.ts`
- `src/jobs/recurringInvoiceScheduler.ts`
- `src/jobs/dunningScheduler.ts`
- `src/jobs/billingIntegritySweep.ts`

### 3.4 Backend Types & Schemas — Delete

**Types:**
- `src/types/pricing.ts`

**Schemas:**
- `src/schemas/payments.ts`
- `src/schemas/pricing.ts`
- `src/schemas/marketplace.ts`
- `src/schemas/billing.ts`
- `src/schemas/customers.ts`
- `src/schemas/purchaseOrders.ts`
- `src/schemas/products.ts`
- `src/schemas/vendors.ts`
- `src/schemas/expenses.ts`
- `src/schemas/creditNotes.ts`
- `src/schemas/financials.ts`
- `src/schemas/recurringInvoices.ts`
- `src/schemas/reports.ts`
- `src/schemas/taxRates.ts`

### 3.5 Tests — Delete

**Deletion rule:** All test files whose corresponding source file is deleted, plus all tests in `tests/flows/` and `tests/e2e/` that exercise commerce flows.

**Route tests:**
- `tests/routes/payments.test.ts`
- `tests/routes/payouts.test.ts`
- `tests/routes/billing.test.ts`
- `tests/routes/pricing.test.ts`
- `tests/routes/printPricing.test.ts`
- `tests/routes/digitalTokenPricing.test.ts`
- `tests/routes/marketplacePricing.test.ts`
- `tests/routes/marketplace.test.ts`
- `tests/routes/fractionalOwnership.test.ts`
- `tests/routes/fractionalOwnershipStats.test.ts`
- `tests/routes/adminPurchaseOrders.test.ts`
- `tests/routes/adminPurchaseOrdersEnhanced.test.ts`
- `tests/routes/adminBillingEnhanced.test.ts`
- `tests/routes/adminCustomersEnhanced.test.ts`
- `tests/routes/webhooks-refund.test.ts`
- Any other `tests/routes/*` matching deleted route files

**Service tests:**
- `tests/services/billingService.test.ts`
- `tests/services/billingService-tax.test.ts`
- `tests/services/billingEmail.test.ts`
- `tests/services/paymentSplits.test.ts`
- `tests/services/pricingEngine.test.ts`
- `tests/services/printPricing.test.ts`
- `tests/services/printPricingService.test.ts`
- `tests/services/tokenPricing.test.ts`
- `tests/services/marketplacePricing.test.ts`
- `tests/services/marketplace.test.ts`
- `tests/services/fractionalOwnership.test.ts`
- `tests/services/orderMatchingEngine.test.ts`
- `tests/services/orderMatchingEngine-isolated.test.ts`
- `tests/services/orderMatchingEngine-debug.test.ts`
- `tests/services/orderMatching-simple.test.ts`
- `tests/services/orderMatching-minimal.test.ts`
- `tests/services/orderMatching-debug.test.ts`
- `tests/services/printOrderStateMachine.test.ts` — **Note: source KEPT, but test references pricing. May need surgery or keep.**
- `tests/services/canvasPricing.test.ts`
- `tests/services/dynamicPricing.test.ts`
- `tests/services/inventoryAutoReorder.test.ts`
- `tests/services/stripeContract.test.ts`
- `tests/services/stripeImpl.test.ts`
- `tests/services/stripeLoader.test.ts`
- `tests/services/stripeStub.test.ts`
- `tests/services/payoutJobs.test.ts`
- Any other `tests/services/*` matching deleted service files

**Flow/E2E tests:**
- `tests/flows/payment.test.ts`
- `tests/e2e/marketplace-checkout.test.ts`
- `tests/e2e/artist-earnings.test.ts`
- `tests/e2e/print-fulfillment.test.ts` — review: may test production flow, not just commerce

**Job tests:**
- `tests/jobs/billingIntegritySweep.test.ts`
- `tests/jobs/walletBalanceMonitor.test.ts`

### 3.6 Frontend — Delete Entire Portals

- `web/eagle-merch/` — entire merch storefront portal (checkout, cart, product catalog, account, designs)

### 3.7 Frontend — Strip Commerce Pages

**`web/eagle-portal/`** — remove:
- `app/billing/**`, `app/credit-notes/**`, `app/customers/**`
- `app/products/**`, `app/product/**`, `app/purchase-orders/**`
- `app/estimates/**`, `app/expenses/**`, `app/vendors/**`
- `app/recurring/**`, `app/tax-rates/**`, `app/reports/**`

**`web/eagle-customer/`** — remove:
- `app/checkout/**`, `app/orders/**`, `app/invoices/**`
- `app/quotes/**`, `app/reorder/**`

**`web/chroma-portal/`** — remove:
- `app/book/checkout/**`
- `app/billing/**`, `app/credit-notes/**`, `app/customers/**`
- `app/estimates/**`, `app/expense-categories/**`, `app/expenses/**`
- `app/financials/**`, `app/orders/**`, `app/products/**`
- `app/purchase-orders/**`, `app/recurring/**`, `app/reports/**`
- `app/tax-rates/**`, `app/vendors/**`

**`web/marketplace/`** — remove:
- `app/checkout/**`, `app/cart/**`, `app/orders/**`
- `app/earn/**`
- `components/print/PriceBreakdown.tsx`, `components/print/BulkDiscountCalculator.tsx`

**`web/gallery-exchange/`** — remove:
- `app/orders/**` and any checkout/cart pages if present

**`web/arc-exchange/`** — remove:
- `app/orders/**` and any checkout/cart pages if present

### 3.8 server.ts Surgery

1. **Remove imports:** All commerce route imports, all commerce service imports
2. **Remove service decorations:** stripe, billingService, billingEmail, taxService, recurringInvoiceService, ledger, chromaCheckoutService, chromaWebhookService
3. **Remove route registrations:** All commerce route registrations from `/v1` block and EAGLE namespace. Specifically:
   - `paymentRoutes`, `payoutsRoutes`, `billingRoutes`, `adminBillingRoutes`
   - `adminEstimateRoutes`, `adminCreditNoteRoutes`, `adminCustomerRoutes`
   - `adminTaxRateRoutes`, `adminRecurringRoutes`, `adminExpenseRoutes`, `adminReportRoutes`
   - `pricingRoutes`, `printCOGSRoutes`, `marketplacePricingRoutes`, `digitalTokenPricingRoutes`
   - `marketplaceRoutes`, `secondaryMarketplaceRoutes`, `listingsRoutes`
   - `fractionalOwnershipRoutes`, `fractionalOwnershipStatsRoutes`
   - `manualSettlementRoutes`, `financialsRoutes`, `payoutMonitoringRoutes`
4. **Remove job startups:** financialCron, recurringInvoiceScheduler, dunningScheduler, billingIntegritySweep
5. **Keep:** emailService (used by password reset, verification — non-commerce)
6. **Keep:** printOrdersRoutes, printPartnersRoutes (production management)

### 3.9 Shared Code & Cross-Cutting Cleanup

**Shared API client & types:**
- `web/shared/lib/api-client.ts` — strip commerce API methods (payment, billing, pricing, order, marketplace transaction methods)
- `web/shared/lib/types.ts` — strip commerce type definitions (keep CMS, CMA, master asset, auth types)

**Route map & capabilities:**
- `src/routes/routeMap.ts` — remove entries for deleted commerce routes (stale entries reference non-existent routes)
- `src/auth/capabilities.ts` — remove dead commerce capability constants (PAYMENTS_*, PAYOUTS_*, MARKETPLACE_CHECKOUT_*, OPS_MARKETPLACE_PRICING_*, etc.)

**OpenAPI spec:**
- `src/openapi/spec.ts` — remove imports of deleted commerce schemas (payments, pricing, marketplace, billing), remove commerce route references from spec paths

**Config validation:**
- `src/config/validate.ts` — remove Stripe configuration validation blocks

**Event helpers:**
- `src/services/eventEmissionHelper.ts` — remove dead commerce event emitters (TransactionCompleted, ArtworkPurchased, TransactionRefunded) after commerce routes are gone

**NPM dependencies:**
- `package.json` — remove `stripe` package and any other commerce-only dependencies

---

## 4. Boundary Strategy

### 4.1 Clean Deletion (No Stubs)

Commerce files are deleted outright. No stub files, no feature flags, no conditional imports. The platform boots without them because:

- Fastify route registration is modular — removing a `v1.register(paymentRoutes)` line has zero effect on other routes
- Service decorations are independent — removing `app.decorate('billingService', ...)` doesn't affect other services
- Background jobs are wrapped in try-catch with non-fatal errors

### 4.2 Broken Import Cleanup

Non-commerce files that import commerce services need import removal and call-site cleanup:
- `src/routes/webhooks.ts` — see Section 4.4
- `src/routes/printOrders.ts` — remove `printPricing` import, replace pricing call sites with no-op (cost field = null)
- `src/openapi/spec.ts` — remove deleted schema imports
- `src/config/validate.ts` — remove Stripe validation
- Any other file that references `fastify.pricingEngine`, `fastify.billingService`, `fastify.stripe`, etc.

### 4.3 Database Migrations

**Keep all migrations in sequence.** Commerce tables will exist but be empty and unused. Rationale:
- SQLite migrations run in numbered order; skipping creates fragile gaps
- Empty tables have zero runtime cost
- Simpler than maintaining a separate migration chain

### 4.4 Webhooks Route Surgery

`src/routes/webhooks.ts` is heavily entangled with commerce — it imports StripeServiceImpl, MarketplaceService, DisputeService, LedgerService, BillingService, ChromaWebhookService, and payoutFreeze.

**Decision:** Strip the file down to only provider webhooks. Remove:
- All Stripe webhook handlers (marketplace payment confirmation, refunds, disputes)
- Chroma Stripe webhook handler (`/webhooks/stripe/chroma`)
- All imports of deleted commerce services

Keep:
- Provider webhook handlers (non-commerce integrations)
- The route registration shell

If provider webhooks don't exist or are also commerce-dependent, delete the entire file and remove its root-level registration from server.ts.

### 4.5 Chroma Booking Surgery

`src/routes/chromaBooking.ts` references `ChromaCheckoutService` and `fastify.stripe` for the checkout handler.

**Decision:** Keep the booking route file but strip the checkout/payment handler. The availability, holds, and intake handlers stay functional. The checkout endpoint is removed — users of the open-source edition can see availability and create holds but payment processing is not available.

### 4.6 Print Orders Surgery

`src/routes/printOrders.ts` is production management (job lifecycle, partner assignment, batch operations) — this is NOT commerce and stays open. However, it imports `printPricing.ts` for cost calculations.

**Decision:** Keep the file. Remove the `printPricing` import. Replace pricing call sites with null/zero values — the production workflow functions without cost data. Cost/pricing is a commerce concern; job orchestration is a production concern.

Similarly keep `src/services/printOrderStateMachine.ts`, `printOrderHook.ts`, and `printWorkflow.ts` — these are production orchestration.

### 4.7 Email Service

**Keep `emailService`** — it serves non-commerce functions (password reset, verification, notifications). `billingEmail.ts` gets deleted separately.

### 4.8 ICC Profile Licensing

The `data/icc/` directory contains ~90 ICC profiles, many with restrictive redistribution licenses that are incompatible with open-source release.

**Remove — Vendor-proprietary profiles (not redistributable):**

| Profiles | Owner | Count |
|----------|-------|-------|
| `data/icc/rgb/AdobeRGB1998.icc` | Adobe | 1 |
| `data/icc/rgb/AppleRGB.icc` | Apple | 1 |
| `data/icc/rgb/ColorMatchRGB.icc`, `PAL_SECAM.icc`, `SMPTE-C.icc`, `Video*.icc` | Various | 5 |
| `data/icc/cmyk/CoatedFOGRA*.icc`, `UncoatedFOGRA*.icc`, `WebCoatedFOGRA*.icc` | FOGRA/ECI | 4 |
| `data/icc/cmyk/USWebCoatedSWOP.icc`, `USWebUncoated.icc`, `WebCoatedSWOP*.icc` | IDEAlliance | 4 |
| `data/icc/cmyk/JapanColor*.icc`, `JapanWebCoated.icc` | JPMA | 5 |
| `data/icc/cmyk/CoatedGRACoL2006.icc` | IDEAlliance/GRACoL | 1 |
| `data/icc/media/EPSON_SC-P9500_7500_*.icc` | Epson | ~22 |
| `data/icc/media/MOAB *.icc` | Legion Paper/MOAB | ~15 |

**Keep — Custom/own profiles:**
- `data/icc/media/cifa_*` (~30+ profiles) — EFA's own profiling output, no licensing issue
- `data/icc/gray/Generic Gray Gamma 2.2 Profile.icc` — mathematical/generic, safe

**Replace with freely-licensed alternatives:**
- Add sRGB IEC61966-2.1 profile from ICC.org (freely redistributable reference profile)
- Add ICC.org reference CMYK profiles if available under permissive terms

**Add `data/icc/README.md`** explaining:
- Which profiles are included and why
- How users can install vendor profiles (links to Epson, Adobe, MOAB download pages)
- Where to place custom profiles for the RIP to discover them

**Code changes — graceful fallback:**
- Profile resolver (`src/cms/kernel/iccProfileResolver.ts`, `packages/efos/src/efos/profiles/`) must handle missing profiles gracefully
- If AdobeRGB1998.icc is not found, fall back to sRGB with a logged warning
- RIP pipeline and Chroma Studio should not crash if optional vendor profiles are absent
- Add a `npm run profiles:install` helper script that downloads vendor profiles from their official sources (optional, run by user)

### 4.9 Cortex → Cortex Rename

**Reason:** "Cortex" is Marvel/Disney IP (J.A.R.V.I.S. — Tony Stark's AI). Using the same name for an AI assistant in a public open-source project creates trademark risk. Disney is aggressive about enforcement.

**New name:** **Cortex** — maps directly to the existing brain/kernel/neuron architecture. "ARC Cortex" as the full product name.

**Scope:** ~3,750 occurrences across ~402 files. This is a mechanical but high-volume rename.

**Rename mapping:**

| Old | New | Context |
|-----|-----|---------|
| `Cortex` | `Cortex` | Class names, component names, UI labels |
| `cortex` | `cortex` | File paths, variable names, route prefixes, CSS classes |
| `CORTEX` | `CORTEX` | Constants, env vars |
| `web/cortex/` | `web/cortex/` | Portal directory |
| `web/cortex-lab/` | `web/cortex-lab/` | Lab portal directory |
| `web/cortex-dashboard/` | `web/cortex-dashboard/` | Dashboard portal directory |
| `src/cortex/` | `src/cortex/` | Backend module directory |
| `src/services/cortex/` | `src/services/cortex/` | Service layer directory |
| `src/routes/cortex.ts` | `src/routes/cortex.ts` | Route file |
| `tests/cortex/` | `tests/cortex/` | Test directory |
| `/cortex/` (API routes) | `/cortex/` (API routes) | URL path prefix |
| `cortex_*` (DB tables) | `cortex_*` (DB tables) | Migration table names |
| `CortexKernel` | `CortexKernel` | Class name |
| `CortexOrchestrator` | `CortexOrchestrator` | Class name |
| `CortexAIShell` | `CortexAIShell` | Component name |
| `useCortexChat` | `useCortexChat` | Hook name |
| `CortexBrainViz` | `CortexBrainViz` | Component name |
| `CortexRail` | `CortexRail` | Shared component directory |

**Database migration approach:**
- Add a new migration (`441_rename_cortex_to_cortex.sql`) that renames all `cortex_*` tables to `cortex_*`
- Use `ALTER TABLE cortex_X RENAME TO cortex_X` for each table
- This preserves existing data for anyone who migrates from a prior version

**Execution strategy:**
1. Rename directories first (`mv src/cortex src/cortex`, `mv web/cortex web/cortex`, etc.)
2. Global find-and-replace across all files (case-sensitive passes: `Cortex→Cortex`, `cortex→cortex`, `CORTEX→CORTEX`)
3. Update `package.json` names and scripts in renamed portals
4. Update `server.ts` imports and route registrations
5. Update `routeMap.ts` route entries
6. Update Docker Compose service names
7. Add DB rename migration
8. Verify build + tests pass

**Timing:** Execute as the FIRST step of Phase 1, before commerce removal. This avoids doing the rename on files that will be deleted anyway, and the rename is a clean mechanical operation that's easiest to verify in isolation.

---

## 5. Open-Source Scaffolding

### 5.1 Root-Level Files

| File | Purpose |
|------|---------|
| `LICENSE` | Apache 2.0 full text |
| `README.md` | Project overview, quick start, architecture link |
| `CONTRIBUTING.md` | Contribution guide, code of conduct, PR process |
| `ARCHITECTURE.md` | System map — portals, services, data flow |
| `docker-compose.yml` | One-command full platform startup |
| `Dockerfile` | Multi-stage Node 20 build for backend |
| `.env.example` | All env vars with safe defaults |

### 5.2 README Structure

1. One-paragraph description
2. Screenshot/diagram of portal constellation
3. Quick start (Docker — 4 commands)
4. Local development setup
5. Architecture overview (link)
6. What's included (Cortex AI, RIP engine, Chroma Studio, trust system)
7. Contributing (link)
8. License

### 5.3 Docker Compose

```yaml
services:
  api:
    build: .
    ports: ["3000:3000"]
    volumes: ["./db:/app/db"]
    env_file: .env

  cortex:
    build:
      context: .
      dockerfile: web/cortex/Dockerfile
    ports: ["3960:3960"]

  cortex-lab:
    build:
      context: .
      dockerfile: web/cortex-lab/Dockerfile
    ports: ["3965:3965"]

  chroma:
    build:
      context: .
      dockerfile: web/chroma-portal/Dockerfile
    ports: ["3970:3970"]

  eagle-portal:
    build:
      context: .
      dockerfile: web/eagle-portal/Dockerfile
    ports: ["3980:3980"]

  eagle-customer:
    build:
      context: .
      dockerfile: web/eagle-customer/Dockerfile
    ports: ["3985:3985"]

  marketplace:
    build:
      context: .
      dockerfile: web/marketplace/Dockerfile
    ports: ["3990:3990"]

  arc-community:
    build:
      context: .
      dockerfile: web/arc-community/Dockerfile
    ports: ["3995:3995"]
```

Note: Additional portals (admin, artist-portal, developer-portal, etc.) can be added to compose as needed. The core set above covers the primary user-facing surfaces.

### 5.4 Environment Defaults

All core functionality works with zero external API keys. Optional integrations:
- `OPENAI_API_KEY` — Cortex LLM features (degrades gracefully)
- `GMAIL_*` — Cortex email integration
- LCMS2 native bindings — RIP color management (JS fallback available)

### 5.5 Seed Data

`npm run seed` populates the database with:
- Sample master artworks with fingerprints
- Demo ICC profiles and print presets
- Example site topology (printer fleet)
- Sample CMS sessions and edit graphs
- Demo user accounts with various capability sets

---

## 6. Developer Experience

### 6.1 Docker Path (Try It)

```bash
git clone https://github.com/efa-arc/arc-platform.git
cd arc-platform
cp .env.example .env
docker compose up
```

Browser opens to `localhost:3000` health dashboard with links to all portals.

### 6.2 Local Dev Path (Contribute)

```bash
git clone https://github.com/efa-arc/arc-platform.git
cd arc-platform
nvm use                    # Node 20 via .nvmrc
npm install
npm run migrate            # SQLite setup
npm run seed               # Demo data
npm run dev                # API + all portals
```

### 6.3 Testing

```bash
# Backend (node:test)
NODE_ENV=test node --test $(find tests -name '*.test.ts' | sort)

# Frontend (Vitest)
cd web && npx vitest run

# E2E (Playwright)
npx playwright test
```

---

## 7. Execution Phases

### Phase 0: Legal Prep (Pre-code)
1. File provisional patent on provenance chain (AIx → fingerprint → attestation → policy enforcement)
2. Confirm `efa-arc` GitHub org is ready for public repo

### Phase 1: Rename & Commerce Removal
1. Create `open-source-prep` branch from `main`
2. **Cortex → Cortex rename** (Section 4.9) — directories, files, all occurrences, DB migration
3. Verify build + tests pass after rename (catch any missed references)
4. Delete commerce route files (Section 3.1)
3. Delete commerce service files (Section 3.2)
4. Delete commerce job files (Section 3.3)
5. Delete commerce schema/type files (Section 3.4)
6. Delete commerce test files (Section 3.5)
7. Delete `web/eagle-merch/` portal (Section 3.6)
8. Strip commerce pages from remaining portals (Section 3.7)
9. Surgery on `server.ts` (Section 3.8)
10. Surgery on `webhooks.ts` (Section 4.4)
11. Surgery on `chromaBooking.ts` (Section 4.5)
12. Surgery on `printOrders.ts` (Section 4.6)
13. Cross-cutting cleanup: routeMap, capabilities, OpenAPI spec, config validation, event helpers (Section 3.9)
14. Clean shared API client and types (Section 3.9)
15. Remove `stripe` and commerce-only packages from `package.json` (Section 3.9)
16. Remove vendor ICC profiles, add sRGB reference profile, add `data/icc/README.md` (Section 4.8)
17. Add graceful fallback for missing ICC profiles in profile resolver code (Section 4.8)
18. Fix all remaining broken imports

### Phase 2: Verification
1. `npm install` — no broken imports
2. `npm run build:app` — TypeScript compiles clean
3. Backend tests pass (remaining ~2,400+ tests)
4. Frontend builds (`next build` on each portal)
5. Frontend tests pass (remaining tests)
6. Manual smoke: API boots, portals load, Cortex chat works, Chroma Studio opens, RIP pipeline processes

### Phase 3: Open-Source Scaffolding
1. Add Apache 2.0 `LICENSE`
2. Write `README.md`
3. Write `CONTRIBUTING.md`
4. Write `ARCHITECTURE.md`
5. Create `docker-compose.yml` + `Dockerfile` + portal Dockerfiles
6. Create `.env.example` with safe defaults
7. Create `npm run seed` command
8. Secret scrubbing pass:
   - Run `gitleaks` or `trufflehog` on the working tree
   - Search for hardcoded internal domains, API endpoints, org-specific URLs
   - Verify no `.env` files or credentials in source files
9. Add `.github/ISSUE_TEMPLATE/` and PR template

### Phase 4: Publish (Fresh History)

**Decision:** The private repo's git history contains API key patterns in deployment docs (`sk-proj-` in `DEPLOYMENT_CHECKLIST.md`). To guarantee zero key leakage, squash the entire `open-source-prep` branch into a single commit before pushing. Commit history of a private monolith isn't useful to open-source contributors.

1. Create `arc-platform` public repo under `efa-arc` org
2. Create orphan branch (`git checkout --orphan release-clean`), stage all files, squash commit
3. Verify squashed commit contains no secrets (`grep` for key patterns)
4. Push to public repo
5. Tag `v1.0.0`
6. Verify Docker Compose works from clean clone

---

## 8. Ongoing Maintenance

**Development flow:**
- Continue feature development in private `arc-core` repo (commerce intact)
- Cherry-pick / merge non-commerce commits to public `arc-platform`
- Community PRs land in public repo, pull back to private

**Sync cadence:** Weekly or per-feature, not continuous. Accept some lag between repos.

**Known risk:** Cherry-picking across divergent repos becomes unsustainable at scale. Plan to evaluate the feature-flag approach (`ARC_EDITION=community|enterprise` build-time flag) within 3 months of launch. If sync burden exceeds 2 hours/week, migrate to single-repo with edition flags.

---

## 9. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Broken imports after commerce removal | Phase 2 full build + test verification |
| Secrets in git history | Fresh history (orphan branch squash) — zero history from private repo pushed to public |
| Commerce logic leaks into open repo | Exhaustive file inventory in this spec; review before publish |
| Fork drift between private and public | Weekly sync; escalate to feature-flag approach if >2hr/week |
| Provenance chain copied without attribution | Apache 2.0 requires attribution; provisional patent as backstop |
| Poor first impression (broken setup) | Docker Compose + seed data ensures working out-of-box experience |
| Print production routes break without pricing | Surgery replaces pricing calls with null values (Section 4.6) |
| Webhook route crashes on deleted imports | Explicit webhook surgery plan (Section 4.4) |
| Chroma booking crashes without Stripe | Checkout handler stripped, availability/holds remain (Section 4.5) |
