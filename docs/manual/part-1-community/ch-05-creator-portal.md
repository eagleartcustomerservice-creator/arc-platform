---
chapter: 05
title: "Creator Portal"
part: "1 — Community"
cluster: "Community"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 05 — Creator Portal

**Part:** 1 — Community | **Cluster:** Community | **Last updated:** 2026-04-05

---

## 1. Overview

The Creator Portal (also called the Artist Portal) is the artist-facing management dashboard at port 3200. Artists use it to manage their master asset catalog, track works through the production lifecycle, create token editions, monitor earnings and royalties, and connect a Stripe account for direct payouts.

Every page requires authentication. The shell redirects unauthenticated visitors to `/login` immediately using `window.location.replace('/login')` — there are no publicly accessible pages.

The portal is built with `useSessionAuth`, a shared hook that checks the JWT session via `GET /auth/me` and exposes the authenticated actor object. Artist-scoped data (masters, earnings, payouts) is always fetched against the current actor's `person_id`.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Artist / Creator** | Full ��� own works, editions, earnings, payouts | Primary audience |
| **Artist (Established, Master, Legendary)** | Full + elevated capabilities | Higher-tier artists have expanded edition creation limits |
| **Marketplace Admin** | Can view artist data for support purposes | Read-only from their portal |

Authentication is required for all routes. The `useSessionAuth` hook manages session state. JWT is stored server-side as a cookie (creator session cookie) in addition to the `arc_access_token` in `localStorage`.

---

## 3. Architecture

```
Browser (port 3200)
  layout.tsx / AuthenticatedShell.tsx — full auth gate, sidebar, topbar, CortexRail
  app/page.tsx          — Creator Dashboard (home)
  app/works/            — master asset library
  app/works/new/        — upload new master asset
  app/works/detail/     — single master asset detail and lifecycle management
  app/production/       — production tracker (print jobs for artist's works)
  app/editions/         — token edition manager
  app/editions/new/     — create new token edition
  app/revenue/          — revenue analytics dashboard
  app/earnings/         — earnings and royalties transaction history
  app/insights/         — collector insights (who holds the artist's works)
  app/payouts/          — Stripe Connect payout management
  app/payouts/history/  — payout history
  app/payouts/settings/ — payout settings
  app/payouts/connect/return/   — Stripe Connect onboarding return handler
  app/payouts/connect/refresh/  — Stripe Connect onboarding refresh handler
  app/support/          — support ticket and contact
```

**Backend dependencies:**

| Route | Purpose |
|-------|---------|
| `GET /masters` | List the artist's master assets |
| `POST /masters` | Upload a new master asset |
| `GET /masters/:id` | Single master asset detail |
| `PATCH /masters/:id` | Update master asset metadata |
| `GET /tokens` | List tokens for the artist's works |
| `POST /tokens` | Create a new token edition |
| `GET /financials/earnings/:personId` | Earnings history and lifetime totals |
| `GET /financials/revenue` | Revenue analytics |
| `GET /payouts/dashboard` | Payout dashboard with Stripe Connect status |
| `GET /payouts/history` | Payout transaction history |
| `POST /payouts/connect/onboard` | Initiate Stripe Connect onboarding |
| `GET /payouts/connect/status` | Stripe Connect verification status |
| `GET /marketplace/community-overview` | Network-wide marketplace stats (listings, activity) |

---

## 4. Interface Walkthrough

### Shell: Authenticated layout

`AuthenticatedShell` is a `'use client'` wrapper that:
1. Checks session via `useSessionAuth` on mount — shows a spinner while checking.
2. If unauthenticated and not on `/login`, calls `window.location.replace('/login')` and shows a spinner during redirect.
3. If authenticated, renders the full chrome: left sidebar, topbar, and content area.

The sidebar has 8 navigation items and a Support link at the bottom:

