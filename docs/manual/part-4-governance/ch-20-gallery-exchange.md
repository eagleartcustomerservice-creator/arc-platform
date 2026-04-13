---
chapter: 20
title: "Gallery Exchange"
part: "4 — Governance"
cluster: "Governance"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 20 — Gallery Exchange

**Part:** 4 — Governance | **Cluster:** Governance | **Last updated:** 2026-04-05

---

## 1. Overview

Gallery Exchange (`web/gallery-exchange`, port **4300**) is ARC's authenticated fractional art trading platform for gallery operators, collectors, and institutional investors. It provides a secondary marketplace for buying, selling, and managing fractional ownership positions in museum-grade artworks, with integrated dividend tracking, governance voting, and AI-assisted analysis via CortexRail.

Unlike the public-facing **ARC Exchange** (Chapter 19), Gallery Exchange is entirely behind authentication — there are no marketing pages or anonymous browsing. All sections require a valid ARC account with specific capabilities. Access to each section is capability-gated via the ARC CBAC system. The interface uses a persistent left sidebar shell (similar to the admin portal) rather than a top-navigation layout.

The 2.5% transaction fee applies to all executed trades. No fee is charged for placing or cancelling unfilled orders.

---

## 2. Who Uses It

| Role | Capabilities Required | Notes |
|------|----------------------|-------|
| Collector / Investor | `cap:ops.fractional.read`, `cap:ops.secondary_market.read`, `cap:ops.secondary_market.create` | Browse, trade, manage holdings |
| Gallery operator | All above + `cap:ops.fractional.governance` | Also votes on governance proposals |
| Fractional-read-only user | `cap:ops.fractional.read` only | Can view listings, holdings, dividends; cannot trade |
| ARC operator | Manages listings from admin portal; not a primary user here | Gallery Exchange is for buyers/holders, not listing managers |

Nav items are hidden for sections the user lacks the capability to access.

---

## 3. Architecture

```
Browser → Next.js 15 (port 4300)
              │
              ├── /login            — Only public route
              │
              └── ExchangeShell (auth gate + sidebar layout)
                       │
                       ├── 224px left sidebar: Logo + ExchangeNav + footer
                       ├── Sticky top bar: breadcrumb + user avatar + Sign Out + CortexRail toggle
                       ├── CortexRail (scope="marketplace")
                       │
                       └── Route content
                                ├── /              — Market overview + holdings preview + IPO cards
                                ├── /discover      — Full artwork listing grid
                                ├── /analytics     — Market analytics
                                ├── /trade         — Quick Trade (artwork selector + order book + entry)
                                ├── /orders        — My open and filled orders
                                ├── /trades        — Completed trade history
                                ├── /portfolio     — Full holdings + portfolio chart
                                ├── /dividends     — Dividend income history
                                ├── /governance    — Shareholder proposals
                                └── /governance/[proposal_id] — Proposal detail + vote
                                         │
                                         └── ARC API (port 3000) — /ops/* routes
                                                  ├── GET  /ops/marketplace/statistics
                                                  ├── GET  /ops/fractional-listings
                                                  ├── GET  /ops/fractional-listings/active
                                                  ├── GET  /ops/fractional-shares/my-holdings
                                                  ├── GET  /ops/marketplace/trades
                                                  ├── GET  /ops/marketplace/orderbook/:id
                                                  ├── GET  /ops/marketplace/price-history/:id
                                                  ├── POST /ops/marketplace/orders
                                                  └── GET  /ops/fractional-dividends/my-dividends
```

**Key components:**

- `ExchangeShell` — App-level shell: renders sidebar, top bar, CortexRail, main content; enforces auth gate for all non-login routes
- `ExchangeNav` — Capability-gated sidebar navigation (4 sections, 9 items)
- `OrderEntryPanel` — Limit/market order form with fee preview and confirmation
- `OrderBookDisplay` — Bid/ask depth table for selected listing
- `PriceChart` — Historical price chart for selected listing
- `ShareFundingBar` — Funding progress bar for IPO listings (sold_shares / total_shares)
- `StatCard` — KPI card used on the dashboard and dividends page
- `ProposalCard` — Governance proposal card with vote bar and quorum status
- `VotePanel` — For/Against/Abstain voting controls
- `ArtworkCard` — Card tile for artwork listings in the discovery grid

---

## 4. Interface Walkthrough

### ExchangeShell Layout

