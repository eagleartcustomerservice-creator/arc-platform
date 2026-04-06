---
chapter: 18
title: "Developer Portal"
part: "4 — Governance"
cluster: "Governance"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 18 — Developer Portal

**Part:** 4 — Governance | **Cluster:** Governance | **Last updated:** 2026-04-05

---

## 1. Overview

The Developer Portal (`web/developer-portal`, port **4100**) is ARC's external-facing API platform for third-party developers and integration teams. It provides everything needed to integrate with the ARC platform: interactive API reference documentation, SDK downloads, webhook event subscriptions, API key management, usage analytics, billing and subscription management, and a support ticketing system.

The portal serves two user states: **unauthenticated visitors** browsing marketing content, documentation, and the API reference; and **authenticated developer accounts** managing their API keys, subscriptions, and usage dashboards.

The Developer Portal is a standalone Next.js app — it does not use the ARC admin portal's shared shell or authentication. Its nav, layout, and authentication flow are purpose-built for external developers.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| Prospective developer | All public pages | No account needed for docs, API reference, webhooks, status, pricing |
| Authenticated developer | Full portal including dashboard, keys, subscription, analytics, support | After login |
| ARC platform team | Not a primary user | API management is performed via admin portal |

---

## 3. Architecture

```
Browser → Next.js 15 (port 4100)
              │
              ├── Public pages (no auth required)
              │       ├── /             — marketing landing
              │       ├── /docs         — integration guides
              │       ├── /api-reference — interactive API reference
              │       ├── /sdks         — SDK downloads
              │       ├── /webhooks     — webhook event catalog
              │       ├── /status       — live service status
              │       └── /pricing      — plan comparison
              │
              ├── /login                 — developer login / signup
              ├── /onboarding            — post-signup setup flow
              │
              └── Authenticated sections
                       ├── /dashboard           — KPIs + usage chart
                       ├── /dashboard/analytics — detailed analytics
                       ├── /keys                — API key management
                       ├── /subscription        — plan + billing
                       ├── /webhooks/manage     — webhook endpoint management
                       ├── /settings            — account settings
                       └── /support             — support tickets
                                │
                                └── ARC API (port 3000)
                                         ├── GET  /v1/developers/:id/dashboard
                                         ├── GET  /v1/developers/:id/api-keys
                                         ├── POST /v1/developers/:id/api-keys
                                         └── POST /v1/developers/:id/api-keys/:keyId/revoke
```

**Key components:**

- `ApiReferencePanel` — Three-panel API reference viewer; uses `API_CATEGORIES` from `lib/apiReference.ts`
- `UsageChart` — 7-day request volume sparkline bar chart
- `KeyCreationDialog` — Modal for creating a new test or live API key
- `OnboardingBanner` — Inline checklist showing 5 setup steps with progress bar (dismissable)
- `useDeveloper()` — Context hook that provides the authenticated developer record

---

## 4. Interface Walkthrough

### Global Navigation

Sticky header across all pages. Left: ARC wordmark (gold) + blue "Developer" badge. Center: 6 nav links. Right: **Log in** button → `/login`.

| Nav Link | Destination |
|----------|------------|
| Overview | `/` |
| Docs | `/docs` |
| API Reference | `/api-reference` |
| SDKs | `/sdks` |
| Webhooks | `/webhooks` |
| Status | `/status` |

### Marketing Landing Page (`/`)

Six sections:

1. **Hero** — "Build on the ARC Platform" headline. Animated terminal preview on the right showing a `curl` call to `GET /v1/masters/mst_abc123` and the `{ ok, data }` response. CTAs: **Get Started Free** → `/login`, **API Reference** → `/api-reference`.

2. **Stats strip** — Four KPIs: `99.99%` Uptime SLA, `<50ms` P95 Latency, `28` API Endpoints, `13` Webhook Events.

3. **Feature cards** — Three platform capability cards:
   - **Production API** (99.99% SLA) — REST endpoints for certificates, assets, and licensing
   - **SDK Support** (TS + Python) — First-party SDKs with typed responses, auto-retry, token refresh
   - **Webhook Delivery** (< 5s P95) — HMAC-signed event delivery for 13 event types

4. **Getting Started** — 3-step workflow: Get API Key → Make First Request → Go Live.

5. **Pricing strip** — Four plan cards (see §6 Configuration for plan details). Professional plan highlighted as "Popular."

6. **CTA + Footer** — "Ready to build?" CTA linking to `/login` and `/docs`.

### API Reference (`/api-reference`)

Three-panel layout (rendered by `ApiReferencePanel`):

- **Left panel** — Category navigation with 6 categories
- **Center panel** — Endpoint list for selected category
- **Right panel** — Full endpoint detail: method + path, description, parameters, request body, responses with example payloads, and code examples in `curl`, Node.js, and Python

**API categories:**

| Category | Description |
|----------|-------------|
| Authentication | JWT login, refresh, logout |
| Master Assets | CRUD for master artwork records |
| Licensing | Deal creation, contracts, license records |
| Marketplace | Listings, orders, purchases |
| Webhooks | Subscription management endpoints |
| Blockchain | NFT minting and transfer records |

