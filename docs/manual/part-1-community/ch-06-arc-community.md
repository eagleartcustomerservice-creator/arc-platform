---
chapter: 06
title: "ARC Community"
part: "1 — Community"
cluster: "Community"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 06 — ARC Community

**Part:** 1 — Community | **Cluster:** Community | **Last updated:** 2026-04-05

---

## 1. Overview

ARC Community is the social layer of the ARC platform. It runs at port 3055 and provides discussion forums, studio journals, critique circles, live audio rooms, a marketplace intelligence feed, a commission board, challenges, and governance participation — all in a Reddit/Discord-hybrid layout designed for collectors, artists, and enthusiasts.

Most features are accessible without authentication. Authenticated users can post threads, vote, write journal entries, join live rooms, submit commissions, participate in governance proposals, and build a community profile.

---

## 2. Who Uses It

| Role | Access Level | Notes |
|------|-------------|-------|
| **Unauthenticated visitor** | Read — all public threads, journals, events, academy | Cannot post, vote, or join rooms |
| **Collector / Buyer** | Full — post, vote, follow, join rooms, market intelligence | Standard community member |
| **Artist / Creator** | Full + Studio Journal and Critique Circles | Enhanced access for creative content types |
| **Community Moderator** | Full + moderation tools | Flag/remove content, manage community rules |

Login uses the standard ARC auth — the community portal redirects to `/login` when gated actions are attempted while unauthenticated.

---

## 3. Architecture

```
Browser (port 3055)
  CommunityShell            — main layout (sidebar, topbar, trending sidebar, footer)
    CommunitySidebar        — left nav: 5 sections of routes
    CommunityTopBar         — topbar: logo, search, login/profile
    TrendingSidebar         — right rail: trending threads and online members
    OnlineMembers           — presence feed in right rail
  app/page.tsx              — Home feed: threads by category with sort modes
  app/c/[category]/         — Category-scoped feed (/c/market, /c/artist_spotlight, etc.)
  app/thread/[id]/          — Thread detail and reply view
  app/popular/              — Trending threads across all categories
  app/messages/             — Direct messages
  app/events/               — Community event calendar
  app/rooms/                — Live audio rooms listing
  app/rooms/[id]/           — Live room participant view
  app/journal/              — Studio Journal feed
  app/journal/[id]/         — Single journal entry
  app/critiques/            — Critique Circles listing
  app/critiques/[id]/       — Single critique thread
  app/commissions/          — Commission Board
  app/challenges/           — Creative challenges
  app/pulse/                — Pulse Feed (market intelligence stream)
  app/trends/               — Trend Radar (market trend analysis)
  app/valuations/           — Price Oracles (collector pricing intelligence)
  app/collections/          — Public collections browser
  app/collections/[id]/     — Single collection view
  app/predictions/          — Predictions market
  app/academy/              — ARC Academy (educational content)
  app/academy/[id]/         — Individual course or lesson
  app/discover/             — Member discovery
  app/leaderboard/          — Top contributors by reputation score
  app/groups/               — Interest groups
  app/governance/           — Platform governance proposals and votes
  app/verify/               — Community certificate verification
  app/notifications/        — Notification center
  app/profile/[id]/         — Public member profile
```

**Backend dependencies:**

| Route | Purpose |
|-------|---------|
| `GET /community/threads` | Thread list with category and sort filter |
| `POST /community/threads` | Create a new thread |
| `GET /community/threads/:id` | Thread detail with replies |
| `POST /community/threads/:id/replies` | Reply to a thread |
| `POST /community/threads/:id/vote` | Upvote or downvote a thread |
| `GET /community/threads/:id/votes` | Vote counts for a thread |
| `GET /community/journal` | Studio Journal entries |
| `POST /community/journal` | Publish a journal entry |
| `GET /community/rooms` | Live room listings |
| `GET /community/events` | Community events |
| `GET /community/leaderboard` | Top member reputation rankings |
| `GET /community/governance` | Active governance proposals |
| `POST /community/governance/:id/vote` | Vote on a governance proposal |

---

## 4. Interface Walkthrough

### Layout

The community uses a three-column layout on large screens:
- **Left sidebar** — primary navigation organized into five sections (see below)
- **Center feed** — page content (thread feed, journal, rooms, etc.)
- **Right sidebar** — trending threads and online member presence

The topbar has the ARC Community logo, a search field, and a login/profile link.

### Sidebar navigation

The sidebar organizes navigation into five named sections:

**Main:**
| Route | Description |
|-------|-------------|
| `/` | Home — full thread feed across all categories |
| `/popular` | Popular — trending threads sorted by engagement |
| `/messages` | Messages — direct messages (badge shows unread count) |
| `/events` | Events — community event calendar |
| `/rooms` | Live Rooms — active audio rooms (LIVE badge pulses red when rooms are active) |

