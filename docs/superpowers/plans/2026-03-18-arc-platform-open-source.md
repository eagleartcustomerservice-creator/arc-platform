# ARC Platform Open-Source Release — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prepare arc-core for public open-source release as `arc-platform` under Apache 2.0, by renaming Cortex → Cortex, removing the commerce layer, adding open-source scaffolding, and verifying the platform boots cleanly.

**Architecture:** Fork-based approach — surgery on a new branch (`open-source-prep`), removing commerce files and renaming the AI system. No stubs or feature flags; clean deletion. All DB migrations kept in sequence (empty commerce tables are harmless). Vendor ICC profiles removed, replaced with freely-licensed alternatives.

**Tech Stack:** Fastify 5, Next.js 15, React 19, SQLite (better-sqlite3), TypeScript, Node 20

**Spec:** `docs/superpowers/specs/2026-03-18-arc-platform-open-source-design.md`

---

## Task Group A: Branch Setup

### Task 1: Create open-source-prep branch

**Files:**
- None (git operation only)

- [ ] **Step 1: Create and switch to branch**

```bash
git checkout main
git pull origin main
git checkout -b open-source-prep
```

- [ ] **Step 2: Verify branch**

```bash
git branch --show-current
```

Expected: `open-source-prep`

---

## Task Group B: Cortex Rename (Phase 1a)

The Cortex → Cortex rename has ~3,750 occurrences across ~402 files. Execute as mechanical find-and-replace BEFORE commerce removal to avoid wasting effort on files that will be deleted.

### Task 2: Rename backend directories

**Files:**
- Rename: `src/cortex/` → `src/cortex/`
- Rename: `src/services/cortex/` → `src/services/cortex/`
- Rename: `tests/cortex/` → `tests/cortex/`
- Rename: `src/schemas/cortexProvenance.ts` → `src/schemas/cortexProvenance.ts`

- [ ] **Step 1: Move backend directories**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git mv src/cortex src/cortex
git mv src/services/cortex src/services/cortex
git mv tests/cortex tests/cortex
git mv src/schemas/cortexProvenance.ts src/schemas/cortexProvenance.ts
```

- [ ] **Step 2: Rename cortex route files**

```bash
git mv src/routes/cortex.ts src/routes/cortex.ts
```

- [ ] **Step 3: Rename all cortex-prefixed route files in src/cortex/routes/**

```bash
cd src/cortex/routes
for f in cortex.*.ts; do
  git mv "$f" "$(echo "$f" | sed 's/cortex/cortex/g')"
done
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
```

- [ ] **Step 4: Commit directory renames**

```bash
git add -A && git commit -m "refactor: rename cortex → cortex backend directories"
```

### Task 3: Rename frontend directories

**Files:**
- Rename: `web/cortex/` → `web/cortex/`
- Rename: `web/cortex-lab/` → `web/cortex-lab/`
- Rename: `web/cortex-dashboard/` → `web/cortex-dashboard/`

- [ ] **Step 1: Move frontend directories**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git mv web/cortex web/cortex
git mv web/cortex-lab web/cortex-lab
git mv web/cortex-dashboard web/cortex-dashboard
```

- [ ] **Step 2: Rename nested cortex-lab duplicate if present**

```bash
if [ -d "web/cortex-lab/web/cortex-lab" ]; then
  git mv web/cortex-lab/web/cortex-lab web/cortex-lab/web/cortex-lab
fi
```

- [ ] **Step 3: Update package.json names in renamed portals**

In `web/cortex/package.json`: change `"name"` from `"cortex"` to `"cortex"` and dev script port label.
In `web/cortex-lab/package.json`: change `"name"` from `"cortex-lab"` to `"cortex-lab"`.
In `web/cortex-dashboard/package.json`: change `"name"` from `"cortex-dashboard"` to `"cortex-dashboard"`.

- [ ] **Step 4: Commit frontend directory renames**

```bash
git add -A && git commit -m "refactor: rename cortex → cortex frontend directories"
```

### Task 4: Global find-and-replace — all file contents

**Files:**
- All ~402 files containing `cortex`, `Cortex`, or `CORTEX`

This is a mechanical three-pass replacement. Order matters: longest/most-specific first to avoid partial replacements.

**Platform note:** The `sed -i ''` syntax is macOS BSD sed. On Linux, use `sed -i` (without the empty string). All commands below use macOS syntax.

- [ ] **Step 0: Dry-run — count occurrences before replacement**

```bash
echo "CORTEX: $(grep -r 'CORTEX' --include='*.ts' --include='*.tsx' --include='*.js' --include='*.sql' --include='*.md' --include='*.json' . --exclude-dir=node_modules --exclude-dir=.git | wc -l)"
echo "Cortex: $(grep -r 'Cortex' --include='*.ts' --include='*.tsx' --include='*.js' --include='*.sql' --include='*.md' --include='*.json' . --exclude-dir=node_modules --exclude-dir=.git | wc -l)"
echo "cortex: $(grep -r 'cortex' --include='*.ts' --include='*.tsx' --include='*.js' --include='*.sql' --include='*.md' --include='*.json' . --exclude-dir=node_modules --exclude-dir=.git | wc -l)"
```

Record counts. After all three passes, re-run and verify counts drop to 0.