All authenticated pages use a fixed two-column layout:

```
┌─────────────┬───────���─────────────────────────────────┐
│   Sidebar   │  Sticky top bar                         │
│  (224px)    │  [breadcrumb | avatar | Sign Out | ⚡]   │
│  ─────────  ├─────────────────────────────────────────┤
│  GALLERY    │                                         │
│  Art Shares │  Page content                           │
│             │  (scrollable main area)                 │
│  ExchangeNav│                                         │
│             │                                         │
│  ─────────  │                                         │
│  v1.0 risk  │                                         │
│  disclaimer │                                         │
└─────────────┴─────────────────────────────────────────┘
```

**Sidebar** — Logo area: "GALLERY" (green accent) + "Art Shares" badge. Below logo: `ExchangeNav`. At bottom: "Gallery Exchange v1.0" label + risk disclaimer text.

**Top bar** — Left: "Exchange" breadcrumb + separator + user avatar initial ("C") + "Collector" label + separator + **Sign Out** button. Right: CortexRail toggle button (opens the AI assistant rail).

**CortexRail** — Scope `"marketplace"`. Provides AI analysis assistance for trading decisions, portfolio questions, and governance context.

### ExchangeNav (sidebar)

Capability-filtered. Items are hidden if the user lacks the required capability. Four sections:

**Market**

| Link | Path | Capability |
|------|------|-----------|
| Overview | `/` | `cap:ops.fractional.read` |
| Discover | `/discover` | `cap:ops.fractional.read` |
| Analytics | `/analytics` | `cap:ops.secondary_market.read` |

**Trading**

| Link | Path | Capability |
|------|------|-----------|
| Trade | `/trade` | `cap:ops.secondary_market.create` |
| My Orders | `/orders` | `cap:ops.secondary_market.read` |
| Trade History | `/trades` | `cap:ops.secondary_market.read` |

**Portfolio**

| Link | Path | Capability |
|------|------|-----------|
| Holdings | `/portfolio` | `cap:ops.fractional.read` |
| Dividends | `/dividends` | `cap:ops.fractional.read` |

**Governance**

| Link | Path | Capability |
|------|------|-----------|
| Proposals | `/governance` | `cap:ops.fractional.governance` |

### Market Overview Dashboard (`/`)

Four sections:

**Key Metrics** — Four `StatCard` KPIs:
- 24h Volume (USD)
- Trade Count (number of executed trades in last 24h)
- Active Orders (open orders on the book)
- Unique Traders (distinct users who traded in last 24h)

Fetched from `GET /ops/marketplace/statistics`.

**Your Holdings** — If the user has positions, shows a mini-table (up to 5 rows):
- Artwork title (links to `/artwork/[listing_id]`)
- Shares owned
- Current price per share
- Total market value

Portfolio total displayed in the section subtitle. "Full Portfolio" link → `/portfolio`.

**Active Funding Rounds** — Grid of IPO-stage listings from `GET /ops/fractional-listings/active`. Each card shows:
- Artwork thumbnail placeholder
- Title + artist name
- Price per share
- Funding progress bar (sold_shares / total_shares %)
- Funded percentage text

Empty state: "No active funding rounds at this time. Browse the secondary market for tradeable artworks."

**Recent Trades** — Last 10 trades from `GET /ops/marketplace/trades?limit=10`. Each row shows trade side (buy/sell), shares, price per share, total value, and execution timestamp.

### Discover (`/discover`)

Grid of `ArtworkCard` tiles for all listed artworks. Clicking a card navigates to `/artwork/[listing_id]`.

### Quick Trade (`/trade`)

All-in-one trading page. No per-artwork URLs — instead an artwork selector dropdown at the top.

**How it works panel** (explanatory, always visible):
- **Limit Orders:** Set price, wait for matching counterparty; order stays on book until filled or cancelled
- **Market Orders:** Execute immediately at best available price; fast execution but price may vary
- **Trading Fee:** 2.5% applied to each executed trade; no fee for placing or cancelling

**Artwork selector** — Dropdown of all listings from `GET /ops/fractional-listings`. Selecting a new artwork loads its order book and price chart.

**Three-column layout** (after artwork selection):

| Column | Component | Description |
|--------|-----------|-------------|
| Left | `PriceChart` | Historical price history for the selected listing |
| Middle | `OrderBookDisplay` | Live bids and asks from `GET /ops/marketplace/orderbook/:id` |
| Right | `OrderEntryPanel` | Buy/sell form with limit/market type, quantity, price, fee preview |