**Categories (posted under the main nav with colored dots):**
| Route | Category | Color |
|-------|----------|-------|
| `/c/market` | Market Discussion | Gold |
| `/c/artist_spotlight` | Artist Spotlight | Purple |
| `/c/collecting` | Collecting | Emerald |
| `/c/technical` | Technical | Sky Blue |
| `/c/platform_news` | Platform News | Amber |
| `/c/general` | General | Gray |

**Create:**
| Route | Description |
|-------|-------------|
| `/journal` | Studio Journal — artist creative process writing |
| `/critiques` | Critique Circles — formal peer review sessions |
| `/commissions` | Commission Board — artist commission listings |
| `/challenges` | Creative Challenges — community prompts and competitions |

**Market Intelligence:**
| Route | Description |
|-------|-------------|
| `/pulse` | Pulse Feed — live market activity stream |
| `/trends` | Trend Radar — visual trend analysis across the collection |
| `/valuations` | Price Oracles — crowdsourced and algorithmic valuations |
| `/collections` | Collections — public curated collections |
| `/predictions` | Predictions — collector market predictions market |

**Learn & Connect:**
| Route | Description |
|-------|-------------|
| `/academy` | ARC Academy — educational courses and lessons |
| `/discover` | Discover Members — member directory |
| `/leaderboard` | Top Members — reputation leaderboard |
| `/groups` | Groups — interest-based communities |

**Trust:**
| Route | Description |
|-------|-------------|
| `/governance` | Governance — active proposals and voting |
| `/verify` | Verify — certificate verification (same as Marketplace) |

### Home feed (`/`)

The center feed shows a thread list with:
- **Compose bar** at the top — clicking "Create a post…" opens the `ComposePost` form for title, body, category selection, and optional "Question" flag.
- **Category pills** — filter threads by category (All, Market Discussion, Artist Spotlight, etc.). Active pill turns gold.
- **Sort tabs** — three modes:
  - `hot` — ranked by votes + replies / age in hours (recency × engagement)
  - `new` — reverse chronological
  - `top` — most votes
- **Thread feed** — `PostCard` components: title, author, category badge, vote count, reply count, relative timestamp, and action bar (vote, reply, share).

### Category feeds (`/c/[category]`)

Scoped to a single category. Same layout as home feed but pre-filtered.

### Thread detail (`/thread/[id]`)

Full thread view with original post and nested reply tree. Reply form at the bottom. Vote buttons on each reply. Reply depth is visually indented.

### Studio Journal (`/journal`)

A rolling feed of longer-form articles written by artists about their creative process, material choices, session notes, and reflections. Individual entries at `/journal/[id]`.

### Critique Circles (`/critiques`)

Structured peer review threads. An artist posts a work for critique with a prompt. Reviewers submit structured feedback. Entries at `/critiques/[id]`.

### Live Rooms (`/rooms`)

Audio room listing. Each room card shows: room name, host, participant count, and a join button. Individual room at `/rooms/[id]` shows the participant list and room controls. The "LIVE" badge in the sidebar pulses when active rooms exist.

### Pulse Feed (`/pulse`)

A real-time stream of market events: sales, new listings, price movements, and high-value transfers from the Marketplace. Formatted as a live activity feed.

### Governance (`/governance`)

Active governance proposals with vote counts, description, deadline, and a vote button. Each proposal shows the current vote tally and the authenticated user's vote if already cast. Calls `POST /community/governance/:id/vote`.

### Leaderboard (`/leaderboard`)

Top members ranked by reputation score. Score is accumulated through: posting, receiving upvotes, successful critiques, challenge wins, and governance participation.

### Member Profiles (`/profile/[id]`)

Public member profile: display name, bio, community statistics (posts, reputation score, collections), recent activity, and a Follow button (`FollowButton.tsx`).

---

## 5. Key Workflows

### Workflow 1 — Starting a Discussion

1. Navigate to the ARC Community portal at `http://localhost:3055`.
2. Log in if you want to post; otherwise browse anonymously.
3. Click the "Create a post…" bar at the top of the home feed.
4. Enter a title, body text, select a category, and optionally mark as a question.
5. Click Post. The thread appears in the feed immediately.

### Workflow 2 — Browsing Market Intelligence

1. In the sidebar, expand the **Market Intelligence** section.
2. Click **Pulse Feed** to see live market activity (recent sales, new high-value listings).
3. Click **Trend Radar** for visual trend charts.
4. Click **Price Oracles** for crowdsourced valuation estimates on specific artworks.

### Workflow 3 — Submitting Work for Critique

1. Navigate to **Create → Critique Circles** (`/critiques`).
2. Click **New Critique**.
3. Select the artwork (by master ID or title) and write a prompt describing what feedback you are seeking.
4. Submit. The critique session appears in the listing and the community can add structured reviews.

