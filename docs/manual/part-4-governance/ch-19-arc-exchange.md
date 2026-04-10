---
chapter: 19
title: "ARC Exchange"
part: "4 — Governance"
cluster: "Governance"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 19 — ARC Exchange

**Part:** 4 — Governance | **Cluster:** Governance | **Last updated:** 2026-04-05

---

## 1. Overview

ARC Exchange (`web/arc-exchange`, port **4400**) is ARC's fractional fine art marketplace — "The Art Stock Exchange." It allows investors to buy, sell, and trade fractional shares in museum-grade artworks with the transparency and mechanics of a securities exchange: real-time order books, limit and market orders, a live price ticker, governance voting, and dividend distributions from licensing and exhibition revenue.

The exchange operates in two stages per artwork:

1. **IPO (Initial Public Offering):** The artwork's fractional shares are first sold at a fixed price during a funding round. No trading fees apply during this stage. If the minimum funding threshold is not met, all investments are returned.
2. **Secondary market:** Once fully funded, shares become tradeable on the open order book. A 2.5% transaction fee applies to secondary trades.

The portal is accessible to unauthenticated visitors for browsing and discovery. Trading, portfolio management, and governance require authentication.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| Anonymous visitor | Browse landing, discover, market, IPOs, analytics, leaderboard | No account required |
| Authenticated investor | Full portal: browse + trade + portfolio + watchlist + governance | After login |
| ARC operator | Not a primary user | Listings are managed via the admin portal |

---

## 3. Architecture

```
Browser → Next.js 15 (port 4400)
              │
              ├── ExchangeTopNav (sticky header)
              ├── MarketTicker (scrolling price strip)
              │
              ├── Public pages
              │       ├── /             — landing + market overview
              │       ├── /discover     — artwork discovery grid
              │       ├── /market       — full market overview + movers
              │       ├── /ipo          — active IPO funding rounds
              │       ├── /analytics    — market analytics dashboard
              │       ├── /leaderboard  — top investor rankings
              │       ├── /artwork/[listing_id] — artwork detail
              │       └── /about        — how it works, fees, risks, governance
              │
              ├── /trade/[listing_id]  — trading interface (public to view, auth to trade)
              │
              └── Authenticated pages (redirect to /login if unauthed)
                       ├── /portfolio    — holdings + portfolio chart
                       ├── /orders       — order history
                       ├── /watchlist    — saved artworks
                       └── /governance   — proposal voting
                                │
                                └── ARC API (port 3000)
                                         ├── GET  /v1/exchange/listings
                                         ├── GET  /v1/exchange/listings/:id
                                         ├── GET  /v1/exchange/listings/:id/order-book
                                         ├── POST /v1/exchange/orders
                                         ├── GET  /v1/exchange/trades/my
                                         ├── GET  /v1/exchange/holdings/my
                                         └── GET  /v1/exchange/proposals
```

**Key components:**

- `ExchangeTopNav` — Sticky header; shows Public + Auth nav links when authenticated
- `MarketTicker` — Horizontal scrolling strip with live share prices for all listed artworks
- `MarketStats` — Four KPI cards: 24h Volume, Active Listings, Total Market Cap, 24h Trade Count
- `ArtworkCard` — Artwork thumbnail + title + artist + share price + 24h change chip
- `FundingCard` — IPO card with funding progress bar and participation button
- `OrderBook` — Bid/ask depth table, auto-updates
- `OrderEntry` — Trade entry panel: limit/market order, buy/sell, quantity, fee preview, confirm dialog
- `PriceChart` — Historical price sparkline for a listing
- `PriceDisplay` — Current share price + 24h change (green/red)
- `TradesFeed` — Recent trade stream for a listing (price, quantity, side, timestamp)
- `PortfolioChart` — Sparkline of total portfolio value over time
- `HoldingsTable` — Tabular view of all holdings with avg cost basis and current price
- `GainersLosers` — Top 5 gainers and top 5 losers by 24h % change
- `ProposalCard` — Governance proposal card with vote counts, quorum status, and expiry
- `VotePanel` — For/Against/Abstain voting panel on individual proposals
- `WatchlistButton` — Toggle button to add/remove an artwork from the watchlist
- `LeaderboardTable` — Ranked list of top investors by portfolio value