- [ ] **Step 1: Replace `CORTEX` → `CORTEX` (constants, env vars)**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
find . -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' -o -name '*.json' -o -name '*.sql' -o -name '*.md' -o -name '*.html' -o -name '*.css' -o -name '*.yaml' -o -name '*.yml' \) \
  -not -path './node_modules/*' -not -path './.git/*' -not -path './web/node_modules/*' \
  -exec sed -i '' 's/CORTEX/CORTEX/g' {} +
```

- [ ] **Step 2: Replace `Cortex` → `Cortex` (class names, component names, UI labels)**

```bash
find . -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' -o -name '*.json' -o -name '*.sql' -o -name '*.md' -o -name '*.html' -o -name '*.css' -o -name '*.yaml' -o -name '*.yml' \) \
  -not -path './node_modules/*' -not -path './.git/*' -not -path './web/node_modules/*' \
  -exec sed -i '' 's/Cortex/Cortex/g' {} +
```

- [ ] **Step 3: Replace `cortex` → `cortex` (file refs, variable names, routes, CSS classes)**

```bash
find . -type f \( -name '*.ts' -o -name '*.tsx' -o -name '*.js' -o -name '*.mjs' -o -name '*.json' -o -name '*.sql' -o -name '*.md' -o -name '*.html' -o -name '*.css' -o -name '*.yaml' -o -name '*.yml' \) \
  -not -path './node_modules/*' -not -path './.git/*' -not -path './web/node_modules/*' \
  -exec sed -i '' 's/cortex/cortex/g' {} +
```

- [ ] **Step 4: Fix import paths that reference old directory names**

The `sed` replacements handle content, but import paths like `'../cortex/index.js'` are now at `'../cortex/index.js'` — the sed already fixed these since the directory was also renamed. Verify with:

```bash
grep -r "cortex" --include='*.ts' --include='*.tsx' --include='*.js' --include='*.mjs' \
  -l . --exclude-dir=node_modules --exclude-dir=.git | head -20
```

Expected: 0 matches (or only within string literals that are acceptable, like old git commit messages in docs).

- [ ] **Step 5: Update `web/package.json` workspace references**

The root `web/package.json` likely references `cortex`, `cortex-lab`, `cortex-dashboard` in its workspaces array. The sed should have caught these, but verify.

- [ ] **Step 6: Update `scripts/dev-all.mjs`** if it references cortex ports/directories.

- [ ] **Step 7: Commit global rename**

```bash
git add -A && git commit -m "refactor: global cortex → cortex rename across all file contents"
```

### Task 5: Add database rename migration

**Files:**
- Create: `db/migrations/441_rename_cortex_to_cortex.sql`

- [ ] **Step 1: Create the migration**

```sql
-- 441_rename_cortex_to_cortex.sql
-- Rename all cortex_* tables to cortex_* for open-source release (Cortex → Cortex rebrand)

ALTER TABLE cortex_runs RENAME TO cortex_runs;
ALTER TABLE cortex_actions RENAME TO cortex_actions;
ALTER TABLE cortex_receipts RENAME TO cortex_receipts;
ALTER TABLE cortex_email_items RENAME TO cortex_email_items;
ALTER TABLE cortex_drafts RENAME TO cortex_drafts;
ALTER TABLE cortex_prefs RENAME TO cortex_prefs;
ALTER TABLE cortex_recommendation_links RENAME TO cortex_recommendation_links;
ALTER TABLE cortex_risk_assessments RENAME TO cortex_risk_assessments;
ALTER TABLE cortex_case_files RENAME TO cortex_case_files;
ALTER TABLE cortex_poq_certificates RENAME TO cortex_poq_certificates;
ALTER TABLE cortex_audit_events RENAME TO cortex_audit_events;
ALTER TABLE cortex_policy_decisions RENAME TO cortex_policy_decisions;
ALTER TABLE cortex_workflow_executions RENAME TO cortex_workflow_executions;
ALTER TABLE cortex_policy_rules RENAME TO cortex_policy_rules;
ALTER TABLE cortex_traces RENAME TO cortex_traces;
ALTER TABLE cortex_tool_invocations RENAME TO cortex_tool_invocations;
ALTER TABLE cortex_evidence RENAME TO cortex_evidence;
ALTER TABLE cortex_evidence_links RENAME TO cortex_evidence_links;
ALTER TABLE cortex_audit_chain RENAME TO cortex_audit_chain;
ALTER TABLE cortex_identity_graph RENAME TO cortex_identity_graph;
ALTER TABLE cortex_memory_short RENAME TO cortex_memory_short;
ALTER TABLE cortex_memory_long RENAME TO cortex_memory_long;
ALTER TABLE cortex_memory_patterns RENAME TO cortex_memory_patterns;
ALTER TABLE cortex_authenticity_scores RENAME TO cortex_authenticity_scores;
ALTER TABLE cortex_market_scores RENAME TO cortex_market_scores;
ALTER TABLE cortex_perception_results RENAME TO cortex_perception_results;
ALTER TABLE cortex_intake_runs RENAME TO cortex_intake_runs;
ALTER TABLE cortex_supervised_executions RENAME TO cortex_supervised_executions;
ALTER TABLE cortex_escalations RENAME TO cortex_escalations;
ALTER TABLE cortex_evidence_checkpoints RENAME TO cortex_evidence_checkpoints;
ALTER TABLE cortex_anomalies RENAME TO cortex_anomalies;
ALTER TABLE cortex_operational_memory RENAME TO cortex_operational_memory;
ALTER TABLE cortex_asset_memory RENAME TO cortex_asset_memory;
ALTER TABLE cortex_governance_memory RENAME TO cortex_governance_memory;
ALTER TABLE cortex_market_intelligence RENAME TO cortex_market_intelligence;
ALTER TABLE cortex_agent_state RENAME TO cortex_agent_state;
ALTER TABLE cortex_agent_events RENAME TO cortex_agent_events;
ALTER TABLE cortex_agent_coordination RENAME TO cortex_agent_coordination;
ALTER TABLE cortex_goals RENAME TO cortex_goals;
ALTER TABLE cortex_goal_dependencies RENAME TO cortex_goal_dependencies;
ALTER TABLE cortex_memory_vectors RENAME TO cortex_memory_vectors;
ALTER TABLE cortex_execution_experiences RENAME TO cortex_execution_experiences;
ALTER TABLE cortex_strategy_performance RENAME TO cortex_strategy_performance;
```

- [ ] **Step 2: Decision — skip migration 441 for open-source repo**

Task 4's global sed already renamed `cortex_*` → `cortex_*` in all existing migration `.sql` files. The earlier migrations now CREATE `cortex_*` tables directly. Anyone cloning the open-source repo gets `cortex_*` tables from fresh migrations — no rename migration needed.

Do NOT create `441_rename_cortex_to_cortex.sql`. It would fail on fresh installs (old table names don't exist). This migration is only needed in the private `arc-core` repo for upgrading existing databases.

- [ ] **Step 3: Commit**

```bash
git add -A && git commit -m "refactor: cortex rename complete — directories, contents, migrations"
```

### Task 6: Verify rename — build check

- [ ] **Step 1: Install dependencies**

```bash
npm install
```

- [ ] **Step 2: TypeScript compile check**

```bash
npm run build:app 2>&1 | tail -20
```

Expected: Clean compile, 0 errors. If errors, fix missed renames.

- [ ] **Step 3: Grep for any remaining cortex references**

```bash
grep -ri "cortex" --include='*.ts' --include='*.tsx' --include='*.js' \
  -l . --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=web/node_modules | \
  grep -v 'docs/' | grep -v 'MEMORY' | head -30
```

Expected: 0 results in source code (docs mentioning "formerly Cortex" are fine).

- [ ] **Step 4: Fix any remaining references and commit**

```bash
git add -A && git commit -m "fix: resolve remaining cortex references after cortex rename"
```

---

## Task Group C: Commerce Removal (Phase 1b)

### Task 7: Delete commerce route files

**Files to delete (~30 files):**

- [ ] **Step 1: Delete payment/payout routes**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
git rm src/routes/payments.ts src/routes/payouts.ts src/routes/payoutMonitoring.ts
```

- [ ] **Step 2: Delete billing routes**

```bash
git rm src/routes/billing.ts src/routes/adminBilling.ts src/routes/adminCreditNotes.ts \
  src/routes/adminRecurring.ts src/routes/adminReports.ts
```

- [ ] **Step 3: Delete business management routes**

```bash
git rm src/routes/adminEstimates.ts src/routes/adminExpenses.ts src/routes/adminTaxRates.ts \
  src/routes/adminCustomers.ts
```

Delete if they exist (may not be wired):
```bash
git rm -f src/routes/adminVendors.ts src/routes/adminProducts.ts \
  src/routes/adminProductCategories.ts src/routes/adminPurchaseOrders.ts 2>/dev/null; true
```

- [ ] **Step 4: Delete pricing routes**

```bash
git rm src/routes/pricing.ts src/routes/marketplacePricing.ts src/routes/digitalTokenPricing.ts
git rm -f src/routes/printPricing.ts src/routes/printCOGS.ts 2>/dev/null; true
```

- [ ] **Step 5: Delete order/marketplace/settlement routes**

```bash
git rm src/routes/manualSettlement.ts src/routes/financials.ts \
  src/routes/marketplace.ts src/routes/secondaryMarketplace.ts src/routes/listings.ts
```

- [ ] **Step 6: Delete fractional ownership routes**

```bash
git rm src/routes/fractionalOwnership.ts src/routes/fractionalOwnershipStats.ts
```

- [ ] **Step 7: Delete merch routes (dead code)**

```bash
git rm -f src/routes/eagleMerch.ts src/routes/eagleMerchAccount.ts \
  src/routes/eagleMerchB2b.ts 2>/dev/null; true
```

- [ ] **Step 8: Delete webhooks.ts (100% commerce — per spec Section 4.4 fallback)**

Inspected `webhooks.ts`: 576 lines, imports StripeServiceImpl, MarketplaceService, DisputeService, LedgerService, BillingService, ChromaWebhookService, payoutFreeze. Contains only two handlers: `POST /webhooks/stripe` and `POST /webhooks/stripe/chroma`. No provider webhooks exist in this file. Per spec Section 4.4: "If provider webhooks don't exist or are also commerce-dependent, delete the entire file."

```bash
git rm src/routes/webhooks.ts
```

- [ ] **Step 9: Commit**

```bash
git commit -m "remove: delete commerce route files (payments, billing, pricing, marketplace, webhooks)"
```

### Task 8: Delete commerce service files

**Files to delete (~35 files):**

- [ ] **Step 1: Delete payment services**

```bash
git rm -f src/services/stripe.ts src/services/stripe-impl.ts src/services/paymentSplits.ts \
  src/services/payout.ts src/services/payoutFreeze.ts src/services/payoutJobs.ts \
  src/services/payoutMonitoring.ts src/services/reconciliation.ts 2>/dev/null; true
```

- [ ] **Step 2: Delete billing services**

```bash
git rm -f src/services/billingService.ts src/services/billingEmail.ts src/services/taxService.ts \
  src/services/taxAndShipping.ts src/services/ledger.ts src/services/creditNoteService.ts \
  src/services/recurringInvoiceService.ts src/services/financialReportService.ts 2>/dev/null; true
```

- [ ] **Step 3: Delete pricing services**

```bash
git rm -f src/services/pricingEngine.ts src/services/printPricing.ts \
  src/services/printPricingService.ts src/services/printPricing.config.ts \
  src/services/printCOGS.ts src/services/marketplacePricing.ts \
  src/services/tokenPricing.ts src/services/digitalTokenPricing.ts 2>/dev/null; true
```

- [ ] **Step 4: Delete marketplace/order services**

```bash
git rm -f src/services/marketplace.ts src/services/fractionalOwnership.ts \
  src/services/orderMatchingEngine.ts src/services/purchaseOrderService.ts \
  src/services/estimateService.ts src/services/richQuote.ts 2>/dev/null; true
```

- [ ] **Step 5: Delete business management services**

```bash
git rm -f src/services/productService.ts src/services/productRecommendationService.ts \
  src/services/vendorService.ts src/services/customerService.ts \
  src/services/expenseService.ts src/services/inventoryService.ts \
  src/services/inventoryManager.ts 2>/dev/null; true
```

- [ ] **Step 6: Delete commerce checkout/financial services**

```bash
git rm -f src/services/chromaCheckout.ts src/services/chromaWebhook.ts \
  src/services/revenue.ts src/services/disputeService.ts 2>/dev/null; true
```

**Note:** `src/services/ownershipWallet.ts` is KEPT — it handles wallet lifecycle, holdings, and ownership transfer which are trust/provenance concerns, not commerce. The `ownershipWalletRoutes` registration in server.ts also stays.

- [ ] **Step 7: Delete commerce jobs**

```bash
git rm -f src/jobs/financialCron.ts src/jobs/recurringInvoiceScheduler.ts \
  src/jobs/dunningScheduler.ts src/jobs/billingIntegritySweep.ts 2>/dev/null; true
```

- [ ] **Step 8: Delete commerce schemas and types**

```bash
git rm -f src/types/pricing.ts \
  src/schemas/payments.ts src/schemas/pricing.ts src/schemas/marketplace.ts \
  src/schemas/billing.ts src/schemas/customers.ts src/schemas/purchaseOrders.ts \
  src/schemas/products.ts src/schemas/vendors.ts src/schemas/expenses.ts \
  src/schemas/creditNotes.ts src/schemas/financials.ts src/schemas/recurringInvoices.ts \
  src/schemas/reports.ts src/schemas/taxRates.ts 2>/dev/null; true
```

- [ ] **Step 9: Commit**

```bash
git commit -m "remove: delete commerce service, job, schema, and type files"
```

### Task 9: Delete commerce test files

- [ ] **Step 1: Delete commerce route tests**

```bash
git rm -f tests/routes/payments.test.ts tests/routes/payouts.test.ts \
  tests/routes/billing.test.ts tests/routes/pricing.test.ts \
  tests/routes/printPricing.test.ts tests/routes/digitalTokenPricing.test.ts \
  tests/routes/marketplacePricing.test.ts tests/routes/marketplace.test.ts \
  tests/routes/fractionalOwnership.test.ts tests/routes/fractionalOwnershipStats.test.ts \
  tests/routes/adminPurchaseOrders.test.ts tests/routes/adminPurchaseOrdersEnhanced.test.ts \
  tests/routes/adminBillingEnhanced.test.ts tests/routes/adminCustomersEnhanced.test.ts \
  tests/routes/webhooks-refund.test.ts tests/routes/printOrders.test.ts 2>/dev/null; true
```

- [ ] **Step 2: Delete commerce service tests**

```bash
git rm -f tests/services/billingService.test.ts tests/services/billingService-tax.test.ts \
  tests/services/billingEmail.test.ts tests/services/paymentSplits.test.ts \
  tests/services/pricingEngine.test.ts tests/services/printPricing.test.ts \
  tests/services/printPricingService.test.ts tests/services/tokenPricing.test.ts \
  tests/services/marketplacePricing.test.ts tests/services/marketplace.test.ts \
  tests/services/fractionalOwnership.test.ts tests/services/orderMatchingEngine.test.ts \
  tests/services/orderMatchingEngine-isolated.test.ts tests/services/orderMatchingEngine-debug.test.ts \
  tests/services/orderMatching-simple.test.ts tests/services/orderMatching-minimal.test.ts \
  tests/services/orderMatching-debug.test.ts tests/services/canvasPricing.test.ts \
  tests/services/dynamicPricing.test.ts tests/services/inventoryAutoReorder.test.ts \
  tests/services/stripeContract.test.ts tests/services/stripeImpl.test.ts \
  tests/services/stripeLoader.test.ts tests/services/stripeStub.test.ts \
  tests/services/payoutJobs.test.ts tests/services/printOrderHook.test.ts 2>/dev/null; true
```

- [ ] **Step 3: Delete commerce flow/e2e/job tests**

```bash
git rm -f tests/flows/payment.test.ts tests/e2e/marketplace-checkout.test.ts \
  tests/e2e/artist-earnings.test.ts tests/jobs/billingIntegritySweep.test.ts \
  tests/jobs/walletBalanceMonitor.test.ts 2>/dev/null; true
```

- [ ] **Step 4: Commit**

```bash
git commit -m "remove: delete commerce test files"
```

### Task 10: Delete eagle-merch portal

- [ ] **Step 1: Delete entire portal**

```bash
rm -rf web/eagle-merch && git add -A
```

- [ ] **Step 2: Remove from web/package.json workspaces if referenced**

Check `web/package.json` for eagle-merch workspace entry and remove if present.

- [ ] **Step 3: Commit**

```bash
git commit -m "remove: delete eagle-merch portal (commerce storefront)"
```

### Task 11: Strip commerce pages from remaining portals

- [ ] **Step 1: Strip eagle-portal commerce pages**

```bash
rm -rf web/eagle-portal/app/billing web/eagle-portal/app/credit-notes \
  web/eagle-portal/app/customers web/eagle-portal/app/products \
  web/eagle-portal/app/product web/eagle-portal/app/purchase-orders \
  web/eagle-portal/app/estimates web/eagle-portal/app/expenses \
  web/eagle-portal/app/vendors web/eagle-portal/app/recurring \
  web/eagle-portal/app/tax-rates web/eagle-portal/app/reports
git add -A
```

- [ ] **Step 2: Strip eagle-customer commerce pages**

```bash
rm -rf web/eagle-customer/app/checkout web/eagle-customer/app/orders \
  web/eagle-customer/app/invoices web/eagle-customer/app/quotes \
  web/eagle-customer/app/reorder
git add -A
```

- [ ] **Step 3: Strip chroma-portal commerce pages**

```bash
rm -rf web/chroma-portal/app/book/checkout \
  web/chroma-portal/app/billing web/chroma-portal/app/credit-notes \
  web/chroma-portal/app/customers web/chroma-portal/app/estimates \
  web/chroma-portal/app/expense-categories web/chroma-portal/app/expenses \
  web/chroma-portal/app/financials web/chroma-portal/app/orders \
  web/chroma-portal/app/products web/chroma-portal/app/purchase-orders \
  web/chroma-portal/app/recurring web/chroma-portal/app/reports \
  web/chroma-portal/app/tax-rates web/chroma-portal/app/vendors
git add -A
```

- [ ] **Step 4: Strip marketplace commerce pages**

```bash
rm -rf web/marketplace/app/checkout web/marketplace/app/cart \
  web/marketplace/app/orders web/marketplace/app/earn
git rm -f web/marketplace/components/print/PriceBreakdown.tsx \
  web/marketplace/components/print/BulkDiscountCalculator.tsx 2>/dev/null; true
git add -A
```

- [ ] **Step 5: Strip gallery-exchange and arc-exchange commerce pages**

```bash
rm -rf web/gallery-exchange/app/orders web/arc-exchange/app/orders 2>/dev/null; true
git add -A
```

- [ ] **Step 6: Commit**

```bash
git commit -m "remove: strip commerce pages from eagle-portal, eagle-customer, chroma-portal, marketplace"
```

### Task 12: Surgery on server.ts

**File:** `src/server.ts`

This is the most critical surgery. Remove commerce imports, service decorations, route registrations, and job startups.

- [ ] **Step 1: Remove commerce route imports**

Remove these import lines (after cortex rename, the line numbers may have shifted — search by content):

```
import marketplaceRoutes from './routes/marketplace.js';
import listingsRoutes from './routes/listings.js';
import manualSettlementRoutes from './routes/manualSettlement.js';
import financialsRoutes from './routes/financials.js';
import payoutMonitoringRoutes from './routes/payoutMonitoring.js';
import printCOGSRoutes from './routes/printCOGS.js';
import marketplacePricingRoutes from './routes/marketplacePricing.js';
import digitalTokenPricingRoutes from './routes/digitalTokenPricing.js';
import pricingRoutes from './routes/pricing.js';
import paymentRoutes from './routes/payments.js';
import payoutsRoutes from './routes/payouts.js';
import fractionalOwnershipRoutes from './routes/fractionalOwnership.js';
import fractionalOwnershipStatsRoutes from './routes/fractionalOwnershipStats.js';
import secondaryMarketplaceRoutes from './routes/secondaryMarketplace.js';
import billingRoutes from './routes/billing.js';
import adminBillingRoutes from './routes/adminBilling.js';
import adminEstimateRoutes from './routes/adminEstimates.js';
import adminCreditNoteRoutes from './routes/adminCreditNotes.js';
import adminCustomerRoutes from './routes/adminCustomers.js';
import adminTaxRateRoutes from './routes/adminTaxRates.js';
import adminRecurringRoutes from './routes/adminRecurring.js';
import adminExpenseRoutes from './routes/adminExpenses.js';
import adminReportRoutes from './routes/adminReports.js';
```

Also remove the webhooks import:
```
import webhooksRoutes from './routes/webhooks.js';
```

- [ ] **Step 2: Remove commerce service imports and decorations**

Remove import lines for:
- `StripeServiceImpl` / stripe service creation
- `BillingService` / billingService creation
- `BillingEmailService` / billingEmail creation
- `TaxService` / taxService creation
- `RecurringInvoiceService` / recurringService creation
- `ChromaCheckoutService` / chromaCheckoutService creation
- `ChromaWebhookService` / chromaWebhookService creation
- `LedgerService` if imported

Remove decoration lines:
```
app.decorate('stripe', stripeService);
app.decorate('taxService', taxServiceInstance);
app.decorate('billingService', billingServiceInstance);
app.decorate('billingEmail', new BillingEmailService(...));
app.decorate('recurringInvoiceService', recurringServiceInstance);
app.decorate('chromaCheckoutService', new ChromaCheckoutService(...));
app.decorate('chromaWebhookService', new ChromaWebhookService(...));
```

- [ ] **Step 3: Remove commerce route registrations**

Remove these `v1.register` lines:
```
await v1.register(listingsRoutes);
await v1.register(marketplaceRoutes);
await v1.register(manualSettlementRoutes);
await v1.register(printCOGSRoutes);
await v1.register(marketplacePricingRoutes);
await v1.register(digitalTokenPricingRoutes);
await v1.register(pricingRoutes);
await v1.register(paymentRoutes);
await v1.register(payoutsRoutes);
await v1.register(fractionalOwnershipRoutes);
await v1.register(fractionalOwnershipStatsRoutes);
await v1.register(secondaryMarketplaceRoutes);
await v1.register(billingRoutes);
await v1.register(adminBillingRoutes);
await v1.register(adminEstimateRoutes);
await v1.register(adminCreditNoteRoutes);
await v1.register(adminCustomerRoutes);
await v1.register(adminTaxRateRoutes);
await v1.register(adminRecurringRoutes);
await v1.register(adminExpenseRoutes);
await v1.register(adminReportRoutes);
await v1.register(payoutMonitoringRoutes);
await v1.register(financialsRoutes);
```

Also remove root-level webhooks registration:
```
await app.register(webhooksRoutes);
```

- [ ] **Step 4: Remove commerce job startups**

Remove the blocks for:
- `FinancialCronJobs` import, construction, `.start()`, and stoppableJobs push
- `RecurringInvoiceScheduler` import, construction, `.start()`, and stoppableJobs push
- `DunningScheduler` import, construction, `.start()`, and stoppableJobs push
- `BillingIntegritySweep` import, construction, `.start()`, and stoppableJobs push

Also remove any variable declarations for billing/payout services used only in job setup.

- [ ] **Step 5: Verify server.ts compiles**

```bash
npm run build:app 2>&1 | head -30
```

Fix any remaining broken references. (Note: `npx tsc --noEmit src/server.ts` won't work — TypeScript needs the full project config. Use `npm run build:app` which uses `tsconfig.app.json`.)

- [ ] **Step 6: Commit**

```bash
git add src/server.ts && git commit -m "remove: strip commerce from server.ts (imports, decorations, routes, jobs)"
```

**Note:** The `cortexPlugin` registration (`v1.register(cortexPlugin)`) and `cortexRoutes` registration are NOT commerce — they STAY. Do not remove these.

### Task 12a: Surgery on chromaBooking.ts (spec Section 4.5)

**File:** `src/routes/chromaBooking.ts`

This route imports `ChromaCheckoutService` for the checkout handler. The availability, holds, and intake handlers are NOT commerce and stay.

- [ ] **Step 1: Read the file and identify the checkout handler**

Find the handler that references `ChromaCheckoutService` or `fastify.stripe` (likely a `POST /checkout` or `POST /book` endpoint).

- [ ] **Step 2: Remove the checkout handler**

Delete the route handler function that processes payments. Remove the `ChromaCheckoutService` import.

- [ ] **Step 3: Remove any `fastify.stripe` references**

If the file references `(fastify as any).stripe` or similar, remove those code paths.

- [ ] **Step 4: Verify remaining handlers work**

The availability, holds, intake, and booking list handlers should have no commerce dependencies.

- [ ] **Step 5: Commit**

```bash
git add src/routes/chromaBooking.ts && git commit -m "remove: strip checkout/payment handler from chromaBooking (keep availability/holds)"
```

### Task 13: Cross-cutting cleanup

**Files:**
- Modify: `src/routes/routeMap.ts`
- Modify: `src/auth/capabilities.ts`
- Modify: `src/openapi/spec.ts`
- Modify: `src/config/validate.ts`
- Modify: `src/routes/printOrders.ts` (if it imports pricing)
- Modify: `web/shared/lib/api-client.ts`
- Modify: `web/shared/lib/types.ts`
- Modify: `package.json`

- [ ] **Step 1: Clean routeMap.ts**

Remove all route entries for deleted commerce routes (payments, billing, marketplace, pricing, listings, fractional ownership, etc.). These are stale references to non-existent route handlers.

- [ ] **Step 2: Clean capabilities.ts**

Remove dead commerce capability constants: any with `PAYMENTS_`, `PAYOUTS_`, `MARKETPLACE_CHECKOUT_`, `OPS_MARKETPLACE_PRICING_`, `BILLING_`, `INVOICE_` prefixes.

- [ ] **Step 3: Clean openapi/spec.ts**

Remove imports of deleted schemas (payments, pricing, marketplace, billing, customers, vendors, expenses, etc.). Remove commerce route path references from the spec definition.

- [ ] **Step 4: Clean config/validate.ts**

Remove Stripe configuration validation blocks (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, etc.).

- [ ] **Step 5: Surgery on printOrders.ts**

Remove the `printPricing` import. Replace any pricing call sites with null values. The production workflow works without cost data.

- [ ] **Step 6: Clean shared API client**

Remove commerce API methods from `web/shared/lib/api-client.ts`: payment, billing, pricing, order transaction, marketplace commerce methods. Keep CMS, CMA, master asset, auth, cortex methods.

- [ ] **Step 7: Clean shared types**

Remove commerce type definitions from `web/shared/lib/types.ts`. Keep CMS, CMA, master asset, auth types.

- [ ] **Step 8: Clean eventEmissionHelper.ts**

Remove dead commerce event emitters from `src/services/eventEmissionHelper.ts`: `emitTransactionCompleted`, `emitArtworkPurchased`, `emitTransactionRefunded`, `emitTransactionFailed`. These were only used by `webhooks.ts` (now deleted) and `listings.ts` (now deleted). Keep any non-commerce emitters.

- [ ] **Step 9: Remove stripe from package.json**

```bash
npm uninstall stripe
```

Also check for other commerce-only dependencies and remove them.

- [ ] **Step 10: Commit**

```bash
git add -A && git commit -m "remove: cross-cutting commerce cleanup (routeMap, capabilities, OpenAPI, types, deps)"
```

### Task 14: Remove vendor ICC profiles

**Files:**
- Delete: `data/icc/rgb/AdobeRGB1998.icc`, `AppleRGB.icc`, `ColorMatchRGB.icc`, `PAL_SECAM.icc`, `SMPTE-C.icc`, `Video*.icc`
- Delete: All `data/icc/cmyk/*.icc` (FOGRA, SWOP, JapanColor, GRACoL)
- Delete: All `data/icc/media/EPSON_*.icc`, `data/icc/media/MOAB *.icc`
- Keep: `data/icc/media/cifa_*`, `data/icc/gray/Generic Gray*`
- Create: `data/icc/README.md`

- [ ] **Step 1: Remove vendor RGB profiles**

```bash
git rm data/icc/rgb/AdobeRGB1998.icc data/icc/rgb/AppleRGB.icc \
  data/icc/rgb/ColorMatchRGB.icc data/icc/rgb/PAL_SECAM.icc \
  data/icc/rgb/SMPTE-C.icc data/icc/rgb/VideoHD.icc \
  data/icc/rgb/VideoNTSC.icc data/icc/rgb/VideoPAL.icc
```

- [ ] **Step 2: Remove vendor CMYK profiles**

```bash
git rm data/icc/cmyk/*.icc
```

- [ ] **Step 3: Remove vendor media profiles (Epson + MOAB)**

```bash
git rm data/icc/media/EPSON_*.icc
git rm "data/icc/media/MOAB "*.icc
```

- [ ] **Step 4: Create data/icc/README.md**

```markdown
# ICC Profiles

## Included Profiles

- `media/cifa_*` — Custom profiles created by the EFA team for specific printer/media combinations
- `gray/Generic Gray Gamma 2.2 Profile.icc` — Generic grayscale profile

## Installing Vendor Profiles

The platform supports additional vendor ICC profiles. Place `.icc` files in the appropriate subdirectory:

- `rgb/` — Working space profiles (e.g., AdobeRGB1998.icc, ProPhotoRGB.icc)
- `cmyk/` — CMYK output profiles (e.g., FOGRA, SWOP, JapanColor)
- `media/` — Printer/media-specific profiles

### Where to download:

- **Adobe RGB (1998):** [adobe.com/support/downloads](https://www.adobe.com/support/downloads/iccprofiles/iccprofiles_mac.html)
- **Epson printer profiles:** Included with Epson printer drivers, or [epson.com/support](https://epson.com/support)
- **MOAB paper profiles:** [moabpaper.com/icc-profiles](https://www.moabpaper.com/icc-profiles)
- **FOGRA/ECI profiles:** [eci.org/downloads](https://www.eci.org/en/downloads)
- **ICC reference profiles:** [color.org/profiles](https://www.color.org/profiles.xalter)

The RIP engine and Chroma Studio will gracefully fall back to sRGB if a requested profile is not found.
```

- [ ] **Step 5: Download sRGB reference profile from ICC.org**

Download the freely-licensed sRGB IEC61966-2.1 profile and place it at `data/icc/rgb/sRGB.icc`. This serves as the default fallback profile.

- [ ] **Step 6: Add graceful fallback for missing profiles**

In `src/cms/kernel/iccProfileResolver.ts` (and `packages/efos/src/efos/profiles/` if relevant): when a requested profile (e.g., AdobeRGB1998.icc) is not found on disk, log a warning and fall back to sRGB instead of throwing. The RIP pipeline and Chroma Studio should not crash if optional vendor profiles are absent.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "remove: vendor ICC profiles (licensing), add sRGB fallback and profile README"
```

### Task 15: Fix broken imports — full sweep

- [ ] **Step 1: Attempt TypeScript compile**

```bash
npm run build:app 2>&1 | head -50
```

- [ ] **Step 2: Fix each broken import**

For each error, either:
- Remove the import if the consuming code was also commerce (and should have been deleted)
- Remove the import and the call site if it's a non-commerce file referencing a deleted commerce service

- [ ] **Step 3: Iterate until clean compile**

```bash
npm run build:app 2>&1 | tail -5
```

Expected: `0 errors`

- [ ] **Step 4: Commit all fixes**

```bash
git add -A && git commit -m "fix: resolve all broken imports after commerce removal"
```

---

## Task Group D: Verification (Phase 2)

### Task 16: Backend test pass

- [ ] **Step 1: Run backend tests**

```bash
NODE_ENV=test node --test $(find tests -name '*.test.ts' | sort) 2>&1 | tail -20
```

- [ ] **Step 2: Fix any failures**

Failures are likely tests that import deleted commerce services or reference deleted routes. Either fix the test or delete it if the test is commerce-specific and was missed in Task 9.

- [ ] **Step 3: Commit fixes**

```bash
git add -A && git commit -m "fix: resolve test failures after commerce removal"
```

### Task 17: Frontend build verification

- [ ] **Step 1: Type-check all portals**

```bash
cd web && npx tsc --noEmit 2>&1 | tail -20
```

- [ ] **Step 2: Fix broken frontend imports**

Likely issues: pages importing deleted commerce types or API methods from shared lib.

- [ ] **Step 3: Build each portal**

```bash
cd web/cortex && npx next build 2>&1 | tail -5
cd ../cortex-lab && npx next build 2>&1 | tail -5
cd ../chroma-portal && npx next build 2>&1 | tail -5
cd ../eagle-portal && npx next build 2>&1 | tail -5
cd ../eagle-customer && npx next build 2>&1 | tail -5
```

Note: Run sequentially (parallel Next.js builds saturate CPU).

- [ ] **Step 4: Commit fixes**

```bash
git add -A && git commit -m "fix: resolve frontend build errors after commerce removal"
```

### Task 18: Smoke test

- [ ] **Step 1: Start API server**

```bash
npm run dev &
sleep 5
curl http://localhost:3000/health
```

Expected: 200 OK with health JSON.

- [ ] **Step 2: Verify cortex routes respond**

```bash
curl -s http://localhost:3000/v1/cortex/status | head -5
```

Expected: 200 or 401 (auth required), NOT 404.

- [ ] **Step 3: Stop server**

```bash
kill %1
```

- [ ] **Step 4: Document any issues found and commit fixes**

```bash
git add -A && git commit -m "fix: smoke test fixes"
```

---

## Task Group E: Open-Source Scaffolding (Phase 3)

### Task 19: Add LICENSE file

**Files:**
- Create: `LICENSE`

- [ ] **Step 1: Create Apache 2.0 license file**

Use the standard Apache 2.0 license text with `Copyright 2026 EFA ARC` at the top.

- [ ] **Step 2: Commit**

```bash
git add LICENSE && git commit -m "docs: add Apache 2.0 license"
```

### Task 20: Add .env.example

**Files:**
- Create: `.env.example`

- [ ] **Step 1: Create .env.example with safe defaults**

```bash
# ARC Platform — Environment Configuration
# Copy this file to .env and customize as needed.
# All core functionality works with these defaults (no external API keys required).

# ─── Server ───
NODE_ENV=development
PORT=3000
HOST=0.0.0.0
JWT_SECRET=change-me-in-production

# ─── Database ───
DATABASE_PATH=./db/arc.sqlite

# ─── Optional: Cortex AI (LLM features) ───
# OPENAI_API_KEY=sk-...

# ─── Optional: Email (Cortex email integration) ───
# SMTP_HOST=smtp.gmail.com
# SMTP_PORT=587
# SMTP_USER=
# SMTP_PASS=

# ─── Optional: Gmail OAuth (Cortex Gmail adapter) ───
# GMAIL_CLIENT_ID=
# GMAIL_CLIENT_SECRET=
# GMAIL_REDIRECT_URI=

# ─── Optional: Object Storage (S3-compatible) ───
# S3_ENDPOINT=
# S3_BUCKET=
# S3_ACCESS_KEY=
# S3_SECRET_KEY=
```

- [ ] **Step 2: Commit**

```bash
git add .env.example && git commit -m "docs: add .env.example with safe defaults"
```

### Task 21: Add README.md

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README**

Structure:
1. One-paragraph description of ARC Platform
2. What's included (Cortex AI, EFOS RIP, Chroma Master Studio, Trust/Provenance)
3. Quick Start — Docker (4 commands)
4. Quick Start — Local Dev (6 commands)
5. Architecture overview (brief, link to ARCHITECTURE.md)
6. Contributing (link to CONTRIBUTING.md)
7. License (Apache 2.0)

Keep it under 150 lines. No fluff.

- [ ] **Step 2: Commit**

```bash
git add README.md && git commit -m "docs: add README for open-source release"
```

### Task 22: Add CONTRIBUTING.md

**Files:**
- Create: `CONTRIBUTING.md`

- [ ] **Step 1: Write contributing guide**

Cover:
- How to set up local dev
- How to run tests
- PR process (fork, branch, PR, review)
- Code style (TypeScript, existing patterns)
- Commit message format
- Code of Conduct reference

- [ ] **Step 2: Commit**

```bash
git add CONTRIBUTING.md && git commit -m "docs: add contributing guide"
```

### Task 23: Add ARCHITECTURE.md

**Files:**
- Create: `ARCHITECTURE.md`

- [ ] **Step 1: Write architecture doc**

Cover:
- System overview (backend + frontend monorepo)
- Portal map (which portals exist, what ports, what they do)
- Backend structure (Fastify plugins, service decoration pattern, auth)
- Database (SQLite, migration pattern)
- Key subsystems: Cortex AI, EFOS RIP, Chroma Studio, Trust Chain
- How they connect (shared DB, event bus, API client)

- [ ] **Step 2: Commit**

```bash
git add ARCHITECTURE.md && git commit -m "docs: add architecture overview"
```

### Task 24: Add Docker Compose

**Files:**
- Create: `docker-compose.yml`
- Create: `Dockerfile` (if not exists)

- [ ] **Step 1: Create Dockerfile for API**

Multi-stage build: Node 20 alpine, `npm ci`, copy source, build, run.

- [ ] **Step 2: Create docker-compose.yml**

Services: api (port 3000), cortex (3960), cortex-lab (3965), chroma (3970), eagle-portal (3980), eagle-customer (3985), marketplace (3990), arc-community (3995).

Each frontend service uses its existing Dockerfile (or a shared Next.js Dockerfile pattern).

- [ ] **Step 3: Test docker compose builds**

```bash
docker compose build 2>&1 | tail -10
```

- [ ] **Step 4: Commit**

```bash
git add docker-compose.yml Dockerfile && git commit -m "infra: add Docker Compose for one-command platform startup"
```

### Task 24a: Add seed data script (spec Section 5.5)

**Files:**
- Create: `scripts/seed.ts`
- Modify: `package.json` (add `"seed"` script)

- [ ] **Step 1: Create seed script**

The script should populate the database with demo data so the platform isn't empty on first boot:
- Sample master artworks with fingerprint hashes
- Demo ICC profiles (reference the cifa_* profiles already in `data/icc/media/`)
- Example site topology (printer fleet with at least one AQ site)
- Sample CMS sessions and edit graphs
- Demo user accounts with various capability sets (admin, artist, lab_technician)

Use `better-sqlite3` to insert directly. Guard with `INSERT OR IGNORE` to be idempotent.

- [ ] **Step 2: Add npm script**

Add to root `package.json`:
```json
"seed": "node --import tsx scripts/seed.ts"
```

- [ ] **Step 3: Test the seed**

```bash
npm run migrate && npm run seed
```

- [ ] **Step 4: Commit**

```bash
git add scripts/seed.ts package.json && git commit -m "feat: add npm run seed for demo data"
```

### Task 25: Secret scrubbing pass

- [ ] **Step 1: Install and run gitleaks**

```bash
brew install gitleaks 2>/dev/null || true
gitleaks detect --source . --no-git 2>&1 | head -30
```

- [ ] **Step 2: Search for hardcoded internal references**

```bash
grep -ri "efacorp\|efa-internal\|internal\.efa" --include='*.ts' --include='*.tsx' \
  -l . --exclude-dir=node_modules --exclude-dir=.git | head -20
```

- [ ] **Step 3: Fix any findings**

Replace hardcoded internal URLs with placeholder values or environment variable references.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "security: scrub hardcoded secrets and internal references"
```

### Task 26: Add GitHub templates

**Files:**
- Create: `.github/ISSUE_TEMPLATE/bug_report.md`
- Create: `.github/ISSUE_TEMPLATE/feature_request.md`
- Create: `.github/pull_request_template.md`

- [ ] **Step 1: Create issue and PR templates**

Standard open-source templates: bug report (steps to reproduce, expected, actual), feature request (problem, proposed solution), PR template (what changed, how to test).

- [ ] **Step 2: Commit**

```bash
git add .github/ && git commit -m "docs: add GitHub issue and PR templates"
```

---

## Task Group F: Publish (Phase 4)

### Task 27: Final verification

- [ ] **Step 1: Clean install test**

```bash
rm -rf node_modules web/node_modules
npm install
npm run build:app
```

- [ ] **Step 2: Run full test suite**

```bash
NODE_ENV=test node --test $(find tests -name '*.test.ts' | sort) 2>&1 | tail -5
```

- [ ] **Step 3: Verify no cortex references remain in source**

```bash
grep -ri "cortex" --include='*.ts' --include='*.tsx' --include='*.js' \
  -l . --exclude-dir=node_modules --exclude-dir=.git | grep -v docs/ | wc -l
```

Expected: 0

- [ ] **Step 4: Verify no commerce imports remain**

```bash
grep -ri "stripe\|billingService\|paymentRoutes\|marketplaceRoutes" --include='*.ts' \
  -l src/ --exclude-dir=node_modules | head -10
```

Expected: 0

### Task 28: Create public repo and push (fresh history)

The private repo's git history contains API key patterns in deployment docs (`sk-proj-` in `DEPLOYMENT_CHECKLIST.md`, etc.). To guarantee zero key leakage, we squash the entire `open-source-prep` branch into a single commit before pushing.

- [ ] **Step 1: Create public repo**

```bash
gh repo create efa-arc/arc-platform --public --description "ARC Platform — AI orchestration, production-grade RIP, and GPU-accelerated image editing"
```

- [ ] **Step 2: Create a fresh orphan branch and squash all work**

```bash
git checkout --orphan release-clean
git add -A
git commit -m "feat: ARC Platform v1.0.0 — open-source release

ARC is an integrated creative-technology platform:
- Cortex AI: orchestration, governance, memory, knowledge graph
- EFOS RIP: deterministic screening, LCMS2 color management, 8-gate policy enforcement
- Chroma Master Studio: GPU-accelerated image editor (47 WebGL shaders)
- Trust chain: AIx scoring, fingerprint stack, blockchain attestation

Licensed under Apache 2.0."
```

- [ ] **Step 3: Verify no secrets in the squashed commit**

```bash
git log -1 -p | grep -c "sk-proj-\|sk_live_\|whsec_"
```

Expected: 0

- [ ] **Step 4: Push to public repo**

```bash
git remote add public git@github.com:efa-arc/arc-platform.git
git push public release-clean:main
```

- [ ] **Step 5: Tag release**

```bash
git tag v1.0.0
git push public v1.0.0
```

- [ ] **Step 6: Verify Docker Compose from clean clone**

```bash
cd /tmp
git clone git@github.com:efa-arc/arc-platform.git
cd arc-platform
cp .env.example .env
docker compose build
```