| Nav Item | Route | Purpose |
|----------|-------|---------|
| Home | `/` | Creator Dashboard |
| Artwork Hub | `/works` | Master asset library |
| Production Tracker | `/production` | Print job status for own works |
| Token Manager | `/editions` | Edition creation and management |
| Revenue Dashboard | `/revenue` | Financial analytics |
| Earnings & Royalties | `/earnings` | Transaction history |
| Collector Insights | `/insights` | Collector demographics and engagement |
| Payouts | `/payouts` | Stripe Connect, payout history |
| Support | `/support` | Contact and help tickets |

The topbar shows "Creator Dashboard" as a heading, the authenticated actor's name as a pill badge, a notification bell, and a menu button. A Sign Out button at the sidebar bottom calls `logout()`.

The portal wraps content in `CortexRailProvider scope="artist"` and renders `CortexRail`, which provides a floating Cortex AI access rail scoped to artist-relevant tools.

### Creator Dashboard (Home, `/`)

**KPI row** — four stat cards:
- **My Works** — total master asset count
- **Certified Works** — assets with `is_certified: true`
- **Lifetime Earnings** — total from `financials/earnings/:personId`
- **Network Active Listings** — from `/marketplace/community-overview`

**Quick Actions** — four buttons: Upload New Work (`/works/new`), Manage Works (`/works`), Open Token Manager (`/editions`), Contact Support (`/support`).

**Production Pipeline panel** — counts of master assets by lifecycle state:

| State | Meaning |
|-------|---------|
| `captured` | File uploaded, awaiting certification |
| `certified` | Passed optical certification |
| `active_circulation` | In the active marketplace |
| `distributed` | Editions distributed to collectors |
| `archived` | Removed from active circulation |

**Recent Works panel** — up to 6 most recently created masters with title, state, and creation date. Links to `/works` for the full list.

**Recent Earnings panel** — up to 6 recent financial transactions with description, date, and amount. Positive amounts (sales, royalties) are green; negative (fees, adjustments) are red.

### Artwork Hub (`/works`)

Full list of the artist's master assets. Each row shows:
- Title
- State badge (color-coded: gold for certified, green for active_circulation, gray for captured/archived, blue for distributed)
- Creation date

A **New Work** button links to `/works/new`. Clicking a row navigates to `/works/detail?masterId=...` for the full detail view.

### Upload New Work (`/works/new`)

Upload form for a new master asset: title, era/collection, image file (original high-res), and initial metadata. Submits to `POST /masters`. After upload, the asset enters `captured` state and awaits optical certification via the Chroma pipeline.

### Works Detail (`/works/detail`)

Single master asset view with full metadata, lifecycle state, certification history, fingerprint hash, edition summary, print job status, and rights configuration. Allows updating metadata (`PATCH /masters/:id`) and transitioning the lifecycle state if the actor has the required capability.

### Production Tracker (`/production`)

Print production status for all print jobs associated with the artist's works. Shows job state (queued, in_production, completed, failed), print provider, substrate, and estimated completion.

### Token Manager (`/editions`)

Lists all token editions across the artist's masters. Edition fields: master title, edition type (original/limited/open/digital), token count, price, and current status. The **New Edition** button links to `/editions/new`.

### New Edition (`/editions/new`)

Form to create a new token edition: select master asset, edition type, token count (for limited editions), price in USD, and sale start date. Submits to `POST /tokens`.

### Revenue Dashboard (`/revenue`)

Aggregated financial analytics: total revenue, revenue by edition type, monthly revenue trend, and top-earning assets.

### Earnings & Royalties (`/earnings`)

Full transaction history for the artist: primary sales (initial token sales), secondary royalties (resale royalty income), fractional dividends, and fee deductions. Each row shows the transaction description, date, and amount.

### Collector Insights (`/insights`)

Demographic and engagement data about collectors who hold the artist's works: geographic distribution, collection duration, re-purchase rates, and collector tier breakdown.

### Payouts (`/payouts`)

Stripe Connect payout management. The page reads the artist's `ConnectVerificationState` from `GET /payouts/connect/status` and displays a status banner:

| Status | Banner | Description |
|--------|--------|-------------|
| `not_started` | Gold — "Not Connected" | No Stripe account linked; button to start onboarding |
| `pending_onboarding` | Amber — "Setup Incomplete" | Stripe onboarding started but not finished; resume link |
| `restricted` | Blue — "Verification Pending" | Stripe is reviewing the account |
| `verified` | Green — "Active" | Account verified; payouts are enabled |
| `disabled` | Red — "Disabled" | Account disabled by Stripe; contact support |

