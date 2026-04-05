---
chapter: 04
title: "Marketplace"
part: "1 — Community"
cluster: "Community"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 04 — Marketplace

**Part:** 1 — Community | **Cluster:** Community | **Last updated:** 2026-04-05

---

## 1. Overview

The Marketplace is the buyer-facing storefront for ARC. It runs at port 3100 and allows collectors and buyers to discover, browse, and purchase verified fine art editions backed by on-chain certificates of authenticity. Every artwork listed has been optically certified and carries a full provenance chain — a fingerprint, quality score, sealed color transform, and Polygon Amoy blockchain attestation.

The Marketplace is the only ARC portal that is partially public. The home page, discover grid, artist profiles, and certificate verification are accessible without authentication. Cart, checkout, dashboard, personal collection, and fractional ownership features require a signed-in account.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Unauthenticated visitor** | Browse only — home, discover, artists, galleries, verify | No account required; cannot purchase |
| **Collector / Buyer** | Full — browse, purchase, dashboard, collection, fractional | Standard buyer account |
| **Marketplace Admin** | Full + admin actions — KYC review, listing management | Requires `cap:marketplace.*` capabilities |
| **Artist / Creator** | Browse + own listings | Artists can also view their works listed by others |

Buyers log in at `/login`. The portal stores the JWT in `localStorage` as `arc_access_token` and calls `GET /auth/me` to verify it on page load. There is no automatic redirect to login for public pages — protected pages (Dashboard, Collection) show a sign-in prompt if the token is absent.

---

## 3. Architecture

```
Browser (port 3100)
  layout.tsx         — left sidebar nav (lg+), topbar search + sign in, footer
  app/page.tsx       — home: hero, edition tier cards, recent listings grid
  app/discover/      — filterable listing grid (search, filter by edition type, sort)
  app/listings/[id]/ — listing detail page: artwork, price, provenance summary, purchase
  app/artists/       — artist directory: name, works count, active listings
  app/galleries/     — gallery directory
  app/editions/      — listings filtered by tier (original/limited/open/digital)
  app/shop/          — physical print shop
  app/prints/        — print configurator (size, substrate, finish, edition count)
  app/dashboard/     — Collector Dashboard (auth-gated)
  app/collection/    — personal holdings (auth-gated)
  app/passport/      — asset passport viewer (provenance, certifications, blockchain)
  app/verify/        — public certificate verification by ID
  app/events/        — live events calendar
  app/universe/      — ARC Universe (collector community hub)
  app/about/         — platform overview for buyers
```

**Backend dependencies:**

| Route | Purpose |
|-------|---------|
| `GET /marketplace/discover` | Recent listings for home page and discover grid (up to 24) |
| `GET /marketplace/search` | Filtered, sorted listing search (query, edition type, price range, certified flag) |
| `GET /marketplace/artists` | Artist directory with works count and active listings |
| `GET /marketplace/verify/:id` | Certificate verification by token ID or fingerprint |
| `GET /marketplace/collector-dashboard` | Portfolio analytics: invested, estimated value, gain/loss, holdings, breakdown, top holdings, recent activity, monthly trend |
| `GET /marketplace/collection` | Authenticated collector's token holdings |
| `GET /marketplace/listings/:id` | Single listing detail |
| `POST /marketplace/listings/:id/purchase` | Place a purchase order |

The Marketplace is a **Next.js 15 mixed SSR/client app**. The home page and listings grid use server-side rendering (`export const dynamic = 'force-dynamic'`) to fetch discover data at request time. Dashboard, collection, and cart are `'use client'` components that call the API with the `arc_access_token` JWT from `localStorage`.

---

## 4. Interface Walkthrough

### Layout

The Marketplace uses a persistent left sidebar on large screens (lg+) and a horizontal scrolling mobile nav on smaller screens. The sidebar lists 11 navigation destinations: Home, Galleries, Artists, Shop, Dashboard, My Collection, Asset Passport, Live Events, ARC Universe, Earn ARCCoin. The topbar has a search field (desktop) and a Sign In link.

### Home page (`/`)

Three content sections:

1. **Hero** — "Authenticated Art, Tokenized Editions" heading with an Explore Collection CTA and a Verify Certificate secondary link.

2. **Edition Tiers** — four cards linking to `/editions?tier=original|limited|open|digital`:
   - **Original** — one-of-one authenticated master prints
   - **Limited Edition** — numbered runs of museum-grade reproductions
   - **Open Edition** — accessible prints with full provenance chain
   - **Digital** — NFT-backed digital collectibles

3. **Recent Listings** — a 6-item grid of the most recently listed artworks. Each card shows title, artist, price, and tier label. Sourced from `GET /marketplace/discover`.

### Discover (`/discover`)

A full-width filterable grid of listings. Supports:
- Text search (title, artist name)
- Edition type filter (original, limited, open, digital)
- Price range filter (min/max USD)
- Certified-only toggle
- Sort: recent, price ascending, price descending

