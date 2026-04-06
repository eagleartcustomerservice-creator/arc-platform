---
chapter: 17
title: "Licensing Portal"
part: "4 — Governance"
cluster: "Governance"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 17 — Licensing Portal

**Part:** 4 — Governance | **Cluster:** Governance | **Last updated:** 2026-04-05

---

## 1. Overview

The Licensing Portal (`web/licensing-portal`, port **4200**) is ARC's authenticated rights-management platform for galleries, publishers, institutions, and individual licensees. It provides a complete deal lifecycle interface: discovering available artworks in the catalog, submitting licensing inquiries, negotiating terms in the deal pipeline, signing contracts electronically, tracking invoices, and monitoring compliance — all within a single authenticated hub.

The portal has two distinct zones:

1. **Public marketing zone** (`/`, `/use-cases`, `/pricing`, `/terms`, `/join`) — unauthenticated pages that explain the platform, present pricing tiers, and offer account creation or inquiry submission.
2. **Authenticated hub** (`/deals/*`) — protected by an auth gate; renders the `LicensingNav` sidebar and provides 10 functional sections for active licensees.

Authenticated users who visit any public page are automatically redirected to `/deals`. Unauthenticated users who attempt to access any `/deals/*` route are redirected to `/` (the marketing landing page).

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| Prospective licensee | Public zone only (`/`, `/use-cases`, `/pricing`, `/terms`, `/join`) | No account required for marketing pages |
| Authenticated licensee | Full hub access (`/deals/*`) | All 10 hub sections after login |
| Individual | Single-artwork licensing, personal/small commercial use | Features: standard certification, email support |
| Gallery / Publisher | Multi-artwork deals with territory scoping | Features: compliance dashboard, priority support |
| Institution | Enterprise: API access, SSO, dedicated account team, volume discounts | Custom SLA tier |
| ARC operator | Not a primary user | Operators manage deals from the admin portal |

---

## 3. Architecture

```
Browser → Next.js 15 (port 4200)
              │
              ├── CortexRailProvider (scope="licensing")
              │       └── CortexRail sidebar
              │
              ├── Public zone (unauthenticated)
              │       ├── /              — marketing landing + redirect if authed
              │       ├── /use-cases     — use case showcase
              │       ├── /pricing       — tier pricing
              │       ├── /terms         — licensing terms
              │       └── /join          — AuthTerminal + LicensingInquiryForm
              │
              └── Authenticated hub (auth gate → redirect to / if unauthed)
                       /deals/*
                            │
                            ├── LicensingNav sidebar (10 sections)
                            │
                            └── ARC API (port 3000)
                                     ├── GET  /v1/arc/licensing/catalog
                                     ├── GET  /v1/arc/licensing/deals
                                     ├── GET  /v1/arc/licensing/contracts
                                     ├── GET  /v1/portal/stats        — public (landing page stats)
                                     └── POST /v1/portal/licensing/request — public (inquiry form)
```

**Key components:**

- `TopBar` — ARC + purple "Licensing" badge; conditional navigation and right-side CTAs based on auth state
- `LicensingNav` — 224px sidebar with 10 hub links under "Licensing Hub" heading
- `DealPipelineBoard` — Kanban view of all deals across 9 stages, auto-refresh
- `DealMetrics` — Summary statistics (total deals, pipeline value, active licenses), auto-refresh
- `DealDetailPanel` — Right-side detail view for a selected deal
- `ClientDealsList` — Table list of deals owned by the authenticated user
- `AuthTerminal` — Login / account creation widget embedded in `/join`
- `LicensingInquiryForm` — Unauthenticated inquiry form; calls `POST /v1/portal/licensing/request`

---

## 4. Interface Walkthrough

### TopBar

Defined in `app/TopBar.tsx`. Left side: ARC wordmark + purple "Licensing" badge. Center navigation and right CTA adapt to auth state:

**Unauthenticated:**

| Nav Link | Destination |
|----------|------------|
| Home | `/` |
| Use Cases | `/use-cases` |
| Pricing | `/pricing` |
| Terms | `/terms` |

Right side: gold **Join** button → `/join`.

**Authenticated:**

| Nav Link | Destination |
|----------|------------|
| Overview | `/deals` |
| Catalog | `/deals/catalog` |
| Deals | `/deals/my-deals` |
| Contracts | `/deals/contracts` |

Right side: user's `full_name` display + **Sign Out** button.