**Payout Dashboard KPIs** — from `GET /payouts/dashboard`:
- Available Balance — can be requested for immediate payout
- Pending Balance — upcoming payouts in transit
- Total Paid Out — lifetime payout total
- Last Payout — date and amount of most recent payout

Buttons: **Request Payout**, **Connect Stripe** (if `not_started`), **Resume Setup** (if `pending_onboarding`).

### Payout History (`/payouts/history`)

Full chronological list of completed payouts with date, amount, Stripe transfer ID, and status.

### Payouts Settings (`/payouts/settings`)

Configure payout frequency (manual, weekly, monthly), minimum payout threshold, and notification preferences.

### Stripe Connect Onboarding Flow

The onboarding flow uses Stripe's hosted Connect onboarding:
1. `POST /payouts/connect/onboard` returns a Stripe-hosted URL.
2. Artist is redirected to Stripe to complete identity verification and bank account setup.
3. On completion, Stripe redirects to `/payouts/connect/return` — the portal updates the Connect status and redirects to `/payouts`.
4. If onboarding is interrupted, Stripe redirects to `/payouts/connect/refresh` — the portal generates a new onboarding link and redirects the artist back to Stripe.

---

## 5. Key Workflows

### Workflow 1 — Uploading a New Work

1. Navigate to **Artwork Hub** → click **New Work**, or click **Upload New Work** from the Dashboard.
2. Fill in title, era/collection, and attach the high-resolution image file.
3. Submit the form. The asset is created in `captured` state.
4. The asset appears in the Artwork Hub with a gray "Captured" badge.
5. Contact a Chroma operator to schedule optical certification (see Chapter 13 — CMS Studio).

### Workflow 2 — Creating a Token Edition for a Certified Work

1. Confirm the work has state `certified` in the Artwork Hub.
2. Navigate to **Token Manager** → click **New Edition**.
3. Select the certified master asset from the dropdown.
4. Choose edition type: limited (enter token count), open, or digital.
5. Set the price in USD and the sale start date.
6. Submit. Tokens are created in `pending` state and queued for minting.
7. Once minted (blockchain attestation complete), the listing appears on the Marketplace.

### Workflow 3 — Connecting a Stripe Account for Payouts

1. Navigate to **Payouts** in the sidebar.
2. If status is "Not Connected", click **Connect Stripe**.
3. Complete Stripe's hosted onboarding: identity verification, bank account details, tax information.
4. On return to the portal, status updates to "Verification Pending" (Stripe is reviewing) or "Active" (immediately verified for some accounts).
5. Once active, use **Request Payout** to initiate a transfer to your bank account.

### Workflow 4 — Reviewing Earnings

1. Navigate to **Earnings & Royalties** in the sidebar.
2. Review the full transaction history. Sales income is shown in green; deductions in red.
3. For a higher-level view, navigate to **Revenue Dashboard** for monthly trend charts and per-asset revenue breakdown.

### Workflow 5 — Tracking a Print Job

1. Navigate to **Production Tracker** in the sidebar.
2. All print jobs for your works are listed with job state, substrate, provider, and estimated completion.
3. If a job shows "failed", contact the Eagle Portal operator or submit a support ticket via `/support`.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `web/artist-portal/.env.local` | `http://localhost:3000` | Backend API base URL |
| Portal port | `web/artist-portal/package.json` `dev` script | `3200` | Creator Portal port |
| `STRIPE_SECRET_KEY` | Backend `.env` | — | Required for Stripe Connect onboarding flows |
| `STRIPE_CONNECT_CLIENT_ID` | Backend `.env` | — | Stripe Connect application client ID |
| Session cookie | Backend auth middleware | — | Creator portal uses cookie-based session; JWT stored in cookie via `/auth/login` |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Portal redirects immediately to `/login` | No active session or JWT expired | Log in with artist credentials at `/login` |
| "No works yet" on Artwork Hub | No master assets for this account | Upload a new work via `/works/new` |
| Upload fails with 413 | File size exceeds the upload limit | Compress the file. The default max upload size is set in the backend `BODY_LIMIT` configuration. |
| Stripe Connect shows "Disabled" | Stripe has disabled the account | Contact Stripe support directly. ARC cannot re-enable a Stripe-disabled account. |
| Token edition creation fails | Work is not in `certified` state | A work must be optically certified before it can be tokenized. Check the state in the Artwork Hub. |
| Payout request fails | Stripe Connect is not verified | Complete Stripe onboarding and wait for verification before requesting payouts. |
| Recent Earnings shows empty | No transactions exist | Expected for new accounts. Earnings populate as artworks sell. |

