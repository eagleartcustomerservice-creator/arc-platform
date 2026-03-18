# ARC Developer Portal Rebuild — Design Spec

**Date:** 2026-03-10
**Status:** Approved

## Overview

Complete rebuild of the ARC Developer Portal from static placeholder pages into a fully interactive, world-class developer portal. This is a full rewrite — the existing layout, pages, and structure are replaced entirely. Two-mode layout: public-facing documentation site accessible to anyone, and authenticated dashboard with full API key management, usage analytics, webhook configuration, subscription billing, and support — wired to existing backend endpoints.

**Note:** The backend uses `{ success: true/false }` response envelope (not `{ ok: true/false }` like other routes). The frontend must normalize on `success` field when handling developer portal API responses.

## Audience

Both third-party developers building integrations with the ARC platform and internal team members who need API reference and operational docs.

## Architecture

### Two-Mode Layout

**Public Mode (unauthenticated):**
- Retains current top header navigation (Overview, Docs, API Reference, SDKs, Webhooks, Status)
- Landing page with hero section, feature cards, and "Get Started" CTA
- Full three-panel Stripe-style API reference browsable by anyone
- Guides, SDK docs, webhook event catalog, platform status, pricing
- Login button in header triggers ARC auth flow

**Authenticated Mode (post-login):**
- Sidebar navigation replaces top nav, grouped into 4 sections:
  - **Dashboard:** Overview, Usage & Analytics
  - **Manage:** API Keys, Webhooks, Subscription & Billing
  - **Reference:** API Docs, SDKs, Guides (same content as public, within sidebar shell)
  - **Support:** Tickets, Status, Account Settings
- First-time developers hit guided 5-step onboarding wizard before dashboard
- Shell pattern: `useAuth()` determines which layout to render (PublicHeader vs DeveloperShell)

### Authentication

- Same auth as all other ARC portals: JWT via `useAuth()` + `Providers` + shared API client
- Developer account is an extension of existing ARC identity (`people.person_id` → `developer_accounts.user_id`)
- Flow: ARC login → check for developer account → create if missing → onboarding → dashboard
- API keys are for external API access, not portal login — portal uses capability-based auth (`cap:developer.*`)

## Pages

### Public Pages (8)

| Route | Content |
|-------|---------|
| `/` | Hero landing, feature cards (Production API / SDK Support / Webhook Delivery), quickstart CTA, plan overview |
| `/docs` | Guide cards grouped by topic (Authentication, Core Resources, Operational APIs, Reliability) — each links to detail page |
| `/docs/[slug]` | Individual guide content rendered from TypeScript data |
| `/api-reference` | Three-panel Stripe-style: endpoint sidebar + description/params center + code examples right (cURL, Node, Python) |
| `/sdks` | SDK cards with install commands, quickstart code snippets, version info |
| `/webhooks` | Event type catalog, HMAC signing/verification guide, payload examples |
| `/status` | Live service health indicators wired to backend health endpoints |
| `/pricing` | Plan comparison table (Free/Starter/Professional/Enterprise) with feature matrix |

### Authenticated Pages (9)

| Route | Backend Endpoint | Content |
|-------|-----------------|---------|
| `/dashboard` | `GET /api/developers/:id/dashboard` | KPI cards (requests, success rate, quota, latency), usage chart, onboarding progress banner |
| `/dashboard/analytics` | `GET /api/developers/:id/usage/current` + `/usage/:year/:month` | Request volume charts, endpoint popularity, error rate trends, bandwidth, quota tracking |
| `/keys` | `GET/POST/DELETE /api/developers/:id/keys` | Key list, create dialog (shown once), revoke with confirm, scopes, live/test toggle |
| `/webhooks/manage` | `GET/POST/DELETE /api/developers/:id/webhooks` + event types | Endpoint list, create form, delivery history, event type picker, failure tracking |
| `/subscription` | `GET /api/plans` + `GET/POST /api/developers/:id/subscription` | Current plan, upgrade/downgrade, billing interval toggle, invoices |
| `/support` | `GET/POST /api/developers/:id/tickets` | Ticket list with status badges, create form with category/priority |
| `/support/[ticketId]` | `GET /api/tickets/:id` + `PATCH /api/tickets/:id/status` | Ticket detail with message thread, status updates |
| `/settings` | `GET /api/developers/:id` + `PATCH /api/developers/:id/tier` | Developer profile (read-only: company, website, type), tier upgrade/downgrade |
| `/onboarding` | `GET /api/developers/:id/onboarding` | 5-step guided wizard, redirects to dashboard when all steps complete |