Placing an order calls `POST /ops/marketplace/orders`.

### Portfolio — Holdings (`/portfolio`)

Holdings list from `GET /ops/fractional-shares/my-holdings`. Shows each position with:
- Artwork title
- Shares owned (`shares_owned`)
- Average cost basis (`avg_cost`)
- Current price (`current_price`)
- Market value and unrealized P&L

### Dividends (`/dividends`)

Revenue distributions from artworks the user holds shares in.

**Three summary KPIs:**
- Total Received (sum of all paid dividends in USD)
- Pending (sum of pending dividends)
- Distributions (total count)

Fetched from `GET /ops/fractional-dividends/my-dividends`.

**Distribution types:** Exhibition loans, licensing deals, print sales (from `distribution_type` field).

**Payment statuses:** `paid`, `pending`.

**How Dividends Work** panel (informational): Explains that dividends are distributed proportionally to shares held at the time of each distribution event, triggered by exhibition loans, licensing deal closings, or Eagle print sales.

### Governance (`/governance`)

Requires `cap:ops.fractional.governance`. Tabbed view: Active / Passed / Rejected (mirrors ARC Exchange governance).

Each `ProposalCard` shows: title, proposal type, related artwork, vote bar (for/against/abstain), quorum status, expiry.

Click a proposal → `/governance/[proposal_id]` with full details and `VotePanel` (For / Against / Abstain buttons).

---

## 5. Key Workflows

### Workflow 1 — Logging In and Accessing the Dashboard

1. Navigate to `/login`.
2. Enter ARC credentials. On success, redirected to `/` (Market Overview).
3. The sidebar `ExchangeNav` shows only the sections your capabilities permit.
4. If specific sections are missing from the nav, contact an ARC admin to grant the appropriate capabilities.

### Workflow 2 — Purchasing Shares in an Active IPO

1. On the dashboard (`/`), find a listing in **Active Funding Rounds**.
2. Click the listing card → `/artwork/[listing_id]`.
3. Navigate to `/trade`, select the artwork from the dropdown.
4. Review the price and funding progress. During IPO, the order book may show only ask orders at the fixed IPO price.
5. In `OrderEntryPanel`, enter a **Buy** limit order at the listed IPO price with your desired quantity.
6. Review the 2.5% fee preview.
7. Submit the order. It executes immediately if shares are available.

### Workflow 3 — Trading on the Secondary Market

1. Navigate to `/trade`.
2. Select the artwork from the dropdown.
3. Review `PriceChart` for price history and `OrderBookDisplay` for current bids/asks.
4. In `OrderEntryPanel`:
   - **Limit:** Set price (e.g. slightly above best bid for buy) and quantity. Order waits on book.
   - **Market:** Set quantity only. Executes at best available price immediately.
5. Review fee (2.5% of order value).
6. Submit order.
7. Check `/orders` for the order's status.

### Workflow 4 — Tracking Dividend Income

1. Navigate to `/dividends`.
2. Review the three KPI cards: total received, pending, and distribution count.
3. In the distributions table, filter by artwork or distribution type.
4. **Pending** distributions: amounts that have been declared but not yet transferred to your account.
5. **Paid** distributions: already received; included in total received.

### Workflow 5 — Voting on a Governance Proposal

1. Navigate to `/governance`.
2. Select the **Active** tab.
3. Click a proposal card → `/governance/[proposal_id]`.
4. Review the proposal type and terms.
5. In `VotePanel`, click **For**, **Against**, or **Abstain**.
6. Voting power is proportional to your share holdings in the subject artwork at the time voting opens.
7. Monitor quorum status — the proposal needs sufficient total participation to be valid.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `.env.local` | `http://localhost:3000` | ARC API base URL |
| `PORT` | `package.json` dev script | `4300` | Next.js dev server port |
| Trading fee | `components/OrderEntryPanel.tsx` | `2.5%` | Fee applied to all executed trades |
| CortexRail scope | `components/ExchangeShell.tsx` | `"marketplace"` | Scopes AI rail tools to marketplace context |
| Auth gate | `components/ExchangeShell.tsx` | `/login` excluded | All routes except `/login` require authentication |

**Required capabilities by section:**