---

## 8. Troubleshooting

**Problem:** Portal spins indefinitely on load without redirecting to login
**Check:** Is the backend running? The `useSessionAuth` hook calls `/auth/me` — if the backend is down, it may hang.
**Fix:** Start the backend with `npm run dev:api`. If the backend is running but the call hangs, check for a missing `JWT_SECRET` or a CORS configuration mismatch.

---

**Problem:** Works show up in the Artwork Hub but Lifetime Earnings stays at $0.00
**Check:** Is `artistId` being resolved? Open browser devtools → Network and check the `/financials/earnings/:personId` request.
**Fix:** If the request URL contains an empty personId (e.g., `/financials/earnings/`), the `useSessionAuth` hook is returning an empty actor. Ensure the JWT contains a valid `sub` claim matching a `person_id` in the database.

---

**Problem:** Stripe Connect onboarding return page shows an error
**Check:** Are `STRIPE_SECRET_KEY` and `STRIPE_CONNECT_CLIENT_ID` set in the backend `.env`?
**Fix:** Set both environment variables and restart the backend. If they are set but the error persists, check the Stripe dashboard for the account status.

---

**Problem:** New token edition created but not appearing on the Marketplace
**Check:** Is the token in `active` state? Has the blockchain mint completed?
**Fix:** Token listings only appear on the Marketplace after blockchain attestation. Check the `nft_mint_queue` in the Admin Console for pending mints. If the queue is stuck, restart the mint processor or ask Cortex: "What is the current mint backlog?"

---

**Problem:** CortexRail does not appear in the Creator Portal
**Check:** Is the `CortexRailProvider` rendering? Is `NEXT_PUBLIC_API_URL` pointing to the backend?
**Fix:** The CortexRail requires an active backend connection. If the backend is offline, the rail renders but shows no tools. Confirm the backend is running and the API URL is correctly configured.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Creator Portal** | The artist-facing management dashboard at port 3200. Also called Artist Portal. |
| **Master Asset** | A source creative work (photograph, video, print file) uploaded by an artist. The canonical record from which editions and derivatives are created. |
| **Lifecycle state** | One of five states for a master asset: captured (uploaded, awaiting certification), certified (optically certified), active_circulation (live on marketplace), distributed (editions distributed), archived (removed). |
| **Token Edition** | A set of tokens issued from a master asset. Types: original (one-of-one), limited (fixed count), open (unlimited), digital (NFT). |
| **Stripe Connect** | Stripe's platform-to-artist payout product. Artists complete onboarding to link a bank account for receiving sales proceeds. |
| **ConnectVerificationState** | Stripe Connect account status: not_started, pending_onboarding, restricted, verified, disabled. |
| **CortexRail** | A floating AI assistant rail embedded in the Creator Portal sidebar, scoped to artist-relevant Cortex tools. |
| **Optical Certification** | The process of scanning and analyzing an artwork's physical or digital quality metrics via the Chroma pipeline. Required before an asset can be tokenized. |
| **Royalty** | A percentage of each secondary sale (resale) of the artist's token, automatically credited to the artist's earnings balance. |
| **Era / Collection** | A metadata grouping field for master assets. Artists can organize works into named series or collections. |
| **useSessionAuth** | The shared React hook (`@arc/shared/hooks/useSessionAuth`) that manages artist session state, actor identity, and logout. |