Results come from `GET /marketplace/search`. Pagination is handled client-side with limit/offset.

### Listing detail (`/listings/[id]`)

Individual artwork page showing: full-resolution artwork (or placeholder), title, artist name, edition type, price, provenance summary (certified, fingerprinted, blockchain attested), and a purchase button. Purchase requires authentication.

### Artists (`/artists`)

Grid of artist profiles. Each card shows the artist's name, number of works in the catalog, and number of active listings. Ordered by active listings then total works count.

### Editions (`/editions`)

Listings filtered by the `tier` query parameter. Used by the home page edition tier cards.

### Print shop and configurator (`/shop`, `/prints`)

The physical print shop and a dedicated print configurator (`PrintConfigurator.tsx`, `PrintsConfigurator.tsx`) for building custom print orders: substrate, size, finish options. Feeds into the Eagle Customer print pipeline.

### Asset Passport (`/passport`)

A viewer for the complete provenance record of an artwork: fingerprint hash, certification history, sealed color transforms, rights chain, and blockchain attestations. Accessible from listing detail pages and directly via query parameter (`?masterId=...`).

### Certificate Verification (`/verify`)

Public-facing tool. Enter a token ID or fingerprint to retrieve the associated artwork's provenance record and certification status. Calls `GET /marketplace/verify/:id`. No authentication required.

### Collector Dashboard (`/dashboard`)

Authentication-gated analytics view for logged-in collectors:

**Portfolio Summary KPIs** (4 stat cards):
- Total Invested — sum of all purchase amounts
- Estimated Value — current market value estimate
- Gain / Loss — value difference with percentage change (green = positive, red = negative)
- Holdings — total item count

**Investment Breakdown** panel — three-row breakdown by asset type: Digital Tokens (count + total USD), Physical Prints (count + total USD), Fractional Shares (count + total USD + dividends received).

**Top Holdings** panel — up to 6 highest-value items with current value and gain/loss per item. Each row links to the collection page.

**Recent Activity** panel — up to 6 recent transactions: purchases (token_purchase), sales (token_sale), dividends, fractional share buys/sells, and transfers. Purchase amounts shown in red; sales and dividends in green.

**Monthly Spending** chart — simple bar chart of monthly spending over the trailing period. Bar height proportional to monthly total; transaction count shown above each bar.

**Quick Actions** — links to Discover, My Collection, Order History, and Verify Certificate.

### My Collection (`/collection`)

Authenticated view of the collector's held tokens — artwork title, artist, edition type, quantity, purchase price, current value, and gain/loss per holding.

---

## 5. Key Workflows

### Workflow 1 — Discovering and Purchasing an Artwork

1. Open `http://localhost:3100` (or the production Marketplace URL).
2. Browse recent listings on the home page, or click **Explore Collection** to go to `/discover`.
3. Use the search field, edition type filter, and price range to narrow results.
4. Click a listing card to open the detail page at `/listings/[id]`.
5. Review the provenance summary — confirm the artwork is certified and blockchain-attested.
6. Click **Purchase**. If not signed in, the portal prompts for login.
7. Complete checkout. The order is submitted to `POST /marketplace/listings/:id/purchase` and routed through the print fulfillment pipeline if a physical print is selected.

### Workflow 2 — Verifying a Certificate

1. Navigate to `/verify`.
2. Enter the token ID (from a physical certificate or digital asset record) or the fingerprint hash.
3. The portal calls `GET /marketplace/verify/:id` and displays the provenance record: artwork title, artist, certification date, quality score, blockchain transaction hash, and current holder.
4. No account required.

### Workflow 3 — Reviewing the Collector Dashboard

1. Sign in at `/login`.
2. Navigate to **Dashboard** in the sidebar.
3. Review the Portfolio Summary KPIs for an at-a-glance financial summary.
4. Check the Top Holdings panel to see which assets have the most value and gain/loss.
5. Review Recent Activity for any unexpected transactions.
6. Use the Monthly Spending chart to see long-term spending trends.

### Workflow 4 — Viewing an Asset Passport

1. On any listing detail page, click the **View Passport** link.
2. The Asset Passport page loads the complete provenance record: fingerprint hash, all certification events, sealed color transform, rights history, and blockchain attestations.
3. Copy the fingerprint hash to cross-reference against the physical certificate if applicable.

### Workflow 5 — Building a Custom Print Order