### Marketing Landing Page (`/`)

Four-section layout:

1. **Hero** — "License Fine Art with Confidence and Transparency" headline. Live stats pulled from `GET /v1/portal/stats`: Verified Assets, Active Licenses, Territories. Dual CTAs: **Get Started** → `/join`, **Explore Use Cases** → `/use-cases`.

2. **How It Works** — Horizontal 4-step workflow with connector line:
   - **01 Discover** — Browse verified fine art with full provenance and authentication records
   - **02 Request** — Submit a licensing inquiry specifying needs, scope, and timeline
   - **03 License** — Negotiate terms, sign digitally, and receive verifiable license rights
   - **04 Verify** — Every license is blockchain-anchored for transparent, immutable proof

3. **Audience Cards** — Three tiers (Individual Licensees / Galleries & Publishers / Institutions), each with feature checklist and "Learn more" link to `/pricing`.

4. **CTA Section** — "Ready to license with confidence?" with **Create Account** and **View Pricing** buttons.

### Join Page (`/join`)

Two-column layout:

**Left column:** Trust signals (museum-grade provenance, blockchain-anchored licensing, transparent deal management) and a 3-step "What Happens Next" guide (Create Account → Submit Inquiry → Start Licensing).

**Right column:** `AuthTerminal` — login/account creation widget. On success, redirects to `/deals`.

**Bottom section:** `LicensingInquiryForm` for users who prefer to inquire without creating an account. Calls `POST /v1/portal/licensing/request`. Three required fields: Contact Name, Contact Email, Request Type.

### Authenticated Hub Layout

Auth gate is in `app/deals/layout.tsx`: redirects unauthenticated users to `/`. For authenticated users, renders a two-column layout:

```
┌──────────────────────────────────────────────────────┐
│ LicensingNav (224px)  │  Page content                │
│ "Licensing Hub"       │  (fills remaining width)     │
│ 10 nav items          │                              │
└──────────────────────────────────────────────────────┘
```

### LicensingNav (224px sidebar)

Header: "LICENSING HUB" label (purple) + "Rights & Licensing Management" subtext.

| Link | Path | Description |
|------|------|-------------|
| Overview | `/deals` | Hub landing with feature cards and workflow |
| Catalog | `/deals/catalog` | Browse licensable master assets |
| Request | `/deals/request` | Submit a new licensing inquiry |
| Deals | `/deals/my-deals` | Deal pipeline and kanban board |
| Contracts | `/deals/contracts` | Contract management and e-signing |
| Invoices | `/deals/invoices` | Payment and billing tracking |
| Usage Reports | `/deals/usage` | License utilization by scope and territory |
| Compliance | `/deals/compliance` | Automated compliance monitoring |
| Teams | `/deals/teams` | Org members and permissions |
| Settings | `/deals/settings` | Account and notification settings |

Active link highlighted with purple tint.

### Overview Page (`/deals`)

Hub landing with 4 feature cards (Catalog, Contracts, Deal Pipeline, Usage Reports), a 4-step workflow strip (Browse → Build → Negotiate → Sign), and a CTA to start browsing the catalog.

### Catalog (`/deals/catalog`)

Grid of licensable master assets. Each card shows:
- Title and creator name
- Era label (e.g. Contemporary, Modern)
- Rights tags: `PRINT`, `DISPLAY`, `COMMERCIAL`, `EDITORIAL`, `DIGITAL` (color-coded by type)

Fetches from `GET /v1/arc/licensing/catalog`. Falls back to demo data on API error.

### Deal Pipeline (`/deals/my-deals`)

Three components rendered in sequence:

**DealMetrics** (auto-refresh every 60 seconds): Summary KPI cards across the pipeline.

**DealPipelineBoard** (auto-refresh every 30 seconds): Kanban board with 9 stage columns:

| Stage | Color |
|-------|-------|
| LEAD | Grey border |
| QUALIFIED | Info/blue border |
| NEGOTIATION | Warning/amber border |
| LEGAL | Warning/amber border |
| SIGNING | Purple border |
| ACTIVE | Green border |
| RENEWAL | Info/blue border |
| CLOSED WON | Green border |
| CLOSED LOST | Red border |

Each deal card shows: title, organization name, estimated value (USD), probability %. Click a card to open the `DealDetailPanel`.

**DealDetailPanel**: Appears below the board when a deal is selected. Shows full deal details, terms, event timeline (`DealEventTimeline`), and contacts (`ContactsPanel`).