---

## 4. Interface Walkthrough

### ExchangeTopNav

Sticky header. Logo: "ARC" (green accent) + green "Exchange" badge. Nav links adapt to auth state:

**Unauthenticated:**

| Link | Path |
|------|------|
| Home | `/` |
| Discover | `/discover` |
| Market | `/market` |
| IPOs | `/ipo` |
| Analytics | `/analytics` |
| Leaderboard | `/leaderboard` |

Right side: green **Sign In** button → `/login`.

**Authenticated:** Same links plus Portfolio, Orders, Watchlist, and Governance. Right side: initials avatar + **Sign Out** button.

The header is hidden on the `/login` page.

### MarketTicker

A continuous scrolling strip below the TopNav showing the live share price and 24h change for every listed artwork. Green = positive, red = negative. Updates as market data refreshes.

### Landing Page (`/`)

Six sections:

1. **Hero** — "The Art Stock Exchange" headline. Three live stats inline: Listed Artworks, Market Cap, 24h Volume. CTAs: **Explore Artworks** → `/discover`, **How It Works** → `/about`.

2. **Market Overview** — `MarketStats` KPI row (24h Volume, Active Listings, Total Market Cap, Trade Count).

3. **How It Works** — 4-step card grid:
   - **1 Discover** — Browse optically certified, museum-grade artworks curated through Chroma Master Studio
   - **2 Invest** — Purchase fractional shares during IPO or secondary market; start with one share
   - **3 Trade** — Place limit or market orders; track real-time prices, depth charts, portfolio performance
   - **4 Earn** — Receive dividend distributions from exhibition loans, licensing deals, print sales; vote on governance proposals

4. **Why ARC Exchange** — Three value prop cards:
   - **Low Minimum Investment** — Own a stake in a $500,000 painting for the price of a single share. Fractional ownership removes the capital barrier to fine art investing.
   - **Liquid Market** — Trade shares during market hours with real-time order matching. No more waiting years for a private sale — exit your position when you choose.
   - **Real Yield** — Earn dividends from exhibition loans, licensing agreements, and premium print sales. Your art generates revenue while it appreciates.

5. **Featured Artworks** — Grid of `ArtworkCard` tiles from the live listings.

6. **TrustBadges** — Verification trust marks.

### Discover (`/discover`)

Full grid of `ArtworkCard` tiles for all listed artworks. Filterable by artist, style, or price range. Clicking a card navigates to `/artwork/[listing_id]`.

### Market (`/market`)

Two sections:

**Key Metrics** — `MarketStats` row (same four KPIs as landing).

**Movers** — `GainersLosers` component: top 5 gainers (green) and top 5 losers (red) ranked by 24h % change, each showing title, share price, and change percentage.

Narrative line at top: "The exchange currently lists N artworks held by X shareholders. Top gainer today is [title] at +Y%."

### Active IPOs (`/ipo`)

Grid of `FundingCard` tiles for artworks currently in their initial offering phase (status = `'funding'`).

**Educational panel** at top of page explains:
- **Investor protections:** If minimum funding threshold is not met, all investments returned in full
- **No IPO fees:** 2.5% fee only applies to secondary market trades
- **How to participate:** Select a round, review details, purchase at listed price

### Trading Interface (`/trade/[listing_id]`)

Four-column layout (desktop) auto-refreshing every 10 seconds:

**PriceDisplay** — Current share price in large font + 24h change badge (green up / red down).

**PriceChart (col-span-2)** — Line chart of historical prices for the listing.

**OrderBook** — Two-column table: bids (buy orders, green) and asks (sell orders, red), sorted by price with quantity at each level. Best bid and best ask are highlighted.

**OrderEntry + TradesFeed:**

`OrderEntry`:
- Side toggle: **Buy** / **Sell**
- Order type: **Limit** (price + quantity) or **Market** (quantity only)
- Price field (pre-filled with best ask for buy, best bid for sell)
- Quantity field (integer shares)
- Fee preview: quantity × price × **2.5%** displayed in real time
- **Place Order** button opens a confirmation dialog before submitting
- Unauthenticated users see "Sign In to Trade" prompt