### Webhooks (`/webhooks`)

Reference page covering webhook integration. Four sections:

**Event catalog** (13 events across 5 categories):

| Category | Events |
|----------|--------|
| Artwork | `artwork.created`, `artwork.updated`, `artwork.deleted` |
| Marketplace | `order.created`, `order.completed`, `order.cancelled` |
| Licensing | `license.created`, `license.renewed`, `license.expired` |
| Blockchain | `nft.minted`, `nft.transferred` |
| ARC TV | `device.registered`, `playlist.played` |

**Payload schema:** Every delivery contains `event_type`, `event_id` (for idempotency), `timestamp` (ISO 8601), and `data` (event-specific object).

**Security:** Each request includes `X-ARC-Signature` — an HMAC-SHA256 hex digest of the raw request body, signed with the webhook secret. The page provides a ready-to-use TypeScript verification function using `crypto.timingSafeEqual`.

**Retry policy:** 3 max retries on non-2xx or timeout, exponential backoff (~10s, ~60s, ~300s). 30-second endpoint timeout.

**Best practices listed:** Respond quickly with 2xx; handle duplicates via `event_id`; verify signatures on every request; use a dedicated endpoint; log and monitor.

### Status (`/status`)

Live service health dashboard. Four monitored services:

| Service | Uptime |
|---------|--------|
| Core API | 99.99% |
| Webhook Delivery | 99.99% |
| Authentication | 99.99% |
| Marketplace | 99.98% |

Status states: **Operational** (green), **Degraded** (amber), **Outage** (red). Banner at top shows overall system state. Historical uptime section: 30-day and 90-day rolling windows, average response time (42ms), and 90-day uptime bar chart. Recent incidents section (currently empty — no incidents in last 90 days).

### Developer Dashboard (`/dashboard`)

KPI cards, usage chart, and quick actions for authenticated developers.

**Four KPI cards:**
- Total Requests (all-time)
- Success Rate (% of non-error responses)
- Avg Latency (ms)
- Quota Used (% of monthly quota)

**Onboarding banner** (shown until dismissed or 100% complete): 5-step checklist with progress bar.

| Step | Description |
|------|-------------|
| API Key | Generated first API key |
| First Request | Made at least one API call |
| Webhook | Configured a webhook endpoint |
| SDK | Downloaded an SDK |
| Plan | Upgraded from free tier |

"Continue setup" link → `/onboarding`.

**Usage chart:** `UsageChart` — 7-day request volume (randomly seeded demo data; live data populated by `dashboard.usage`).

**Quick actions:** Create API Key → `/keys`; Add Webhook → `/webhooks/manage`; View Documentation → `/docs`.

**Monthly summary:** API calls this month, bandwidth consumed (MB), and error count — sourced from `dashboard.usage`.

### API Keys (`/keys`)

List and management of the developer's API keys.

Each **KeyCard** shows:
- Key name + type badge (green "Live" or blue "Test") or "Cancelled" badge if revoked
- Key prefix (e.g. `arc_live_sk_...`) — the full key is never re-displayed after creation
- Last used (relative time) and creation date

**Create Key dialog** (`KeyCreationDialog`): Choose key name and type (Live or Test). On creation, the full key is shown once — copy it before closing.

**Revoke:** Destructive confirm dialog ("This cannot be undone. Any applications using this key will immediately lose access.").

Active keys and revoked keys are listed separately. Revoked keys are shown at 60% opacity.

---

## 5. Key Workflows

### Workflow 1 — Getting an API Key (New Developer)

1. Navigate to `/` and click **Get Started Free**.
2. On `/login`, create an account with email and password.
3. Complete the onboarding flow at `/onboarding` (optional but recommended).
4. Navigate to `/keys`.
5. Click **Create API Key**. Choose key name and type (start with "Test" for development).
6. Copy the full key from the creation dialog — it is only shown once.
7. Make a test request:
   ```bash
   curl https://api.arc.io/v1/masters/mst_abc123 \
     -H "Authorization: Bearer arc_test_sk_..."
   ```
8. When ready for production, create a Live key and update your integration.

### Workflow 2 — Setting Up Webhook Delivery

1. Navigate to `/webhooks` to review the event catalog and understand the payload format.
2. Implement signature verification in your endpoint using `X-ARC-Signature` + HMAC-SHA256.
3. Navigate to `/webhooks/manage` and add your webhook URL.
4. Select the event types you want to receive.
5. Test delivery from the manage page.
6. In your endpoint, process the event asynchronously — return 200 immediately.

### Workflow 3 — Monitoring API Usage

1. Log in and navigate to `/dashboard`.
2. Review the four KPI cards: request volume, success rate, latency, quota usage.
3. Check the 7-day usage chart for request volume trends.
4. Navigate to `/dashboard/analytics` for detailed breakdowns (by endpoint, error type, time window).
5. If quota usage exceeds 80%, navigate to `/subscription` to upgrade the plan.

### Workflow 4 — Upgrading a Subscription