**ClientDealsList**: Tabular list of deals owned by the authenticated user, below the board.

### Contracts (`/deals/contracts`)

Table of all licensing contracts. Per row: title, contract type, creation date, status badge.

Contract statuses:
- `SIGNED` — green; contract is fully executed
- `PENDING_SIGNATURE` — amber; awaiting one or more signatures
- `DRAFT` — grey; in preparation
- `EXPIRED` — red; expired, renewal needed

Contract types: `LICENSE_AGREEMENT`, `SUBSCRIPTION`. Fetches from `GET /v1/arc/licensing/contracts`.

### Compliance (`/deals/compliance`)

Automated compliance dashboard with PASS / WARN / FAIL status per check:

| Check | Typical Status |
|-------|---------------|
| Active licenses verified (on-chain anchors) | PASS |
| Contract signatures valid (cryptographic) | PASS |
| Territory restrictions enforced | PASS |
| Edition caps respected | PASS |
| Expired licenses flagged | WARN (if any exist) |
| Revenue share audited this quarter | PASS |

### Usage Reports (`/deals/usage`)

Two panels:

**By License Scope** (table): Active license count, revenue, and trend % for each scope: Print, Display, Commercial, Editorial, Digital.

**By Territory** (cards with progress bars): License count and percentage for regions (North America, Europe, Asia Pacific, Latin America, Middle East & Africa).

---

## 5. Key Workflows

### Workflow 1 — Creating an Account and Starting Licensing

1. Navigate to `/join` (or click **Get Started** on the home page).
2. In the `AuthTerminal` on the right, enter your email and create a password, or sign in if you already have an account.
3. On success, the portal redirects to `/deals`.
4. From the hub, navigate to `/deals/catalog` to browse available assets.

### Workflow 2 — Submitting a Licensing Inquiry (Without Account)

1. Navigate to `/join`.
2. Scroll past the `AuthTerminal` to the **"Prefer to Inquire First?"** section.
3. Fill in the `LicensingInquiryForm`: Contact Name (required), Contact Email (required), Request Type (required), plus optional artwork preferences, territory, intended use, and budget.
4. Submit. Calls `POST /v1/portal/licensing/request`. A `licensing_inquiries` record is created.
5. ARC staff review and respond; the licensee receives access to the Deal Room for their negotiation.

### Workflow 3 — Managing a Deal Through the Pipeline

1. Log in and navigate to `/deals/my-deals`.
2. Find your deal in the Kanban board (`DealPipelineBoard`). Deals progress through: LEAD → QUALIFIED → NEGOTIATION → LEGAL → SIGNING → ACTIVE.
3. Click a deal card to open `DealDetailPanel`.
4. Review terms, event history (`DealEventTimeline`), and contacts (`ContactsPanel`).
5. When the deal advances to `SIGNING`, navigate to `/deals/contracts` to sign the contract electronically.

### Workflow 4 — Signing a Contract

1. Navigate to `/deals/contracts`.
2. Find the contract in `PENDING_SIGNATURE` status.
3. Review the contract terms.
4. Sign electronically. The signed contract is anchored on-chain for verifiable proof.
5. The contract status changes to `SIGNED`.

### Workflow 5 — Monitoring Compliance

1. Navigate to `/deals/compliance`.
2. Review the compliance checklist. `PASS` items are all-clear; `WARN` items require attention (e.g. expired licenses).
3. For expired licenses (`WARN`): navigate to `/deals/contracts`, locate the expired contract, and initiate renewal.
4. For territory or edition cap violations: contact ARC support to resolve the breach before it escalates.

### Workflow 6 — Reviewing Usage and Revenue