| Capability | Sections enabled |
|-----------|-----------------|
| `cap:ops.fractional.read` | Overview, Discover, Portfolio (Holdings + Dividends) |
| `cap:ops.secondary_market.read` | Analytics, My Orders, Trade History |
| `cap:ops.secondary_market.create` | Trade |
| `cap:ops.fractional.governance` | Governance |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Entire nav is empty (no sections shown) | User's JWT capabilities do not include any gallery exchange capabilities | Contact an ARC admin to grant `cap:ops.fractional.read` at minimum |
| Trade page shows empty listing dropdown | `GET /ops/fractional-listings` returned empty array | No active listings; ARC staff must publish listings from the admin portal |
| Order submission fails silently | `POST /ops/marketplace/orders` returned an error | Check browser devtools; ensure listing is `active` status and user has `cap:ops.secondary_market.create` |
| Dividends page shows $0.00 totals | `GET /ops/fractional-dividends/my-dividends` returned empty | User has no dividend events yet; dividends are triggered by gallery/licensing activity on held artworks |
| Price chart is empty for selected listing | `GET /ops/marketplace/price-history/:id` returned no data | No completed trades for this listing yet; chart populates as trades execute |
| Governance section missing from nav | User lacks `cap:ops.fractional.governance` | Contact ARC admin to grant the governance capability |

---

## 8. Troubleshooting

**Problem:** User logged in successfully but was not redirected to the dashboard.
**Check:** `ExchangeShell` handles the auth gate for non-login routes; the `/login` page itself handles redirect-on-success.
**Fix:** Check the login page's `onSuccess` callback. If the page is stuck at `/login` after authentication, clear browser storage (localStorage/cookies) and log in again.

---

**Problem:** Order book is always empty for a newly-funded artwork.
**Expected behavior:** After an IPO closes and shares become tradeable, the order book starts empty. It only populates as investors place limit orders. Market orders without counterparty liquidity will show an error.
**Fix:** Use limit orders rather than market orders on newly-active listings until sufficient liquidity builds.

---

**Problem:** Holdings page shows shares but dividends page shows zero distributions.
**Check:** Dividends are only distributed when an artwork generates income (exhibition loan closed, licensing deal paid, print sales). Holding shares does not guarantee dividends.
**Fix:** This is expected for artworks that have not yet generated income events. Monitor `/governance` for exhibition loan or licensing proposals that would trigger future distributions.

---

**Problem:** CortexRail button appears in top bar but clicking it does nothing.
**Check:** `CortexRailProvider` is initialized in `ExchangeShell` with scope `"marketplace"`. The `CortexRail` component renders as a slide-over panel.
**Fix:** Ensure the page is not intercepting click events. Try toggling from keyboard shortcut `⌘⇧K`. If CortexRail loads but shows an error, check the Cortex AI service health.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Gallery Exchange** | The authenticated fractional art trading portal at port 4300; capability-gated for gallery operators and collectors |
| **ExchangeShell** | App-level wrapper component providing the sidebar layout, auth gate, CortexRail, and persistent navigation |
| **ExchangeNav** | Capability-filtered sidebar navigation with four sections (Market, Trading, Portfolio, Governance) |
| **Fractional share** | A unit of fractional ownership in an artwork; purchased during IPO or secondary market trades |
| **`cap:ops.fractional.read`** | Capability granting access to fractional listings, holdings, and dividends |
| **`cap:ops.secondary_market.create`** | Capability allowing order placement on the exchange |
| **`cap:ops.fractional.governance`** | Capability allowing participation in shareholder governance proposals |
| **OrderEntryPanel** | The trading form component: buy/sell, limit/market, quantity, price, 2.5% fee preview |
| **OrderBookDisplay** | Real-time bid/ask depth table for a selected listing |
| **Dividend** | Revenue distribution to shareholders from exhibition loans, licensing deals, or print sales proportional to shares held |
| **Distribution type** | The income event that triggered a dividend: `exhibition_loan`, `licensing_deal`, or `print_sale` |
| **Payment status** | Dividend state: `paid` (funds transferred) or `pending` (declared but not yet transferred) |
| **ShareFundingBar** | Visual progress bar showing IPO funding completion (sold_shares / total_shares) |
| **Quick Trade** | The unified `/trade` page with artwork selector dropdown; distinct from ARC Exchange's per-artwork `/trade/[id]` pages |
| **CortexRail (scope: marketplace)** | AI assistant rail scoped to marketplace context; accessible via ⌘⇧K or the top-bar button |