1. Navigate to `/subscription`.
2. Review the current plan and quota usage.
3. Click the desired plan to upgrade.
4. Choose billing interval (monthly or annual — annual saves ~17%).
5. Complete the payment flow. The new quota limit takes effect immediately.

### Workflow 5 — Revoking a Compromised Key

1. Navigate to `/keys`.
2. Find the compromised key by name or prefix.
3. Click **Revoke** on the key card.
4. Confirm the destructive dialog.
5. The key is immediately deactivated — all requests using it will receive 401.
6. Create a new key to replace it.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `.env.local` | `http://localhost:3000` | ARC API base URL |
| `PORT` | `package.json` dev script | `4100` | Next.js dev server port |
| API access token TTL | ARC API config | 15 minutes | JWT access tokens expire after 15 minutes; use refresh token to renew |

**Subscription tiers** (authoritative source: `subscription/page.tsx`):

| Plan | Monthly | Annual | Requests/mo | Rate Limit | API Keys | Support |
|------|---------|--------|-------------|-----------|----------|---------|
| Free | $0 | $0 | 1,000 | 1/s | 1 | Community |
| Starter | $29 | $290 | 10,000 | 5/s | 5 | Email |
| Professional | $99 | $990 | 100,000 | 20/s | Unlimited | Priority |
| Enterprise | Custom | Custom | Unlimited | 100/s | Unlimited | Dedicated |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Dashboard shows "Unable to load dashboard data" | `GET /v1/developers/:id/dashboard` failed | Verify JWT; check API is reachable on port 3000 |
| API key prefix shown as `arc_live_sk_...` but key doesn't work | Key was revoked | Create a new key |
| `401 Invalid signature` on webhook endpoint | HMAC verification failed | Ensure you are comparing the raw request body, not the parsed JSON; use `timingSafeEqual` |
| Quota Used KPI shows 100% | Monthly request quota exhausted | Upgrade plan at `/subscription`; quota resets on billing cycle start |
| `/dashboard` shows blank KPIs | `developer` context not loaded — auth token expired | Sign out and sign back in |
| Webhook deliveries missing | Endpoint returning non-2xx | Check endpoint health; view delivery failures in `/webhooks/manage` |

---

## 8. Troubleshooting

**Problem:** Developer can log in but dashboard shows nothing.
**Check:** Open browser devtools → Network tab → look for `GET /v1/developers/:id/dashboard`. If it returns 404, the developer record may not have been created in the backend.
**Fix:** Log out, re-register, and ensure the backend developer provisioning step runs on account creation. If the endpoint returns 200 but dashboard is blank, check that `dashboard.stats` is populated (may be empty for new accounts with zero API calls).

---

**Problem:** Webhook events are not being delivered.
**Check:** Navigate to `/webhooks/manage` and look at the delivery log for the endpoint. Check the endpoint URL is publicly reachable (not `localhost`).
**Fix:** If the delivery log shows the event was sent but your endpoint didn't receive it, check firewall rules. If delivery shows failed retries (all 3 exhausted), your endpoint was unreachable during the retry window — fix the endpoint and wait for the next event trigger.

---

**Problem:** API key was created but the prefix shown is different from what the documentation examples show.
**Check:** The full key is only shown once at creation time. The portal stores only the `key_prefix` (masked) and a hash of the full key for security.
**Fix:** If the key is lost, revoke it and create a new one. There is no way to recover a lost key.

---

**Problem:** Rate limit errors (`429 Too Many Requests`) on the Free plan.
**Check:** Free plan is limited to 1 request/second. Burst requests will be throttled.
**Fix:** Upgrade to Starter (5/s) or Professional (20/s) at `/subscription`, or add request queuing/delays in your integration code.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Developer account** | An authenticated account in the Developer Portal used to manage API keys and subscriptions |
| **API key** | A credential (`arc_live_sk_...` or `arc_test_sk_...`) used to authenticate calls to the ARC API |
| **Live key** | An API key for production use; billed against the account's quota |
| **Test key** | An API key for development use; calls may be sandboxed or reduced-rate depending on plan |
| **Quota** | Monthly request limit per plan tier; resets at the billing cycle start date |
| **Rate limit** | Maximum requests per second for the account's plan tier |
| **Webhook** | An HTTP endpoint that receives real-time ARC platform events via POST |
| **`X-ARC-Signature`** | HMAC-SHA256 hex digest header included on every webhook delivery; must be verified before processing |
| **`event_id`** | Unique identifier per webhook delivery; use for idempotency to avoid processing the same event twice |
| **Onboarding checklist** | 5-step progress tracker shown on the dashboard: API Key, First Request, Webhook, SDK, Plan |
| **`ApiReferencePanel`** | Three-panel interactive API reference component; categories defined in `lib/apiReference.ts` |
| **`useDeveloper()`** | React context hook providing the authenticated developer record throughout the portal |
| **`devApi`** | API client module (`lib/api.ts`) for developer-specific backend endpoints |
| **Backoff** | Retry delay strategy: webhook retries at ~10s, ~60s, ~300s intervals after initial failure |