1. Navigate to **Shop** in the sidebar, then click **Print Configurator** or go to `/prints`.
2. Select substrate (canvas, paper, metal, etc.), size, and finish.
3. Review the price estimate.
4. Submit the order. It is routed to the Eagle Customer print pipeline for fulfillment.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `web/marketplace/.env.local` | `http://localhost:3000` | Backend API base URL |
| `NEXT_PUBLIC_SITE_URL` | `web/marketplace/.env.local` | `https://marketplace.arc.art` | Used for OG metadata `metadataBase` |
| Portal port | `web/marketplace/package.json` `dev` script | `3100` | Marketplace portal port |
| Discover page size | `marketplaceCommunity.ts` (hardcoded) | `24` items | Max items returned by `/marketplace/discover` |
| Search page size | `marketplaceCommunity.ts` (hardcoded) | `24` items (max 100) | Default limit for `/marketplace/search` |
| Artist listing limit | `marketplaceCommunity.ts` (hardcoded) | `24` (max 100) | Items per page in artist directory |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Home page shows "No listings yet" | No active token listings in the database | Seed listings or confirm `sim-seed.mjs` has been run: `node scripts/sim-seed.mjs` |
| `401 Unauthorized` on Dashboard load | JWT expired or absent | Sign in at `/login`. JWT is stored in `localStorage['arc_access_token']`. |
| `404` on `/listings/[id]` | Listing ID does not exist or has been removed | Confirm the ID is correct. Listing may have been sold or delisted. |
| Certificate verification returns "Not found" | Token ID or fingerprint does not match any record | Confirm the token ID from the physical certificate. IDs are case-sensitive UUIDs. |
| Dashboard shows all zeros | Collector has no holdings | Expected for new accounts. Purchase artworks to populate the dashboard. |
| Print configurator price shows 0 | SKU combination not found in pricing table | Select a different substrate/size/finish combination. |
| `NEXT_PUBLIC_SITE_URL` warning in build | Env var not set for production | Set `NEXT_PUBLIC_SITE_URL` to the production domain in the K8s ConfigMap. |

---

## 8. Troubleshooting

**Problem:** Marketplace home page loads but shows no artworks
**Check:** Is the backend running? Does `curl http://localhost:3000/marketplace/discover` return listings?
**Fix:** If the endpoint returns an empty array, run the simulation seed: `node scripts/sim-seed.mjs`. If the endpoint fails entirely, start the backend with `npm run dev:api`.

---

**Problem:** Clicking "Purchase" on a listing redirects to the login page, but after logging in the cart is lost
**Check:** Is the `redirectBack` query parameter being preserved through the login flow?
**Fix:** This is a known limitation — the login redirect does not restore cart state. After logging in, navigate back to the listing manually.

---

**Problem:** Dashboard shows "Sign in to view your dashboard" even though the user is logged in
**Check:** Is `localStorage['arc_access_token']` set? Is the `GET /auth/me` call succeeding?
**Fix:** The dashboard calls `api.auth.me()` on mount to validate the token. If the token is stale or the backend restarted with a new `JWT_SECRET`, the check fails. Clear `arc_access_token` from localStorage and log in again.

---

**Problem:** Asset Passport loads but shows no blockchain attestation
**Check:** Has the token been minted? Check the token's `blockchain_status` field in the database.
**Fix:** Blockchain attestation is queued asynchronously. If the artwork was recently certified, the attestation may not have been processed yet. Check the `nft_mint_queue` via the Admin Console or ask Cortex: "What is the current mint backlog?"

---

**Problem:** Certificate Verification shows stale data after an asset update
**Check:** Is `export const dynamic = 'force-dynamic'` set on the verify page?
**Fix:** The verify page should use dynamic rendering. If it was accidentally converted to static, add `export const dynamic = 'force-dynamic'` to `web/marketplace/app/verify/page.tsx`.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Marketplace** | The buyer-facing ARC portal at port 3100. Allows discovery, purchase, and provenance verification of certified artworks. |
| **Listing** | An active offer to sell a token on the Marketplace. Has a price, tier, and status (active, sold, delisted). |
| **Edition tier** | One of four categories: original (one-of-one), limited (numbered run), open (unlimited), digital (NFT). |
| **Token** | The unit of ownership for an artwork on ARC. Tied to a master asset and issued to a collector's wallet on purchase. |
| **Asset Passport** | The complete provenance record for an artwork: fingerprint, certifications, color transform, rights chain, and blockchain attestations. |
| **Certificate Verification** | The public tool at `/verify` that looks up an asset's provenance record by token ID or fingerprint hash. |
| **Collector Dashboard** | The authentication-gated analytics view showing portfolio value, investment breakdown, top holdings, recent activity, and spending trends. |
| **Fractional Shares** | Partial ownership of a high-value artwork sold in shares. Holders receive dividends when the artwork generates revenue. |
| **Digital Token** | An NFT-backed digital collectible — a token without a physical print component. |
| **Physical Print** | A tangible print fulfillment tied to a token purchase. Routed through the Eagle Customer → Eagle Portal → EFOS pipeline. |
| **KYC** | Know Your Customer — identity verification required for high-value purchases. Managed via the `AdminKycDashboard` and `KycStatusBanner` components. |
| **Print Configurator** | The interactive tool at `/prints` for customizing substrate, size, and finish for a physical print order. |
| **ARCCoin** | The platform's reward token. Earned through marketplace activity; spendable on platform services. Managed at `/earn`. |