**Note:** `/dashboard/logs` (request log viewer) removed — no backend GET endpoint exists for reading request logs. Usage analytics covers the available data. `/settings` is read-only for profile fields (no general PATCH endpoint exists); only tier changes are supported.

## Components

### New Components to Build

| Component | Purpose |
|-----------|---------|
| `DeveloperShell` | Authenticated layout: sidebar nav + topbar, wraps all dashboard pages |
| `PublicHeader` | Enhanced version of current top nav for public pages |
| `ApiReferencePanel` | Three-panel layout engine: endpoint sidebar, description center, code right |
| `CodeBlock` | Syntax-highlighted, multi-language tabbed code viewer (cURL/Node/Python) |
| `OnboardingWizard` | 5-step guided flow with progress tracking |
| `UsageChart` | Recharts-based request volume over time |
| `KeyCreationDialog` | Modal showing raw API key once with copy-to-clipboard |
| `WebhookEventPicker` | Multi-select checkboxes for webhook event types |
| `PlanComparisonTable` | Feature matrix with current plan highlighted and upgrade CTAs |

### Shared Components Used

From `web/shared/components/`: Button, Input, Card, KpiCard, DataTable, StatusBadge, Dialog, ConfirmDialog, Toast, Tabs, Skeleton, LineChart, BarChart, Pagination, LoadingSpinner, FormField.

## Data Flow

### API Client
- Uses existing shared `useAuth()` + `useApi()` + `useMutation()` hooks
- All calls through shared API client at `NEXT_PUBLIC_API_URL`
- JWT auth with `cap:developer.*` capabilities

### Developer Account Lifecycle
1. User logs in with ARC account
2. Portal checks for developer account via `GET /api/developers/:userId`
3. No account → redirect to `/onboarding` → step 1 calls `POST /api/developers`
4. Account exists, onboarding incomplete → wizard with completed steps checked
5. Onboarding complete → dashboard

### API Key Flow
- Create → `POST /keys` → returns raw key shown once in modal with copy button
- List shows prefix + last 4 chars, name, type, scopes, last used, created
- Revoke is destructive → confirm dialog required

### API Reference Data
- Static at build time — TypeScript data structure in codebase
- Organized by domain (Auth, Master Assets, Licensing, Marketplace, Blockchain, etc.)
- Each endpoint: method, path, description, parameters, request/response schemas, code examples in 3 languages

## Error Handling

- Token expiry → shared API client handles refresh automatically
- Developer account suspended → locked-out banner with support CTA
- ARC account exists but no developer account → redirect to onboarding
- Key creation modal closed without copying → key is gone (industry standard)
- Quota at 80% → yellow warning, 95% → red warning
- Webhook consecutive failures → warning badge in list
- Empty states for all sections: no keys, no webhooks, no usage, no tickets — each with contextual CTA
- Backend `{ success: false }` errors → toast notifications (developer portal uses `success` not `ok`)
- Fastify schema `{ statusCode: 400 }` errors → normalized to same toast pattern

## Backend

No new backend work required. Existing developer portal endpoints consumed:
- 6 developer account endpoints (create, read, update tier, suspend, stats, onboarding)
- 4 API key endpoints (create, list, verify, revoke)
- 3 usage tracking endpoints (current month, historical, rate limit check)
- 5 webhook endpoints (create, list, get, delete, event types)
- 4 subscription/plan endpoints (list plans, get plan, create subscription, get subscription)
- 4 support ticket endpoints (create, list, get, update status)
- 1 dashboard aggregate endpoint

**Not consumed (internal/admin only):** `POST /api/internal/log-request` (server-side logging), `POST /api/auth/verify-key` (internal key verification), `POST /api/developers/:id/suspend` (admin action). `GET /api/plans/:planCode` available but subscription page uses `GET /api/plans` for full list.

## Design System

- Uses `arc-theme.css` (Tailwind v4) — same tokens, colors, radii, shadows as all portals
- ARC black/gold palette with semantic colors
- Inter (body), Inter Tight (headings), JetBrains Mono (code)
- Dark-first, matte surfaces, gold as signal color

## Testing

- Vitest component tests for each new component
- Page-level tests verifying correct rendering based on auth state
- Mock API responses following existing portal test patterns
- Manual verification of full auth flow and all CRUD operations