### Workflow 4 — Voting on a Governance Proposal

1. Navigate to **Trust → Governance** (`/governance`).
2. Read the active proposals.
3. Click **Vote Yes** or **Vote No** on the proposal you want to weigh in on.
4. Your vote is recorded via `POST /community/governance/:id/vote`. Votes require authentication.

### Workflow 5 — Joining a Live Room

1. In the sidebar, click **Main → Live Rooms** (`/rooms`).
2. Browse active rooms. The red LIVE badge indicates rooms are live.
3. Click **Join** on a room to enter `/rooms/[id]`.
4. Interact via the room's audio and text controls.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `NEXT_PUBLIC_API_URL` | `web/arc-community/.env.local` | `http://localhost:3000` | Backend API base URL |
| Portal port | `web/arc-community/package.json` `dev` script | `3055` | ARC Community portal port |
| Hot sort age weight | `app/page.tsx` (hardcoded) | `+2` hours denominator | Controls how quickly thread score decays with age in the "hot" sort formula |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Thread feed shows "No threads" | No threads in the database | Run `node scripts/sim-seed.mjs` to populate sample community data. |
| Composing a post silently fails | JWT expired or missing during create | Sign in at `/login`. Community post creation requires authentication. |
| Live Rooms tab shows no active rooms | No rooms are currently open | Normal when no community members have started a room. Check back later. |
| Governance proposals not loading | `GET /community/governance` returning an error | Confirm the backend is running. The governance route requires no special capability — check for network errors in devtools. |
| Messages badge shows stale count | Unread count is not refreshing | Hard-refresh the page. Message badge is set statically in `CommunitySidebar` and does not auto-update in the current implementation. |
| Pulse Feed shows no activity | No marketplace events since the feed last populated | Activity appears when artworks are sold or new high-value listings are created. Use `sim-seed.mjs` to generate activity. |

---

## 8. Troubleshooting

**Problem:** Community portal loads but all thread requests fail
**Check:** Is the backend running? Open browser devtools → Network and look for failed requests to `/community/threads`.
**Fix:** Start the backend with `npm run dev:api`. If requests return 404, check that `communityRoutes` is registered in `src/server.ts`.

---

**Problem:** Clicking "Create a post…" does nothing
**Check:** Is the user authenticated? The compose bar is visible to unauthenticated users but submitting requires auth.
**Fix:** Sign in at `/login`. After login, the compose bar will submit successfully.

---

**Problem:** Category filter pills don't change the thread results
**Check:** Is `useThreads` filtering by category? Check the network request — does `GET /community/threads?category=...` contain the selected category?
**Fix:** If the category query parameter is missing from the request, check the `useThreads` hook in `web/arc-community/hooks/useThreads.ts` for the category prop handling.

---

**Problem:** "LIVE" badge is stuck in the sidebar even though no rooms are active
**Check:** Is the badge hard-coded in `CommunitySidebar.tsx`?
**Fix:** In the current implementation, the LIVE badge for the Rooms nav item may be statically set. Check `MAIN_NAV` in `CommunitySidebar.tsx` — the badge value `'LIVE'` triggers the pulsing red animation regardless of actual room state. Dynamic room presence status is planned for a future release.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **ARC Community** | The social portal at port 3055. Forums, journals, live rooms, market intelligence, and governance for the ARC network. |
| **Thread** | A forum post with title, body, category, and a reply tree. The primary content unit of the community. |
| **Forum category** | One of six discussion categories: market, artist_spotlight, collecting, technical, platform_news, general. |
| **Hot sort** | A thread ranking formula combining vote count, reply count, and inverse time decay: `(votes + replies) / (age_hours + 2)`. |
| **Studio Journal** | Long-form writing by artists about their creative process. Published to the community at `/journal`. |
| **Critique Circle** | A structured peer review session where artists post works for community critique with a specific feedback prompt. |
| **Commission Board** | A listing of commission opportunities posted by collectors seeking custom artwork from specific artists. |
| **Live Room** | An audio discussion room that community members can create and join. Shown in the sidebar with a pulsing LIVE badge. |
| **Pulse Feed** | A real-time stream of marketplace events: sales, listings, price movements, and transfers. |
| **Trend Radar** | Visual analysis of collection-wide trend data: which artists, styles, and genres are gaining traction. |
| **Price Oracle** | A crowdsourced and algorithmic valuation for a specific artwork. Aggregates community estimates and market data. |
| **Governance** | The platform proposal and voting system at `/governance`. Community members vote on platform changes and policy proposals. |
| **Reputation score** | A numeric score accumulated by community members through posting, upvotes received, critique contributions, challenge wins, and governance participation. |
| **CommunityShell** | The React layout component that renders the three-column community layout (sidebar, feed, trending rail). |