1. Navigate to `/deals/usage`.
2. In the **By License Scope** table, review active license counts, revenue, and trend for each scope type.
3. In the **By Territory** section, review geographic distribution of active licenses.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `.env.local` | `http://localhost:3000` | ARC API base URL |
| `PORT` | `package.json` dev script | `4200` | Next.js dev server port |
| CortexRail scope | `app/layout.tsx` | `"licensing"` | Determines which Cortex AI tools appear in the rail |
| Deal board refresh interval | `app/deals/my-deals/page.tsx` | `30000ms` | How often DealPipelineBoard polls for new data |
| Metrics refresh interval | `app/deals/my-deals/page.tsx` | `60000ms` | How often DealMetrics polls for new data |
| Demo data fallback | All hub pages | Enabled | If API call fails, pages fall back to curated demo data |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Redirected to `/` after navigating to `/deals/*` | Auth gate: not authenticated | Log in at `/join` |
| Hub pages show demo data instead of live data | `GET /v1/arc/licensing/catalog` (or contracts/deals) returned error | Check JWT validity; verify `NEXT_PUBLIC_API_URL` |
| Deal pipeline shows empty columns | No deals in the ARC database for this account | Deals must be created by ARC staff in response to licensing inquiries |
| Inquiry form returns `BAD_REQUEST` | Missing `contact_name`, `contact_email`, or `request_type` | All three fields are required |
| `AuthTerminal` login fails | Invalid credentials or JWT issue | Check credentials; verify API is reachable |
| Contracts page shows empty list | No contracts linked to the authenticated account | Contracts are created by ARC staff after deal negotiation completes |
| Compliance page shows all items as PASS/WARN | Page data is currently static (populated with representative values) | Live compliance API endpoint planned; current view is advisory only |

---

## 8. Troubleshooting

**Problem:** Authenticated user is stuck on the public landing page and never redirected to `/deals`.
**Check:** `useAuth()` `isLoading` may be stuck. Open browser devtools → Network tab → look for the auth validation call. If it never returns, the API may be unreachable.
**Fix:** Verify `NEXT_PUBLIC_API_URL` is set correctly and the ARC API is running on port 3000.

---

**Problem:** Deal pipeline board shows demo data instead of real deals.
**Check:** The `DealPipelineBoard` silently falls back to demo data when `GET /v1/arc/licensing/deals` fails (auth error or API error). Check the browser's Network tab for the `/arc/licensing/deals` call.
**Fix:** If 401: the JWT is expired or missing — sign out and sign back in. If 500: check the API server logs.

---

**Problem:** LicensingInquiryForm submits but ARC staff never respond.
**Check:** Confirm the record exists: the form calls `POST /v1/portal/licensing/request` which creates a `licensing_inquiries` row. Email delivery depends on the backend email service.
**Fix:** Verify `SMTP_HOST` / `SENDGRID_API_KEY` is configured on the API server. Check the `licensing_inquiries` table for the created record.

---

**Problem:** `/join` page shows `AuthTerminal` but sign-in produces no error and no redirect.
**Check:** The `onLoginSuccess` callback calls `router.replace('/deals')`. If the router call fires but navigation doesn't happen, check for client-side routing conflicts.
**Fix:** Hard-reload the page. If the problem persists, check the browser console for JavaScript errors in the Next.js router.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Licensing Portal** | The authenticated rights-management hub at port 4200 (`web/licensing-portal`); distinct from the unauthenticated Trust Center (port 3400) |
| **Licensing Hub** | The authenticated `/deals/*` section of the portal; accessible only after login |
| **LicensingNav** | The 224px sidebar within the authenticated hub, providing links to all 10 hub sections |
| **DealPipelineBoard** | Kanban board component showing all licensing deals grouped across 9 stages from LEAD to CLOSED |
| **Deal stage** | One of nine deal lifecycle states: LEAD, QUALIFIED, NEGOTIATION, LEGAL, SIGNING, ACTIVE, RENEWAL, CLOSED_WON, CLOSED_LOST |
| **DealMetrics** | Auto-refreshing KPI summary component shown at the top of the Deal Pipeline page |
| **DealDetailPanel** | Right-side panel showing full details, terms, event timeline, and contacts for a selected deal |
| **AuthTerminal** | Login/account creation widget embedded on the `/join` page |
| **LicensingInquiryForm** | Public inquiry form on `/join`; creates a `licensing_inquiries` record via `POST /v1/portal/licensing/request`; does not require an account |
| **Deal Room** | The combination of DealPipelineBoard + DealDetailPanel where active negotiations are managed |
| **Contract status** | One of: DRAFT, PENDING_SIGNATURE, SIGNED, EXPIRED — tracks a contract through its lifecycle |
| **Rights scope** | The type of use a license permits: PRINT, DISPLAY, COMMERCIAL, EDITORIAL, or DIGITAL |
| **Demo data fallback** | Pre-populated data shown in hub pages when the API call fails; prevents blank screens but does not reflect real deal state |
| **CortexRail** | The AI assistant rail embedded in the portal layout; scoped to `"licensing"` to surface licensing-relevant tools |