`TradesFeed`: Recent completed trades for this listing (price, quantity, B/S side, timestamp).

### Portfolio (`/portfolio`)

Requires authentication. Two components:

**PortfolioChart** — Time-series chart of total portfolio value.

**HoldingsTable** — One row per artwork position:
- Title, number of shares, average cost basis, current share price
- P&L = (current_price - avg_cost) × shares
- Link to `/trade/[listing_id]` for each position

### Governance (`/governance`)

Requires authentication. Tabbed view: **Active** / **Passed** / **Rejected**.

Each `ProposalCard` shows:
- Proposal title + type (Exhibition Loan / Licensing Deal / Derivative Creation / Forced Buyout / Governance Change)
- Related artwork title
- Vote totals: For / Against / Abstain (bar showing proportion)
- Quorum status: whether votes cast meet `quorum_required` threshold
- Voting power used vs total
- Status badge + expiry date

Click a card → `/governance/[proposal_id]` which shows full proposal details plus the `VotePanel` (For / Against / Abstain buttons; requires authentication; each investor's voting power is proportional to their share holdings in the subject artwork).

---

## 5. Key Workflows

### Workflow 1 — Browsing and Discovering Artworks (No Account Required)

1. Navigate to `/` or `/discover`.
2. Browse `ArtworkCard` tiles. The `MarketTicker` shows live prices across all listed works.
3. Click an artwork to see `/artwork/[listing_id]` with full details, provenance info, and current share price.
4. If interested in trading, click **Sign In** in the top nav.

### Workflow 2 — Participating in an IPO

1. Navigate to `/ipo`.
2. Review active funding rounds in the `FundingCard` grid.
3. Click a card to go to `/artwork/[listing_id]` or `/trade/[listing_id]`.
4. In `OrderEntry`, place a buy order at the fixed IPO price.
5. No fee is charged during the funding round.
6. If the funding minimum is not met by the close date, the investment is returned.

### Workflow 3 — Placing a Secondary Market Trade

1. Log in, then navigate to `/trade/[listing_id]` (or click Trade from any artwork page).
2. Review the `OrderBook` (bids and asks) and `PriceChart`.
3. In `OrderEntry`:
   a. Choose **Buy** or **Sell**.
   b. Choose **Limit** (specify price + quantity) or **Market** (quantity only, executes at best available price).
   c. Review the fee preview (2.5% of order value).
4. Click **Place Order** → confirm in the dialog.
5. The order is submitted. Matched orders appear in `TradesFeed`; unmatched limit orders appear in `OrderBook`.

### Workflow 4 — Monitoring Your Portfolio

1. Log in and navigate to `/portfolio`.
2. Review `PortfolioChart` for overall value trend.
3. In `HoldingsTable`, check each position's P&L.
4. Click a holding's **Trade** link to open the trading interface for that artwork.

### Workflow 5 — Voting on a Governance Proposal

1. Log in and navigate to `/governance`.
2. Find an **Active** proposal in the tab.
3. Click the proposal card → `/governance/[proposal_id]`.
4. Review the proposal details (type, terms, voting deadline).
5. In `VotePanel`, click **For**, **Against**, or **Abstain**.
6. Your voting power is proportional to your share holdings in the subject artwork.
7. The proposal passes if For votes exceed Against votes AND quorum (minimum participation) is reached by the expiry date.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `.env.local` | `http://localhost:3000` | ARC API base URL |
| `PORT` | `package.json` dev script | `4400` | Next.js dev server port |
| Trading fee rate | `components/OrderEntry.tsx` `FEE_RATE` | `0.025` (2.5%) | Fee applied to all secondary market trades |
| Trade page refresh interval | `app/trade/[listing_id]/page.tsx` | `10000ms` | How often order book and trade feed poll for updates |
| Exchange accent color | `globals.css` `--exchange-accent` | Emerald green | Primary color for the exchange UI (vs gold used elsewhere in ARC) |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| "Sign In to Trade" shown instead of OrderEntry | Not authenticated | Log in at `/login` |
| Order form returns error after submit | `POST /v1/exchange/orders` failed (e.g. insufficient balance, listing not active) | Check the error message; verify the listing is in `active` status and trading is open |
| Portfolio shows empty holdings | `GET /v1/exchange/holdings/my` returned empty or failed | Confirm the account has purchased shares; check JWT validity |
| Governance page redirects to `/login` | Auth gate triggered — not authenticated | Log in; governance is auth-only |
| Proposal vote fails | `votes_for + votes_against + votes_abstain` has already included this investor's vote, or proposal has expired | Check the proposal's `status` and `expires_at`; each investor votes once per proposal |
| Order book shows no bids/asks | No orders placed yet for this listing | Normal for newly-funded artworks entering secondary market; the order book populates as investors place orders |
| IPO page shows empty grid | No listings with `status = 'funding'` | All current IPOs may have closed; check `/market` for active listings |

---

## 8. Troubleshooting

**Problem:** MarketTicker shows all prices as `--` or dashes.
**Check:** `useMarketData` hook failed to fetch from `/v1/exchange/listings`. Open devtools → Network tab → check the listings API call.
**Fix:** Verify `NEXT_PUBLIC_API_URL` and confirm the API server is running. If the exchange has no listings yet, the ticker will be empty — ARC staff must publish listings from the admin portal.

---

**Problem:** An investor's limit order is not being matched despite a matching price on the order book.
**Check:** Order matching runs server-side. The order book display may have a polling delay (up to 10 seconds).
**Fix:** Wait for the next 10-second poll. If still unmatched after 30 seconds, the order book data may not reflect the submitted order — check `/orders` for the order's status.

---

**Problem:** Governance proposal quorum bar shows 0% even though votes have been cast.
**Check:** `quorum_required` is expressed as a number of voting power units, not a count of voters. If the artwork has very few total shareholders with large holdings, per-voter weight may not be what you expect.
**Fix:** This is expected behavior. Voting power is share-weighted; a single large shareholder can satisfy quorum.

---

**Problem:** IPO purchase appears to succeed but shares don't appear in Portfolio.
**Check:** Holdings are populated by `GET /v1/exchange/holdings/my`. There may be a processing delay between the IPO purchase and the holdings update.
**Fix:** Refresh the Portfolio page after 30 seconds. If shares still don't appear, check the `/orders` page for the order status — if `status = 'pending'`, the order is still being settled.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Fractional share** | A unit of fractional ownership in an artwork; each artwork is divided into a fixed number of shares during IPO |
| **IPO (Art IPO)** | Initial Public Offering; the first sale of an artwork's fractional shares at a fixed price during a funding round |
| **Secondary market** | Open trading of shares after a fully-funded IPO; uses limit and market orders against the live order book |
| **Order book** | A real-time list of open buy orders (bids) and sell orders (asks) for an artwork listing, sorted by price |
| **Limit order** | An order to buy or sell at a specific price or better; waits in the order book until matched |
| **Market order** | An order to buy or sell immediately at the best available price in the order book |
| **FEE_RATE** | The 2.5% transaction fee charged on secondary market trades; does not apply during IPO funding rounds |
| **Governance proposal** | A shareholder vote on a specific action for an artwork (exhibition loan, licensing deal, buyout, etc.) |
| **Voting power** | A shareholder's influence in governance; proportional to their share holdings in the subject artwork |
| **Quorum** | The minimum total voting power that must participate for a governance proposal result to be valid |
| **Dividend** | Distribution of income (from licensing, exhibition loans, print sales) to shareholders proportional to their holdings |
| **`fractional_listings`** | DB table storing artwork share offering data (total shares minimum 100, share price, funding status) |
| **`shareholder_proposals`** | DB table storing governance proposals; `proposal_type` must be one of: `exhibition_loan`, `licensing_deal`, `derivative_creation`, `forced_buyout`, `governance_change` |
| **MarketTicker** | The scrolling price strip at the top of every page showing live share prices for all listed artworks |
| **ExchangeTopNav** | The sticky navigation header; expands with Portfolio, Orders, Watchlist, and Governance links when authenticated |
