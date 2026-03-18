# ARC Hub — Phase 2 Implementation Plan: Intelligence Layer

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four intelligence systems to the ARC Hub portal — Market Intelligence Dashboard, Cultural Discovery Engine, Asset Intelligence Pages, and Collector Intelligence — transforming the Hub from a status console into a full analytical command center.

**Architecture:** Four new backend services query existing tables (domain_events, tokens, token_listings, marketplace_orders, financial_transactions, master_assets, people, quality_score_history, exhibition_loans, fraud_detection_scans, collector_wishlists). Seven new API routes registered in the existing hub routes plugin. Four new frontend pages with shared Chart/KpiCard components. No new database tables. No modifications to existing portals.

**Tech Stack:** Next.js 15 App Router, React 19, Tailwind v4, shared Chart.tsx (LineChart, BarChart, DonutChart, Sparkline), KpiCard, Fastify 5 backend routes, better-sqlite3.

**Constraints:**
- Do NOT modify any existing portal code
- Do NOT create new database tables — read from existing schema only
- Follow all established patterns exactly (auth, shell, theme, config)
- Backend tests use `node:test` + in-memory SQLite (same as Phase 1)

---

## File Structure

### New Files — Backend (`src/`)

```
src/services/hubMarketIntelligenceService.ts    ← Market KPIs, trends, rankings
src/services/hubDiscoveryService.ts             ← Trending, new, certified assets
src/services/hubAssetIntelligenceService.ts     ← Deep single-asset analytics
src/services/hubCollectorIntelligenceService.ts ← Personal portfolio analytics
tests/hub/hubMarketIntelligence.test.ts         ← Market service tests
tests/hub/hubDiscovery.test.ts                  ← Discovery service tests
tests/hub/hubAssetIntelligence.test.ts          ← Asset intelligence tests
tests/hub/hubCollectorIntelligence.test.ts      ← Collector intelligence tests
```

### New Files — Frontend (`web/arc-hub/`)

```
web/arc-hub/
├── app/
│   ├── market/
│   │   ├── page.tsx                ← Market Intelligence Dashboard
│   │   └── loading.tsx
│   ├── discover/
│   │   ├── page.tsx                ← Cultural Discovery Engine
│   │   └── loading.tsx
│   ├── asset/
│   │   └── [id]/
│   │       ├── page.tsx            ← Asset Intelligence Page
│   │       └── loading.tsx
│   └── collector/
│       ├── page.tsx                ← Collector Intelligence
│       └── loading.tsx
├── components/
│   ├── market/
│   │   ├── MarketOverview.tsx      ← KPI cards row
│   │   ├── VolumeTrendChart.tsx    ← Daily sales volume line chart
│   │   ├── TopArtistsChart.tsx     ← Bar chart of top artists
│   │   ├── EditionBreakdown.tsx    ← Donut chart of edition types
│   │   └── RecentSalesTable.tsx    ← High-value recent sales
│   ├── discover/
│   │   ├── DiscoveryGrid.tsx       ← Asset card grid
│   │   ├── DiscoveryFilters.tsx    ← Filter tabs (trending/new/certified)
│   │   └── AssetCard.tsx           ← Single asset preview card
│   ├── asset/
│   │   ├── AssetHeader.tsx         ← Title, artist, state, quality gauge
│   │   ├── PriceHistoryChart.tsx   ← Price over time
│   │   ├── ProvenanceTimeline.tsx  ← Ownership events timeline
│   │   ├── QualityPanel.tsx        ← Quality score history + components
│   │   ├── ExhibitionList.tsx      ← Exhibition loan history
│   │   └── AuthenticityPanel.tsx   ← Fraud scan results
│   └── collector/
│       ├── PortfolioSummary.tsx    ← Value KPIs
│       ├── CompositionChart.tsx    ← Donut by edition type
│       ├── HoldingsTable.tsx       ← Owned tokens table
│       └── CollectorActivity.tsx   ← Personal activity feed
├── hooks/
│   ├── useMarketIntelligence.ts    ← Market data fetching
│   ├── useDiscovery.ts             ← Discovery feed fetching
│   ├── useAssetIntelligence.ts     ← Single-asset deep data
│   └── useCollectorIntelligence.ts ← Personal portfolio data
└── lib/
    ├── marketTypes.ts              ← Market intelligence types
    ├── discoveryTypes.ts           ← Discovery types
    ├── assetIntelTypes.ts          ← Asset intelligence types
    └── collectorTypes.ts           ← Collector intelligence types
```

### Modified Files

```
src/routes/hub.ts                   ← Add 7 new route handlers
src/auth/capabilities.ts            ← Add 4 new HUB_* capabilities
src/auth/roleMap.ts                 ← Grant new caps to roles
src/routes/routeMap.ts              ← Register new route auth entries
web/arc-hub/components/HubSidebar.tsx ← Add 4 new nav items
```

---

## Chunk 1: Backend Services

### Task 1: HubMarketIntelligenceService

**Files:**
- Create: `src/services/hubMarketIntelligenceService.ts`
- Test: `tests/hub/hubMarketIntelligence.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
// tests/hub/hubMarketIntelligence.test.ts
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubMarketIntelligenceService } from '../../dist-app/src/services/hubMarketIntelligenceService.js';

describe('HubMarketIntelligenceService', () => {
  let db: any;
  let service: HubMarketIntelligenceService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open',
        edition_number INTEGER,
        price_usd REAL,
        status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS token_listings (
        listing_id TEXT PRIMARY KEY,
        token_id TEXT NOT NULL,
        seller_person_id TEXT NOT NULL,
        price_usd REAL,
        status TEXT DEFAULT 'active',
        listed_at TEXT NOT NULL DEFAULT (datetime('now')),
        sold_at TEXT
      );
      CREATE TABLE IF NOT EXISTS financial_transactions (
        transaction_id TEXT PRIMARY KEY,
        transaction_type TEXT NOT NULL DEFAULT 'sale',
        related_order_id TEXT,
        from_person_id TEXT,
        to_person_id TEXT,
        amount_usd REAL NOT NULL,
        status TEXT DEFAULT 'completed',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS domain_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT DEFAULT 'person',
        event_data TEXT NOT NULL DEFAULT '{}',
        partition_key TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT
      );
    `);
    service = new HubMarketIntelligenceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM financial_transactions');
    db.exec('DELETE FROM token_listings');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM people');
  });

  it('returns zero overview when no data exists', () => {
    const result = service.getOverview();
    assert.equal(result.total_volume_usd, 0);
    assert.equal(result.active_listings, 0);
    assert.equal(result.total_sales, 0);
  });

  it('computes overview with sales and listings', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO token_listings (listing_id, token_id, seller_person_id, price_usd, status, listed_at) VALUES (?, ?, ?, ?, ?, ?)').run('l1', 't1', 'a1', 500, 'active', new Date().toISOString());
    db.prepare('INSERT INTO token_listings (listing_id, token_id, seller_person_id, price_usd, status, listed_at) VALUES (?, ?, ?, ?, ?, ?)').run('l2', 't2', 'a1', 300, 'sold', new Date().toISOString());
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft1', 'sale', 300, 'completed', new Date().toISOString());
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft2', 'sale', 700, 'completed', new Date().toISOString());
    const result = service.getOverview();
    assert.equal(result.total_volume_usd, 1000);
    assert.equal(result.active_listings, 1);
    assert.equal(result.total_sales, 2);
  });

  it('returns daily trends for a given period', () => {
    const today = new Date().toISOString().slice(0, 10);
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft1', 'sale', 500, 'completed', new Date().toISOString());
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft2', 'sale', 300, 'completed', new Date().toISOString());
    const trends = service.getTrends(7);
    assert.ok(Array.isArray(trends));
    const todayEntry = trends.find((t: any) => t.date === today);
    assert.ok(todayEntry);
    assert.equal(todayEntry.volume_usd, 800);
    assert.equal(todayEntry.sale_count, 2);
  });

  it('returns top artists by volume', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Alice', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a2', 'artist', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art1', 'a1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Art2', 'a2', 'h2');
    db.prepare('INSERT INTO tokens (token_id, master_id, price_usd, status) VALUES (?, ?, ?, ?)').run('t1', 'm1', 1000, 'sold');
    db.prepare('INSERT INTO tokens (token_id, master_id, price_usd, status) VALUES (?, ?, ?, ?)').run('t2', 'm1', 500, 'sold');
    db.prepare('INSERT INTO tokens (token_id, master_id, price_usd, status) VALUES (?, ?, ?, ?)').run('t3', 'm2', 200, 'sold');
    const top = service.getTopArtists(10);
    assert.equal(top.length, 2);
    assert.equal(top[0].person_id, 'a1');
    assert.equal(top[0].total_volume_usd, 1500);
  });

  it('returns edition type distribution', () => {
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status) VALUES (?, ?, ?, ?)').run('t1', 'm1', 'open', 'minted');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status) VALUES (?, ?, ?, ?)').run('t2', 'm1', 'open', 'minted');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status) VALUES (?, ?, ?, ?)').run('t3', 'm2', 'limited', 'minted');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status) VALUES (?, ?, ?, ?)').run('t4', 'm3', 'master', 'minted');
    const dist = service.getEditionDistribution();
    assert.equal(dist.find((d: any) => d.edition_type === 'open')?.count, 2);
    assert.equal(dist.find((d: any) => d.edition_type === 'limited')?.count, 1);
    assert.equal(dist.find((d: any) => d.edition_type === 'master')?.count, 1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubMarketIntelligence.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Write the service implementation**

```typescript
// src/services/hubMarketIntelligenceService.ts
import type Database from 'better-sqlite3';

export interface MarketOverview {
  total_volume_usd: number;
  active_listings: number;
  total_sales: number;
  avg_sale_price_usd: number;
}

export interface DailyTrend {
  date: string;
  volume_usd: number;
  sale_count: number;
  avg_price_usd: number;
}

export interface TopArtist {
  person_id: string;
  full_name: string;
  total_volume_usd: number;
  sale_count: number;
}

export interface EditionDistribution {
  edition_type: string;
  count: number;
}

export class HubMarketIntelligenceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getOverview(): MarketOverview {
    const vol = this.db.prepare(`
      SELECT COALESCE(SUM(amount_usd), 0) AS total_volume_usd,
             COUNT(*) AS total_sales
      FROM financial_transactions
      WHERE transaction_type = 'sale' AND status = 'completed'
    `).get() as any;

    const listings = this.db.prepare(`
      SELECT COUNT(*) AS cnt FROM token_listings WHERE status = 'active'
    `).get() as any;

    const totalVolume = vol?.total_volume_usd ?? 0;
    const totalSales = vol?.total_sales ?? 0;

    return {
      total_volume_usd: totalVolume,
      active_listings: listings?.cnt ?? 0,
      total_sales: totalSales,
      avg_sale_price_usd: totalSales > 0 ? Math.round((totalVolume / totalSales) * 100) / 100 : 0,
    };
  }

  getTrends(days: number): DailyTrend[] {
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const rows = this.db.prepare(`
      SELECT
        SUBSTR(created_at, 1, 10) AS date,
        COALESCE(SUM(amount_usd), 0) AS volume_usd,
        COUNT(*) AS sale_count
      FROM financial_transactions
      WHERE transaction_type = 'sale' AND status = 'completed' AND created_at >= ?
      GROUP BY SUBSTR(created_at, 1, 10)
      ORDER BY date ASC
    `).all(since) as any[];

    return rows.map((r) => ({
      date: r.date,
      volume_usd: r.volume_usd,
      sale_count: r.sale_count,
      avg_price_usd: r.sale_count > 0 ? Math.round((r.volume_usd / r.sale_count) * 100) / 100 : 0,
    }));
  }

  getTopArtists(limit: number): TopArtist[] {
    const rows = this.db.prepare(`
      SELECT
        p.person_id,
        p.full_name,
        COALESCE(SUM(t.price_usd), 0) AS total_volume_usd,
        COUNT(t.token_id) AS sale_count
      FROM people p
      JOIN master_assets m ON m.creator_person_id = p.person_id
      JOIN tokens t ON t.master_id = m.master_id AND t.status = 'sold'
      GROUP BY p.person_id
      ORDER BY total_volume_usd DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((r) => ({
      person_id: r.person_id,
      full_name: r.full_name ?? r.person_id,
      total_volume_usd: r.total_volume_usd,
      sale_count: r.sale_count,
    }));
  }

  getEditionDistribution(): EditionDistribution[] {
    return this.db.prepare(`
      SELECT edition_type, COUNT(*) AS count
      FROM tokens
      GROUP BY edition_type
      ORDER BY count DESC
    `).all() as EditionDistribution[];
  }
}
```

- [ ] **Step 4: Build and run tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubMarketIntelligence.test.ts`
Expected: 5/5 PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/hubMarketIntelligenceService.ts tests/hub/hubMarketIntelligence.test.ts
git commit -m "feat(hub): add HubMarketIntelligenceService with overview, trends, rankings"
```

---

### Task 2: HubDiscoveryService

**Files:**
- Create: `src/services/hubDiscoveryService.ts`
- Test: `tests/hub/hubDiscovery.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
// tests/hub/hubDiscovery.test.ts
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubDiscoveryService } from '../../dist-app/src/services/hubDiscoveryService.js';

describe('HubDiscoveryService', () => {
  let db: any;
  let service: HubDiscoveryService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        quality_score REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS domain_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT DEFAULT 'person',
        event_data TEXT NOT NULL DEFAULT '{}',
        partition_key TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT
      );
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open',
        price_usd REAL,
        status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);
    service = new HubDiscoveryService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
  });

  it('returns empty trending when no events', () => {
    const result = service.getTrending(10);
    assert.equal(result.length, 0);
  });

  it('ranks trending assets by event count', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Hot Art', 'a1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Cold Art', 'a1', 'h2');
    const now = new Date().toISOString();
    for (let i = 0; i < 5; i++) {
      db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run(`e-m1-${i}`, 'listing.created', now, 'asset', 'm1', '{}', now.slice(0, 10));
    }
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('e-m2-0', 'listing.created', now, 'asset', 'm2', '{}', now.slice(0, 10));

    const trending = service.getTrending(10);
    assert.ok(trending.length >= 2);
    assert.equal(trending[0].master_id, 'm1');
    assert.ok(trending[0].event_count >= 5);
  });

  it('returns newly minted tokens', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'New Art', 'a1', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, status, created_at) VALUES (?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 'minted', new Date().toISOString());
    const result = service.getNewlyMinted(10);
    assert.equal(result.length, 1);
    assert.equal(result[0].title, 'New Art');
  });

  it('returns recently certified assets', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('m1', 'Cert Art', 'a1', 'mastered', 'h1', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run('m2', 'Draft Art', 'a1', 'captured', 'h2', new Date().toISOString());
    const result = service.getRecentlyCertified(10);
    assert.equal(result.length, 1);
    assert.equal(result[0].title, 'Cert Art');
  });

  it('filters assets by era', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, era_id, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m1', 'Modern Art', 'a1', 'modern', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, era_id, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m2', 'Classic Art', 'a1', 'classical', 'h2');
    const result = service.getByEra('modern', 10);
    assert.equal(result.length, 1);
    assert.equal(result[0].title, 'Modern Art');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubDiscovery.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Write the service implementation**

```typescript
// src/services/hubDiscoveryService.ts
import type Database from 'better-sqlite3';

export interface DiscoveryAsset {
  master_id: string;
  title: string;
  creator_person_id: string;
  creator_name: string | null;
  state: string;
  era_id: string;
  quality_score: number | null;
  created_at: string;
  event_count?: number;
}

export class HubDiscoveryService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getTrending(limit: number): DiscoveryAsset[] {
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const rows = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
        m.quality_score, m.created_at,
        p.full_name AS creator_name,
        COUNT(e.event_id) AS event_count
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      JOIN domain_events e ON e.aggregate_id = m.master_id AND e.occurred_at >= ?
      GROUP BY m.master_id
      ORDER BY event_count DESC
      LIMIT ?
    `).all(since, limit) as any[];

    return rows.map((r) => ({
      master_id: r.master_id,
      title: r.title,
      creator_person_id: r.creator_person_id,
      creator_name: r.creator_name,
      state: r.state,
      era_id: r.era_id,
      quality_score: r.quality_score,
      created_at: r.created_at,
      event_count: r.event_count,
    }));
  }

  getNewlyMinted(limit: number): DiscoveryAsset[] {
    const rows = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
        m.quality_score, m.created_at,
        p.full_name AS creator_name
      FROM tokens t
      JOIN master_assets m ON m.master_id = t.master_id
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE t.status = 'minted'
      GROUP BY m.master_id
      ORDER BY t.created_at DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((r) => ({
      master_id: r.master_id,
      title: r.title,
      creator_person_id: r.creator_person_id,
      creator_name: r.creator_name,
      state: r.state,
      era_id: r.era_id,
      quality_score: r.quality_score,
      created_at: r.created_at,
    }));
  }

  getRecentlyCertified(limit: number): DiscoveryAsset[] {
    const rows = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
        m.quality_score, m.created_at,
        p.full_name AS creator_name
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE m.state = 'mastered'
      ORDER BY m.updated_at DESC
      LIMIT ?
    `).all(limit) as any[];

    return rows.map((r) => ({
      master_id: r.master_id,
      title: r.title,
      creator_person_id: r.creator_person_id,
      creator_name: r.creator_name,
      state: r.state,
      era_id: r.era_id,
      quality_score: r.quality_score,
      created_at: r.created_at,
    }));
  }

  getByEra(eraId: string, limit: number): DiscoveryAsset[] {
    const rows = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.era_id,
        m.quality_score, m.created_at,
        p.full_name AS creator_name
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE m.era_id = ?
      ORDER BY m.created_at DESC
      LIMIT ?
    `).all(eraId, limit) as any[];

    return rows.map((r) => ({
      master_id: r.master_id,
      title: r.title,
      creator_person_id: r.creator_person_id,
      creator_name: r.creator_name,
      state: r.state,
      era_id: r.era_id,
      quality_score: r.quality_score,
      created_at: r.created_at,
    }));
  }
}
```

- [ ] **Step 4: Build and run tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubDiscovery.test.ts`
Expected: 5/5 PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/hubDiscoveryService.ts tests/hub/hubDiscovery.test.ts
git commit -m "feat(hub): add HubDiscoveryService with trending, new, certified, era filters"
```

---

### Task 3: HubAssetIntelligenceService

**Files:**
- Create: `src/services/hubAssetIntelligenceService.ts`
- Test: `tests/hub/hubAssetIntelligence.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
// tests/hub/hubAssetIntelligence.test.ts
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubAssetIntelligenceService } from '../../dist-app/src/services/hubAssetIntelligenceService.js';

describe('HubAssetIntelligenceService', () => {
  let db: any;
  let service: HubAssetIntelligenceService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        quality_score REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open',
        edition_number INTEGER,
        price_usd REAL,
        status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS domain_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT DEFAULT 'person',
        event_data TEXT NOT NULL DEFAULT '{}',
        partition_key TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT
      );
      CREATE TABLE IF NOT EXISTS quality_score_history (
        score_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        quality_score REAL NOT NULL,
        sharpness REAL,
        glare_severity REAL,
        dynamic_range REAL,
        calibration_delta_e REAL,
        calculated_at TEXT NOT NULL,
        calculated_by TEXT NOT NULL DEFAULT 'system'
      );
      CREATE TABLE IF NOT EXISTS exhibition_loans (
        loan_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        borrower_institution TEXT,
        exhibition_name TEXT,
        loan_status TEXT DEFAULT 'pending_approval',
        exhibition_start_date TEXT,
        exhibition_end_date TEXT,
        exhibition_fee_usd REAL,
        requested_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS fraud_detection_scans (
        scan_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        scan_type TEXT DEFAULT 'full',
        risk_score REAL DEFAULT 0,
        confidence REAL DEFAULT 0,
        status TEXT DEFAULT 'completed',
        scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT
      );
    `);
    service = new HubAssetIntelligenceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM fraud_detection_scans');
    db.exec('DELETE FROM exhibition_loans');
    db.exec('DELETE FROM quality_score_history');
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
  });

  it('returns null for non-existent asset', () => {
    const result = service.getAssetProfile('nonexistent');
    assert.equal(result, null);
  });

  it('returns full asset profile', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash) VALUES (?, ?, ?, ?, ?)').run('m1', 'Masterpiece', 'a1', 'mastered', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status) VALUES (?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 500, 'minted');
    const result = service.getAssetProfile('m1');
    assert.ok(result);
    assert.equal(result.title, 'Masterpiece');
    assert.equal(result.creator_name, 'Jane');
    assert.equal(result.edition_count, 1);
  });

  it('returns quality score history', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'a1', 'h1');
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, quality_score, sharpness, calculated_at, calculated_by) VALUES (?, ?, ?, ?, ?, ?)').run('qs1', 'm1', 0.85, 0.9, new Date(Date.now() - 86400000).toISOString(), 'system');
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, quality_score, sharpness, calculated_at, calculated_by) VALUES (?, ?, ?, ?, ?, ?)').run('qs2', 'm1', 0.92, 0.95, new Date().toISOString(), 'system');
    const history = service.getQualityHistory('m1');
    assert.equal(history.length, 2);
    assert.equal(history[1].quality_score, 0.92);
  });

  it('returns exhibition history', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'a1', 'h1');
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id, borrower_institution, exhibition_name, loan_status) VALUES (?, ?, ?, ?, ?)').run('ex1', 'm1', 'MoMA', 'Great Show', 'on_display');
    const exh = service.getExhibitionHistory('m1');
    assert.equal(exh.length, 1);
    assert.equal(exh[0].borrower_institution, 'MoMA');
  });

  it('returns provenance events', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'a1', 'h1');
    const now = new Date().toISOString();
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('ev1', 'asset.captured', now, 'asset', 'm1', '{}', now.slice(0, 10));
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?)').run('ev2', 'asset.mastered', now, 'asset', 'm1', '{}', now.slice(0, 10));
    const prov = service.getProvenance('m1');
    assert.equal(prov.length, 2);
  });

  it('returns fraud scan results', () => {
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art', 'a1', 'h1');
    db.prepare('INSERT INTO fraud_detection_scans (scan_id, master_id, scan_type, risk_score, confidence, status) VALUES (?, ?, ?, ?, ?, ?)').run('fs1', 'm1', 'full', 0.05, 0.98, 'completed');
    const auth = service.getAuthenticityStatus('m1');
    assert.ok(auth);
    assert.equal(auth.risk_score, 0.05);
    assert.equal(auth.confidence, 0.98);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubAssetIntelligence.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Write the service implementation**

```typescript
// src/services/hubAssetIntelligenceService.ts
import type Database from 'better-sqlite3';

export interface AssetProfile {
  master_id: string;
  title: string;
  creator_person_id: string;
  creator_name: string | null;
  state: string;
  lifecycle_phase: string;
  era_id: string;
  quality_score: number | null;
  fingerprint_hash: string;
  edition_count: number;
  created_at: string;
  updated_at: string;
}

export interface QualityRecord {
  score_id: string;
  quality_score: number;
  sharpness: number | null;
  glare_severity: number | null;
  dynamic_range: number | null;
  calibration_delta_e: number | null;
  calculated_at: string;
}

export interface ExhibitionRecord {
  loan_id: string;
  borrower_institution: string | null;
  exhibition_name: string | null;
  loan_status: string;
  exhibition_start_date: string | null;
  exhibition_end_date: string | null;
  exhibition_fee_usd: number | null;
}

export interface ProvenanceEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  actor_id: string | null;
  actor_name: string | null;
  event_data: Record<string, unknown>;
}

export interface AuthenticityStatus {
  scan_id: string;
  scan_type: string;
  risk_score: number;
  confidence: number;
  status: string;
  scanned_at: string;
}

export class HubAssetIntelligenceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getAssetProfile(masterId: string): AssetProfile | null {
    const row = this.db.prepare(`
      SELECT
        m.master_id, m.title, m.creator_person_id, m.state, m.lifecycle_phase,
        m.era_id, m.quality_score, m.fingerprint_hash, m.created_at, m.updated_at,
        p.full_name AS creator_name,
        (SELECT COUNT(*) FROM tokens t WHERE t.master_id = m.master_id) AS edition_count
      FROM master_assets m
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE m.master_id = ?
    `).get(masterId) as any;

    if (!row) return null;

    return {
      master_id: row.master_id,
      title: row.title,
      creator_person_id: row.creator_person_id,
      creator_name: row.creator_name,
      state: row.state,
      lifecycle_phase: row.lifecycle_phase,
      era_id: row.era_id,
      quality_score: row.quality_score,
      fingerprint_hash: row.fingerprint_hash,
      edition_count: row.edition_count,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  getQualityHistory(masterId: string): QualityRecord[] {
    return this.db.prepare(`
      SELECT score_id, quality_score, sharpness, glare_severity,
             dynamic_range, calibration_delta_e, calculated_at
      FROM quality_score_history
      WHERE master_id = ?
      ORDER BY calculated_at ASC
    `).all(masterId) as QualityRecord[];
  }

  getExhibitionHistory(masterId: string): ExhibitionRecord[] {
    return this.db.prepare(`
      SELECT loan_id, borrower_institution, exhibition_name, loan_status,
             exhibition_start_date, exhibition_end_date, exhibition_fee_usd
      FROM exhibition_loans
      WHERE master_id = ?
      ORDER BY requested_at DESC
    `).all(masterId) as ExhibitionRecord[];
  }

  getProvenance(masterId: string): ProvenanceEvent[] {
    const rows = this.db.prepare(`
      SELECT e.event_id, e.event_type, e.occurred_at, e.actor_id, e.event_data,
             p.full_name AS actor_name
      FROM domain_events e
      LEFT JOIN people p ON p.person_id = e.actor_id
      WHERE e.aggregate_id = ?
      ORDER BY e.occurred_at ASC
    `).all(masterId) as any[];

    return rows.map((r) => ({
      event_id: r.event_id,
      event_type: r.event_type,
      occurred_at: r.occurred_at,
      actor_id: r.actor_id,
      actor_name: r.actor_name,
      event_data: typeof r.event_data === 'string' ? JSON.parse(r.event_data) : r.event_data,
    }));
  }

  getAuthenticityStatus(masterId: string): AuthenticityStatus | null {
    const row = this.db.prepare(`
      SELECT scan_id, scan_type, risk_score, confidence, status, scanned_at
      FROM fraud_detection_scans
      WHERE master_id = ? AND status = 'completed'
      ORDER BY scanned_at DESC
      LIMIT 1
    `).get(masterId) as any;

    return row ?? null;
  }
}
```

- [ ] **Step 4: Build and run tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubAssetIntelligence.test.ts`
Expected: 6/6 PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/hubAssetIntelligenceService.ts tests/hub/hubAssetIntelligence.test.ts
git commit -m "feat(hub): add HubAssetIntelligenceService with profile, quality, provenance, exhibitions, authenticity"
```

---

### Task 4: HubCollectorIntelligenceService

**Files:**
- Create: `src/services/hubCollectorIntelligenceService.ts`
- Test: `tests/hub/hubCollectorIntelligence.test.ts`

- [ ] **Step 1: Write the test file**

```typescript
// tests/hub/hubCollectorIntelligence.test.ts
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubCollectorIntelligenceService } from '../../dist-app/src/services/hubCollectorIntelligenceService.js';

describe('HubCollectorIntelligenceService', () => {
  let db: any;
  let service: HubCollectorIntelligenceService;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open',
        edition_number INTEGER,
        price_usd REAL,
        status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS domain_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT DEFAULT 'person',
        event_data TEXT NOT NULL DEFAULT '{}',
        partition_key TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT
      );
      CREATE TABLE IF NOT EXISTS collector_wishlists (
        wishlist_id TEXT PRIMARY KEY DEFAULT (hex(randomblob(16))),
        person_id TEXT NOT NULL,
        token_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(person_id, token_id)
      );
    `);
    service = new HubCollectorIntelligenceService(db);
  });

  after(() => db.close());

  beforeEach(() => {
    db.exec('DELETE FROM collector_wishlists');
    db.exec('DELETE FROM domain_events');
    db.exec('DELETE FROM tokens');
    db.exec('DELETE FROM master_assets');
    db.exec('DELETE FROM people');
  });

  it('returns empty portfolio for unknown person', () => {
    const result = service.getPortfolio('unknown');
    assert.equal(result.holdings.length, 0);
    assert.equal(result.total_value_usd, 0);
  });

  it('returns portfolio with holdings and value', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('c1', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art1', 'a1', 'h1');
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m2', 'Art2', 'a1', 'h2');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status, owner_person_id) VALUES (?, ?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 500, 'sold', 'c1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status, owner_person_id) VALUES (?, ?, ?, ?, ?, ?)').run('t2', 'm2', 'open', 200, 'sold', 'c1');
    const result = service.getPortfolio('c1');
    assert.equal(result.holdings.length, 2);
    assert.equal(result.total_value_usd, 700);
    assert.equal(result.token_count, 2);
  });

  it('returns portfolio composition by edition type', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('c1', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art1', 'a1', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, owner_person_id) VALUES (?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 500, 'c1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, owner_person_id) VALUES (?, ?, ?, ?, ?)').run('t2', 'm1', 'limited', 300, 'c1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, owner_person_id) VALUES (?, ?, ?, ?, ?)').run('t3', 'm1', 'open', 100, 'c1');
    const comp = service.getComposition('c1');
    assert.equal(comp.find((c: any) => c.edition_type === 'limited')?.count, 2);
    assert.equal(comp.find((c: any) => c.edition_type === 'open')?.count, 1);
  });

  it('returns personal activity feed', () => {
    const now = new Date().toISOString();
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('ev1', 'order.created', now, 'order', 'o1', 'c1', '{}', now.slice(0, 10));
    const activity = service.getActivity('c1', 10);
    assert.equal(activity.length, 1);
    assert.equal(activity[0].event_type, 'order.created');
  });

  it('returns watchlist items', () => {
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('c1', 'collector', 'Bob', new Date().toISOString());
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('a1', 'artist', 'Jane', new Date().toISOString());
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, fingerprint_hash) VALUES (?, ?, ?, ?)').run('m1', 'Art1', 'a1', 'h1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status) VALUES (?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 500, 'minted');
    db.prepare('INSERT INTO collector_wishlists (person_id, token_id) VALUES (?, ?)').run('c1', 't1');
    const wishlist = service.getWatchlist('c1');
    assert.equal(wishlist.length, 1);
    assert.equal(wishlist[0].title, 'Art1');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubCollectorIntelligence.test.ts`
Expected: FAIL — module not found

- [ ] **Step 3: Write the service implementation**

```typescript
// src/services/hubCollectorIntelligenceService.ts
import type Database from 'better-sqlite3';

export interface Holding {
  token_id: string;
  master_id: string;
  title: string;
  creator_name: string | null;
  edition_type: string;
  edition_number: number | null;
  price_usd: number | null;
}

export interface Portfolio {
  holdings: Holding[];
  total_value_usd: number;
  token_count: number;
}

export interface CompositionEntry {
  edition_type: string;
  count: number;
  total_value_usd: number;
}

export interface ActivityEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  event_data: Record<string, unknown>;
}

export interface WatchlistItem {
  token_id: string;
  master_id: string;
  title: string;
  creator_name: string | null;
  price_usd: number | null;
  status: string;
}

export class HubCollectorIntelligenceService {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
  }

  getPortfolio(personId: string): Portfolio {
    const rows = this.db.prepare(`
      SELECT
        t.token_id, t.master_id, t.edition_type, t.edition_number, t.price_usd,
        m.title, p.full_name AS creator_name
      FROM tokens t
      JOIN master_assets m ON m.master_id = t.master_id
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE t.owner_person_id = ?
      ORDER BY t.price_usd DESC NULLS LAST
    `).all(personId) as any[];

    const holdings: Holding[] = rows.map((r) => ({
      token_id: r.token_id,
      master_id: r.master_id,
      title: r.title,
      creator_name: r.creator_name,
      edition_type: r.edition_type,
      edition_number: r.edition_number,
      price_usd: r.price_usd,
    }));

    const totalValue = holdings.reduce((sum, h) => sum + (h.price_usd ?? 0), 0);

    return {
      holdings,
      total_value_usd: totalValue,
      token_count: holdings.length,
    };
  }

  getComposition(personId: string): CompositionEntry[] {
    return this.db.prepare(`
      SELECT
        edition_type,
        COUNT(*) AS count,
        COALESCE(SUM(price_usd), 0) AS total_value_usd
      FROM tokens
      WHERE owner_person_id = ?
      GROUP BY edition_type
      ORDER BY count DESC
    `).all(personId) as CompositionEntry[];
  }

  getActivity(personId: string, limit: number): ActivityEvent[] {
    const rows = this.db.prepare(`
      SELECT event_id, event_type, occurred_at, aggregate_type, aggregate_id, event_data
      FROM domain_events
      WHERE actor_id = ?
      ORDER BY occurred_at DESC
      LIMIT ?
    `).all(personId, limit) as any[];

    return rows.map((r) => ({
      event_id: r.event_id,
      event_type: r.event_type,
      occurred_at: r.occurred_at,
      aggregate_type: r.aggregate_type,
      aggregate_id: r.aggregate_id,
      event_data: typeof r.event_data === 'string' ? JSON.parse(r.event_data) : r.event_data,
    }));
  }

  getWatchlist(personId: string): WatchlistItem[] {
    return this.db.prepare(`
      SELECT
        w.token_id, t.master_id, m.title, t.price_usd, t.status,
        p.full_name AS creator_name
      FROM collector_wishlists w
      JOIN tokens t ON t.token_id = w.token_id
      JOIN master_assets m ON m.master_id = t.master_id
      LEFT JOIN people p ON p.person_id = m.creator_person_id
      WHERE w.person_id = ?
      ORDER BY w.created_at DESC
    `).all(personId) as WatchlistItem[];
  }
}
```

- [ ] **Step 4: Build and run tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubCollectorIntelligence.test.ts`
Expected: 5/5 PASS

- [ ] **Step 5: Commit**

```bash
git add src/services/hubCollectorIntelligenceService.ts tests/hub/hubCollectorIntelligence.test.ts
git commit -m "feat(hub): add HubCollectorIntelligenceService with portfolio, composition, activity, watchlist"
```

---

## Chunk 2: Backend Routes, Auth & Integration Tests

### Task 5: New Capabilities & Role Mapping

**Files:**
- Modify: `src/auth/capabilities.ts`
- Modify: `src/auth/roleMap.ts`

- [ ] **Step 1: Add new capabilities to capabilities.ts**

Add after the existing HUB capabilities block (after line ~683):

```typescript
  HUB_MARKET_READ: 'cap:hub.market.read',
  HUB_DISCOVER_READ: 'cap:hub.discover.read',
  HUB_ASSET_INTEL_READ: 'cap:hub.asset_intel.read',
  HUB_COLLECTOR_READ: 'cap:hub.collector.read',
```

- [ ] **Step 2: Grant capabilities in roleMap.ts**

Add to `operator` array (after the existing HUB caps):

```typescript
    CAPABILITIES.HUB_MARKET_READ,
    CAPABILITIES.HUB_DISCOVER_READ,
    CAPABILITIES.HUB_ASSET_INTEL_READ,
    CAPABILITIES.HUB_COLLECTOR_READ,
```

Add to `auditor` array (after existing HUB caps):

```typescript
    CAPABILITIES.HUB_MARKET_READ,
    CAPABILITIES.HUB_DISCOVER_READ,
    CAPABILITIES.HUB_ASSET_INTEL_READ,
```

Add to `artist` array (after existing HUB caps):

```typescript
    CAPABILITIES.HUB_DISCOVER_READ,
    CAPABILITIES.HUB_ASSET_INTEL_READ,
    CAPABILITIES.HUB_COLLECTOR_READ,
```

Add to `lab_technician` array (after existing HUB caps):

```typescript
    CAPABILITIES.HUB_MARKET_READ,
    CAPABILITIES.HUB_DISCOVER_READ,
    CAPABILITIES.HUB_ASSET_INTEL_READ,
```

Add to `collector` array (after existing HUB caps):

```typescript
    CAPABILITIES.HUB_MARKET_READ,
    CAPABILITIES.HUB_DISCOVER_READ,
    CAPABILITIES.HUB_ASSET_INTEL_READ,
    CAPABILITIES.HUB_COLLECTOR_READ,
```

Add to `curator` and `institutional` arrays:

```typescript
    CAPABILITIES.HUB_MARKET_READ,
    CAPABILITIES.HUB_DISCOVER_READ,
    CAPABILITIES.HUB_ASSET_INTEL_READ,
```

Add to `user` array (after existing HUB caps):

```typescript
    CAPABILITIES.HUB_DISCOVER_READ,
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npm run build:app`
Expected: Clean compile

- [ ] **Step 4: Commit**

```bash
git add src/auth/capabilities.ts src/auth/roleMap.ts
git commit -m "feat(hub): add Phase 2 intelligence capabilities and role grants"
```

---

### Task 6: Hub Phase 2 Routes

**Files:**
- Modify: `src/routes/hub.ts`
- Modify: `src/routes/routeMap.ts`

- [ ] **Step 1: Add route imports and handlers to hub.ts**

Add imports at the top of hub.ts (after existing imports):

```typescript
import { HubMarketIntelligenceService } from '../services/hubMarketIntelligenceService.js';
import { HubDiscoveryService } from '../services/hubDiscoveryService.js';
import { HubAssetIntelligenceService } from '../services/hubAssetIntelligenceService.js';
import { HubCollectorIntelligenceService } from '../services/hubCollectorIntelligenceService.js';
```

Initialize services inside the plugin (after existing service instantiation):

```typescript
  const marketService = new HubMarketIntelligenceService(db);
  const discoveryService = new HubDiscoveryService(db);
  const assetIntelService = new HubAssetIntelligenceService(db);
  const collectorService = new HubCollectorIntelligenceService(db);
```

Add new route handlers before the closing `};` of the plugin:

```typescript
  // ── Phase 2: Market Intelligence ──

  fastify.get('/hub/market/overview', async (request, reply) => {
    const data = marketService.getOverview();
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/market/trends', async (request, reply) => {
    const q = request.query as any;
    const days = Math.min(Number(q.days) || 30, 365);
    const data = marketService.getTrends(days);
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  fastify.get('/hub/market/top-artists', async (request, reply) => {
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 10, 50);
    const data = marketService.getTopArtists(limit);
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  // ── Phase 2: Discovery ──

  fastify.get('/hub/discover', async (request, reply) => {
    const q = request.query as any;
    const type = (q.type || 'trending') as string;
    const limit = Math.min(Number(q.limit) || 20, 100);
    const era = q.era as string | undefined;

    let data;
    switch (type) {
      case 'new':
        data = discoveryService.getNewlyMinted(limit);
        break;
      case 'certified':
        data = discoveryService.getRecentlyCertified(limit);
        break;
      case 'era':
        data = era ? discoveryService.getByEra(era, limit) : [];
        break;
      default:
        data = discoveryService.getTrending(limit);
    }
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });

  // ── Phase 2: Asset Intelligence ──

  fastify.get('/hub/asset/:id/intelligence', async (request, reply) => {
    const { id } = request.params as { id: string };
    const profile = assetIntelService.getAssetProfile(id);
    if (!profile) return reply.status(404).send({ ok: false, error: 'Asset not found' });
    const quality = assetIntelService.getQualityHistory(id);
    const provenance = assetIntelService.getProvenance(id);
    const exhibitions = assetIntelService.getExhibitionHistory(id);
    const authenticity = assetIntelService.getAuthenticityStatus(id);
    return reply.send({
      ok: true,
      data: { profile, quality, provenance, exhibitions, authenticity },
      timestamp: new Date().toISOString(),
    });
  });

  // ── Phase 2: Collector Intelligence ──

  fastify.get('/hub/collector/portfolio', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const data = collectorService.getPortfolio(personId);
    const composition = collectorService.getComposition(personId);
    const watchlist = collectorService.getWatchlist(personId);
    return reply.send({
      ok: true,
      data: { ...data, composition, watchlist },
      timestamp: new Date().toISOString(),
    });
  });

  fastify.get('/hub/collector/activity', async (request, reply) => {
    const actor = (request as any).actor;
    const personId = actor?.sub ?? actor?.person_id;
    if (!personId) return reply.status(401).send({ ok: false, error: 'Not authenticated' });
    const q = request.query as any;
    const limit = Math.min(Number(q.limit) || 50, 200);
    const data = collectorService.getActivity(personId, limit);
    return reply.send({ ok: true, data, timestamp: new Date().toISOString() });
  });
```

- [ ] **Step 2: Add route entries to routeMap.ts**

Add after existing hub route entries (after line ~2644):

```typescript
  // ── Hub Phase 2: Intelligence ──
  { method: 'GET', path: '/hub/market/overview',       auth: { type: 'cap', cap: CAPABILITIES.HUB_MARKET_READ } },
  { method: 'GET', path: '/hub/market/trends',         auth: { type: 'cap', cap: CAPABILITIES.HUB_MARKET_READ } },
  { method: 'GET', path: '/hub/market/top-artists',    auth: { type: 'cap', cap: CAPABILITIES.HUB_MARKET_READ } },
  { method: 'GET', path: '/hub/discover',              auth: { type: 'cap', cap: CAPABILITIES.HUB_DISCOVER_READ } },
  { method: 'GET', path: '/hub/asset/:id/intelligence', auth: { type: 'cap', cap: CAPABILITIES.HUB_ASSET_INTEL_READ } },
  { method: 'GET', path: '/hub/collector/portfolio',    auth: { type: 'cap', cap: CAPABILITIES.HUB_COLLECTOR_READ } },
  { method: 'GET', path: '/hub/collector/activity',     auth: { type: 'cap', cap: CAPABILITIES.HUB_COLLECTOR_READ } },
```

- [ ] **Step 3: Build and verify**

Run: `npm run build:app`
Expected: Clean compile

- [ ] **Step 4: Commit**

```bash
git add src/routes/hub.ts src/routes/routeMap.ts
git commit -m "feat(hub): add 7 Phase 2 intelligence routes with market, discover, asset, collector endpoints"
```

---

### Task 7: Backend Integration Tests

**Files:**
- Create: `tests/hub/hubRoutes.phase2.test.ts`

- [ ] **Step 1: Write route integration tests**

```typescript
// tests/hub/hubRoutes.phase2.test.ts
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { HubMarketIntelligenceService } from '../../dist-app/src/services/hubMarketIntelligenceService.js';
import { HubDiscoveryService } from '../../dist-app/src/services/hubDiscoveryService.js';
import { HubAssetIntelligenceService } from '../../dist-app/src/services/hubAssetIntelligenceService.js';
import { HubCollectorIntelligenceService } from '../../dist-app/src/services/hubCollectorIntelligenceService.js';

describe('Hub Phase 2 — Service Integration', () => {
  let db: any;

  before(() => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = OFF');
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
        person_id TEXT PRIMARY KEY,
        identity_type TEXT NOT NULL DEFAULT 'artist',
        full_name TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS master_assets (
        master_id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        creator_person_id TEXT NOT NULL,
        era_id TEXT NOT NULL DEFAULT 'modern',
        state TEXT NOT NULL DEFAULT 'captured',
        lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
        fingerprint_hash TEXT NOT NULL DEFAULT 'hash',
        quality_score REAL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS tokens (
        token_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        edition_type TEXT DEFAULT 'open',
        edition_number INTEGER,
        price_usd REAL,
        status TEXT DEFAULT 'minted',
        owner_person_id TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS token_listings (
        listing_id TEXT PRIMARY KEY,
        token_id TEXT NOT NULL,
        seller_person_id TEXT NOT NULL,
        price_usd REAL,
        status TEXT DEFAULT 'active',
        listed_at TEXT NOT NULL DEFAULT (datetime('now')),
        sold_at TEXT
      );
      CREATE TABLE IF NOT EXISTS financial_transactions (
        transaction_id TEXT PRIMARY KEY,
        transaction_type TEXT NOT NULL DEFAULT 'sale',
        related_order_id TEXT,
        from_person_id TEXT,
        to_person_id TEXT,
        amount_usd REAL NOT NULL,
        status TEXT DEFAULT 'completed',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS domain_events (
        event_id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL,
        event_version TEXT NOT NULL DEFAULT '1.0',
        occurred_at TEXT NOT NULL,
        aggregate_type TEXT NOT NULL,
        aggregate_id TEXT NOT NULL,
        actor_id TEXT,
        actor_type TEXT DEFAULT 'person',
        event_data TEXT NOT NULL DEFAULT '{}',
        partition_key TEXT NOT NULL,
        correlation_id TEXT,
        causation_id TEXT,
        metadata TEXT
      );
      CREATE TABLE IF NOT EXISTS quality_score_history (
        score_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        quality_score REAL NOT NULL,
        sharpness REAL,
        glare_severity REAL,
        dynamic_range REAL,
        calibration_delta_e REAL,
        calculated_at TEXT NOT NULL,
        calculated_by TEXT NOT NULL DEFAULT 'system'
      );
      CREATE TABLE IF NOT EXISTS exhibition_loans (
        loan_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        borrower_institution TEXT,
        exhibition_name TEXT,
        loan_status TEXT DEFAULT 'pending_approval',
        exhibition_start_date TEXT,
        exhibition_end_date TEXT,
        exhibition_fee_usd REAL,
        requested_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS fraud_detection_scans (
        scan_id TEXT PRIMARY KEY,
        master_id TEXT NOT NULL,
        scan_type TEXT DEFAULT 'full',
        risk_score REAL DEFAULT 0,
        confidence REAL DEFAULT 0,
        status TEXT DEFAULT 'completed',
        scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT
      );
      CREATE TABLE IF NOT EXISTS collector_wishlists (
        wishlist_id TEXT PRIMARY KEY DEFAULT (hex(randomblob(16))),
        person_id TEXT NOT NULL,
        token_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(person_id, token_id)
      );
    `);
  });

  after(() => db.close());

  beforeEach(() => {
    for (const t of ['collector_wishlists', 'fraud_detection_scans', 'exhibition_loans', 'quality_score_history', 'domain_events', 'financial_transactions', 'token_listings', 'tokens', 'master_assets', 'people']) {
      db.exec(`DELETE FROM ${t}`);
    }
  });

  it('full pipeline: seed data → market → discovery → asset → collector', () => {
    const now = new Date().toISOString();

    // Seed people
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('artist1', 'artist', 'Alice Artist', now);
    db.prepare('INSERT INTO people (person_id, identity_type, full_name, updated_at) VALUES (?, ?, ?, ?)').run('collect1', 'collector', 'Bob Collector', now);

    // Seed assets
    db.prepare('INSERT INTO master_assets (master_id, title, creator_person_id, state, fingerprint_hash, quality_score, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('m1', 'Golden Sunset', 'artist1', 'mastered', 'fp1', 0.91, now);

    // Seed tokens
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status, owner_person_id) VALUES (?, ?, ?, ?, ?, ?)').run('t1', 'm1', 'limited', 1500, 'sold', 'collect1');
    db.prepare('INSERT INTO tokens (token_id, master_id, edition_type, price_usd, status, owner_person_id) VALUES (?, ?, ?, ?, ?, ?)').run('t2', 'm1', 'open', 300, 'minted', null);

    // Seed transactions
    db.prepare('INSERT INTO financial_transactions (transaction_id, transaction_type, amount_usd, status, created_at) VALUES (?, ?, ?, ?, ?)').run('ft1', 'sale', 1500, 'completed', now);

    // Seed listings
    db.prepare('INSERT INTO token_listings (listing_id, token_id, seller_person_id, price_usd, status, listed_at) VALUES (?, ?, ?, ?, ?, ?)').run('l1', 't2', 'artist1', 300, 'active', now);

    // Seed events
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('ev1', 'asset.mastered', now, 'asset', 'm1', 'artist1', '{}', now.slice(0, 10));
    db.prepare('INSERT INTO domain_events (event_id, event_type, occurred_at, aggregate_type, aggregate_id, actor_id, event_data, partition_key) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('ev2', 'token.minted', now, 'token', 't1', 'artist1', '{}', now.slice(0, 10));

    // Seed quality
    db.prepare('INSERT INTO quality_score_history (score_id, master_id, quality_score, sharpness, calculated_at, calculated_by) VALUES (?, ?, ?, ?, ?, ?)').run('qs1', 'm1', 0.91, 0.95, now, 'system');

    // Seed exhibition
    db.prepare('INSERT INTO exhibition_loans (loan_id, master_id, borrower_institution, exhibition_name, loan_status) VALUES (?, ?, ?, ?, ?)').run('ex1', 'm1', 'MoMA', 'Modern Masters', 'on_display');

    // Seed fraud scan
    db.prepare('INSERT INTO fraud_detection_scans (scan_id, master_id, risk_score, confidence, status) VALUES (?, ?, ?, ?, ?)').run('fs1', 'm1', 0.02, 0.99, 'completed');

    // Seed watchlist
    db.prepare('INSERT INTO collector_wishlists (person_id, token_id) VALUES (?, ?)').run('collect1', 't2');

    // ── Market Intelligence ──
    const marketService = new HubMarketIntelligenceService(db);
    const overview = marketService.getOverview();
    assert.equal(overview.total_volume_usd, 1500);
    assert.equal(overview.active_listings, 1);
    assert.equal(overview.total_sales, 1);

    const topArtists = marketService.getTopArtists(5);
    assert.ok(topArtists.length >= 1);
    assert.equal(topArtists[0].full_name, 'Alice Artist');

    // ── Discovery ──
    const discoveryService = new HubDiscoveryService(db);
    const trending = discoveryService.getTrending(10);
    assert.ok(trending.length >= 1);

    const certified = discoveryService.getRecentlyCertified(10);
    assert.equal(certified.length, 1);
    assert.equal(certified[0].title, 'Golden Sunset');

    // ── Asset Intelligence ──
    const assetService = new HubAssetIntelligenceService(db);
    const profile = assetService.getAssetProfile('m1');
    assert.ok(profile);
    assert.equal(profile.title, 'Golden Sunset');
    assert.equal(profile.edition_count, 2);

    const quality = assetService.getQualityHistory('m1');
    assert.equal(quality.length, 1);
    assert.equal(quality[0].quality_score, 0.91);

    const exhibitions = assetService.getExhibitionHistory('m1');
    assert.equal(exhibitions.length, 1);

    const auth = assetService.getAuthenticityStatus('m1');
    assert.ok(auth);
    assert.equal(auth.risk_score, 0.02);

    // ── Collector Intelligence ──
    const collectorService = new HubCollectorIntelligenceService(db);
    const portfolio = collectorService.getPortfolio('collect1');
    assert.equal(portfolio.token_count, 1);
    assert.equal(portfolio.total_value_usd, 1500);

    const composition = collectorService.getComposition('collect1');
    assert.equal(composition.length, 1);
    assert.equal(composition[0].edition_type, 'limited');

    const watchlist = collectorService.getWatchlist('collect1');
    assert.equal(watchlist.length, 1);
    assert.equal(watchlist[0].title, 'Golden Sunset');
  });
});
```

- [ ] **Step 2: Build and run all hub tests**

Run: `npm run build:app && NODE_ENV=test node --experimental-strip-types --test tests/hub/hubMarketIntelligence.test.ts tests/hub/hubDiscovery.test.ts tests/hub/hubAssetIntelligence.test.ts tests/hub/hubCollectorIntelligence.test.ts tests/hub/hubRoutes.phase2.test.ts tests/hub/hubFeed.test.ts tests/hub/hubSearch.test.ts`
Expected: All tests PASS (5+5+6+5+1+5+5 = 32 tests)

- [ ] **Step 3: Commit**

```bash
git add tests/hub/hubRoutes.phase2.test.ts
git commit -m "test(hub): add Phase 2 integration test covering full market→discovery→asset→collector pipeline"
```

---

## Chunk 3: Frontend — Market Intelligence & Cultural Discovery

### Task 8: Frontend Type Definitions & Hooks

**Files:**
- Create: `web/arc-hub/lib/marketTypes.ts`
- Create: `web/arc-hub/lib/discoveryTypes.ts`
- Create: `web/arc-hub/lib/assetIntelTypes.ts`
- Create: `web/arc-hub/lib/collectorTypes.ts`
- Create: `web/arc-hub/hooks/useMarketIntelligence.ts`
- Create: `web/arc-hub/hooks/useDiscovery.ts`
- Create: `web/arc-hub/hooks/useAssetIntelligence.ts`
- Create: `web/arc-hub/hooks/useCollectorIntelligence.ts`

- [ ] **Step 1: Create marketTypes.ts**

```typescript
// web/arc-hub/lib/marketTypes.ts
export interface MarketOverview {
  total_volume_usd: number;
  active_listings: number;
  total_sales: number;
  avg_sale_price_usd: number;
}

export interface DailyTrend {
  date: string;
  volume_usd: number;
  sale_count: number;
  avg_price_usd: number;
}

export interface TopArtist {
  person_id: string;
  full_name: string;
  total_volume_usd: number;
  sale_count: number;
}

export interface EditionDistribution {
  edition_type: string;
  count: number;
}

export interface MarketOverviewResponse {
  ok: boolean;
  data: MarketOverview;
  timestamp: string;
}

export interface MarketTrendsResponse {
  ok: boolean;
  data: DailyTrend[];
  timestamp: string;
}

export interface TopArtistsResponse {
  ok: boolean;
  data: TopArtist[];
  timestamp: string;
}

export interface EditionDistributionResponse {
  ok: boolean;
  data: EditionDistribution[];
  timestamp: string;
}
```

- [ ] **Step 2: Create discoveryTypes.ts**

```typescript
// web/arc-hub/lib/discoveryTypes.ts
export interface DiscoveryAsset {
  master_id: string;
  title: string;
  creator_person_id: string;
  creator_name: string | null;
  state: string;
  era_id: string;
  quality_score: number | null;
  created_at: string;
  event_count?: number;
}

export interface DiscoveryResponse {
  ok: boolean;
  data: DiscoveryAsset[];
  timestamp: string;
}

export type DiscoveryTab = 'trending' | 'new' | 'certified';

export const DISCOVERY_TAB_LABELS: Record<DiscoveryTab, string> = {
  trending: 'Trending',
  new: 'Newly Minted',
  certified: 'Certified',
};

export const STATE_COLORS: Record<string, string> = {
  captured: 'text-arc-info',
  mastered: 'text-arc-gold-1',
  activated: 'text-arc-success',
  distributed: 'text-arc-warning',
  archived: 'text-arc-text-3',
};
```

- [ ] **Step 3: Create assetIntelTypes.ts**

```typescript
// web/arc-hub/lib/assetIntelTypes.ts
export interface AssetProfile {
  master_id: string;
  title: string;
  creator_person_id: string;
  creator_name: string | null;
  state: string;
  lifecycle_phase: string;
  era_id: string;
  quality_score: number | null;
  fingerprint_hash: string;
  edition_count: number;
  created_at: string;
  updated_at: string;
}

export interface QualityRecord {
  score_id: string;
  quality_score: number;
  sharpness: number | null;
  glare_severity: number | null;
  dynamic_range: number | null;
  calibration_delta_e: number | null;
  calculated_at: string;
}

export interface ExhibitionRecord {
  loan_id: string;
  borrower_institution: string | null;
  exhibition_name: string | null;
  loan_status: string;
  exhibition_start_date: string | null;
  exhibition_end_date: string | null;
  exhibition_fee_usd: number | null;
}

export interface ProvenanceEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  actor_id: string | null;
  actor_name: string | null;
  event_data: Record<string, unknown>;
}

export interface AuthenticityStatus {
  scan_id: string;
  scan_type: string;
  risk_score: number;
  confidence: number;
  status: string;
  scanned_at: string;
}

export interface AssetIntelligenceData {
  profile: AssetProfile;
  quality: QualityRecord[];
  provenance: ProvenanceEvent[];
  exhibitions: ExhibitionRecord[];
  authenticity: AuthenticityStatus | null;
}

export interface AssetIntelligenceResponse {
  ok: boolean;
  data: AssetIntelligenceData;
  timestamp: string;
}

export type AssetTab = 'overview' | 'price' | 'provenance' | 'quality' | 'exhibitions' | 'authenticity';
```

- [ ] **Step 4: Create collectorTypes.ts**

```typescript
// web/arc-hub/lib/collectorTypes.ts
export interface Holding {
  token_id: string;
  master_id: string;
  title: string;
  creator_name: string | null;
  edition_type: string;
  edition_number: number | null;
  price_usd: number | null;
}

export interface CompositionEntry {
  edition_type: string;
  count: number;
  total_value_usd: number;
}

export interface WatchlistItem {
  token_id: string;
  master_id: string;
  title: string;
  creator_name: string | null;
  price_usd: number | null;
  status: string;
}

export interface PortfolioData {
  holdings: Holding[];
  total_value_usd: number;
  token_count: number;
  composition: CompositionEntry[];
  watchlist: WatchlistItem[];
}

export interface PortfolioResponse {
  ok: boolean;
  data: PortfolioData;
  timestamp: string;
}

export interface ActivityEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  aggregate_type: string;
  aggregate_id: string;
  event_data: Record<string, unknown>;
}

export interface ActivityResponse {
  ok: boolean;
  data: ActivityEvent[];
  timestamp: string;
}
```

- [ ] **Step 5: Create useMarketIntelligence.ts**

```typescript
// web/arc-hub/hooks/useMarketIntelligence.ts
'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { MarketOverview, DailyTrend, TopArtist, EditionDistribution } from '../lib/marketTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseMarketResult {
  overview: MarketOverview | null;
  trends: DailyTrend[];
  topArtists: TopArtist[];
  editions: EditionDistribution[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useMarketIntelligence(days = 30): UseMarketResult {
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [trends, setTrends] = useState<DailyTrend[]>([]);
  const [topArtists, setTopArtists] = useState<TopArtist[]>([]);
  const [editions, setEditions] = useState<EditionDistribution[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchAll = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const opts = { headers, signal: controller.signal };

      const [ovRes, trRes, taRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/market/overview`, opts),
        fetch(`${API_BASE}/v1/hub/market/trends?days=${days}`, opts),
        fetch(`${API_BASE}/v1/hub/market/top-artists?limit=10`, opts),
      ]);

      const [ovJson, trJson, taJson] = await Promise.all([ovRes.json(), trRes.json(), taRes.json()]);

      if (ovJson.ok) setOverview(ovJson.data);
      if (trJson.ok) setTrends(trJson.data);
      if (taJson.ok) setTopArtists(taJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [days]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return { overview, trends, topArtists, editions, isLoading, error, refresh: fetchAll };
}
```

- [ ] **Step 6: Create useDiscovery.ts**

```typescript
// web/arc-hub/hooks/useDiscovery.ts
'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { DiscoveryAsset, DiscoveryTab } from '../lib/discoveryTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseDiscoveryResult {
  assets: DiscoveryAsset[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useDiscovery(tab: DiscoveryTab = 'trending', limit = 20): UseDiscoveryResult {
  const [assets, setAssets] = useState<DiscoveryAsset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/discover?type=${tab}&limit=${limit}`, { headers, signal: controller.signal });
      const json = await res.json();
      if (json.ok) setAssets(json.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [tab, limit]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { assets, isLoading, error, refresh: fetchData };
}
```

- [ ] **Step 7: Create useAssetIntelligence.ts**

```typescript
// web/arc-hub/hooks/useAssetIntelligence.ts
'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { AssetIntelligenceData } from '../lib/assetIntelTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseAssetIntelResult {
  data: AssetIntelligenceData | null;
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useAssetIntelligence(assetId: string): UseAssetIntelResult {
  const [data, setData] = useState<AssetIntelligenceData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    if (!assetId) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(`${API_BASE}/v1/hub/asset/${encodeURIComponent(assetId)}/intelligence`, { headers, signal: controller.signal });
      if (res.status === 404) { setError('Asset not found'); return; }
      const json = await res.json();
      if (json.ok) setData(json.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [assetId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return { data, isLoading, error, refresh: fetchData };
}
```

- [ ] **Step 8: Create useCollectorIntelligence.ts**

```typescript
// web/arc-hub/hooks/useCollectorIntelligence.ts
'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { PortfolioData, ActivityEvent } from '../lib/collectorTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface UseCollectorResult {
  portfolio: PortfolioData | null;
  activity: ActivityEvent[];
  isLoading: boolean;
  error: string | null;
  refresh: () => void;
}

export function useCollectorIntelligence(): UseCollectorResult {
  const [portfolio, setPortfolio] = useState<PortfolioData | null>(null);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchAll = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const opts = { headers, signal: controller.signal };

      const [portRes, actRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/collector/portfolio`, opts),
        fetch(`${API_BASE}/v1/hub/collector/activity?limit=50`, opts),
      ]);

      const [portJson, actJson] = await Promise.all([portRes.json(), actRes.json()]);

      if (portJson.ok) setPortfolio(portJson.data);
      if (actJson.ok) setActivity(actJson.data);
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return { portfolio, activity, isLoading, error, refresh: fetchAll };
}
```

- [ ] **Step 9: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx -w arc-hub tsc --noEmit`
Expected: Clean

- [ ] **Step 10: Commit**

```bash
git add web/arc-hub/lib/marketTypes.ts web/arc-hub/lib/discoveryTypes.ts web/arc-hub/lib/assetIntelTypes.ts web/arc-hub/lib/collectorTypes.ts web/arc-hub/hooks/useMarketIntelligence.ts web/arc-hub/hooks/useDiscovery.ts web/arc-hub/hooks/useAssetIntelligence.ts web/arc-hub/hooks/useCollectorIntelligence.ts
git commit -m "feat(hub): add Phase 2 frontend types and data hooks for all intelligence modules"
```

---

### Task 9: Market Intelligence Dashboard Page

**Files:**
- Create: `web/arc-hub/app/market/page.tsx`
- Create: `web/arc-hub/app/market/loading.tsx`
- Create: `web/arc-hub/components/market/MarketOverview.tsx`
- Create: `web/arc-hub/components/market/VolumeTrendChart.tsx`
- Create: `web/arc-hub/components/market/TopArtistsChart.tsx`
- Create: `web/arc-hub/components/market/EditionBreakdown.tsx`
- Create: `web/arc-hub/components/market/RecentSalesTable.tsx`

- [ ] **Step 1: Create loading skeleton**

```typescript
// web/arc-hub/app/market/loading.tsx
export default function MarketLoading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-arc-text-3">Loading market intelligence...</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create MarketOverview component**

```typescript
// web/arc-hub/components/market/MarketOverview.tsx
'use client';

import { KpiCard } from '@arc/shared/components';
import type { MarketOverview as MarketOverviewData } from '../../lib/marketTypes';

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function MarketOverview({ data }: { data: MarketOverviewData | null }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard label="Total Volume" value={data ? formatUsd(data.total_volume_usd) : '\u2014'} />
      <KpiCard label="Active Listings" value={data?.active_listings ?? '\u2014'} />
      <KpiCard label="Total Sales" value={data?.total_sales ?? '\u2014'} />
      <KpiCard label="Avg Sale Price" value={data ? formatUsd(data.avg_sale_price_usd) : '\u2014'} />
    </div>
  );
}
```

- [ ] **Step 3: Create VolumeTrendChart component**

```typescript
// web/arc-hub/components/market/VolumeTrendChart.tsx
'use client';

import { LineChart } from '@arc/shared/components';
import type { DailyTrend } from '../../lib/marketTypes';

export function VolumeTrendChart({ trends }: { trends: DailyTrend[] }) {
  const series = [{
    name: 'Volume (USD)',
    data: trends.map((t, i) => ({ x: i, y: t.volume_usd, label: t.date.slice(5) })),
    color: 'var(--arc-gold-1)',
  }];

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Sales Volume Trend</h3>
      {trends.length === 0 ? (
        <p className="text-xs text-arc-text-3 py-8 text-center">No sales data available.</p>
      ) : (
        <LineChart
          series={series}
          height={220}
          showGrid
          showLabels
          showDots={trends.length <= 30}
          fill
        />
      )}
    </div>
  );
}
```

- [ ] **Step 4: Create TopArtistsChart component**

```typescript
// web/arc-hub/components/market/TopArtistsChart.tsx
'use client';

import { BarChart } from '@arc/shared/components';
import type { TopArtist } from '../../lib/marketTypes';

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function TopArtistsChart({ artists }: { artists: TopArtist[] }) {
  const data = artists.slice(0, 10).map((a) => ({
    label: a.full_name.length > 15 ? a.full_name.slice(0, 15) + '...' : a.full_name,
    value: a.total_volume_usd,
  }));

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Top Artists by Volume</h3>
      {data.length === 0 ? (
        <p className="text-xs text-arc-text-3 py-8 text-center">No artist data available.</p>
      ) : (
        <BarChart
          data={data}
          height={220}
          horizontal
          color="var(--arc-gold-1)"
          formatValue={formatUsd}
        />
      )}
    </div>
  );
}
```

- [ ] **Step 5: Create EditionBreakdown component**

```typescript
// web/arc-hub/components/market/EditionBreakdown.tsx
'use client';

import { DonutChart } from '@arc/shared/components';
import type { EditionDistribution } from '../../lib/marketTypes';

const EDITION_LABELS: Record<string, string> = {
  open: 'Open Edition',
  limited: 'Limited Edition',
  master: 'Master Edition',
};

export function EditionBreakdown({ editions }: { editions: EditionDistribution[] }) {
  const data = editions.map((e) => ({
    label: EDITION_LABELS[e.edition_type] ?? e.edition_type,
    value: e.count,
  }));

  const total = data.reduce((s, d) => s + d.value, 0);

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Edition Distribution</h3>
      {data.length === 0 ? (
        <p className="text-xs text-arc-text-3 py-8 text-center">No token data available.</p>
      ) : (
        <div className="flex items-center justify-center">
          <DonutChart
            data={data}
            size={180}
            centerLabel="Total"
            centerValue={total.toLocaleString()}
          />
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Create RecentSalesTable component**

```typescript
// web/arc-hub/components/market/RecentSalesTable.tsx
'use client';

import type { DailyTrend } from '../../lib/marketTypes';

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function RecentSalesTable({ trends }: { trends: DailyTrend[] }) {
  const recent = [...trends].reverse().slice(0, 14);

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      <div className="px-4 py-3 border-b border-arc-border-1">
        <h3 className="text-sm font-semibold text-arc-text-1">Daily Sales Summary</h3>
      </div>
      {recent.length === 0 ? (
        <p className="text-xs text-arc-text-3 py-8 text-center">No recent sales.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-border-1 text-arc-text-3 text-[0.6875rem] uppercase tracking-wider">
                <th className="px-4 py-2 text-left font-medium">Date</th>
                <th className="px-4 py-2 text-right font-medium">Sales</th>
                <th className="px-4 py-2 text-right font-medium">Volume</th>
                <th className="px-4 py-2 text-right font-medium">Avg Price</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((t) => (
                <tr key={t.date} className="border-b border-arc-border-1 hover:bg-arc-bg-2/50 transition-colors">
                  <td className="px-4 py-2 text-arc-text-2">{t.date}</td>
                  <td className="px-4 py-2 text-right text-arc-text-1 font-medium tabular-nums">{t.sale_count}</td>
                  <td className="px-4 py-2 text-right text-arc-gold-1 font-medium tabular-nums">{formatUsd(t.volume_usd)}</td>
                  <td className="px-4 py-2 text-right text-arc-text-2 tabular-nums">{formatUsd(t.avg_price_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 7: Create the Market page**

```typescript
// web/arc-hub/app/market/page.tsx
'use client';

import { useMarketIntelligence } from '../../hooks/useMarketIntelligence';
import { MarketOverview } from '../../components/market/MarketOverview';
import { VolumeTrendChart } from '../../components/market/VolumeTrendChart';
import { TopArtistsChart } from '../../components/market/TopArtistsChart';
import { EditionBreakdown } from '../../components/market/EditionBreakdown';
import { RecentSalesTable } from '../../components/market/RecentSalesTable';

export default function MarketIntelligencePage() {
  const { overview, trends, topArtists, editions, isLoading, error, refresh } = useMarketIntelligence(30);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Market Intelligence</h1>
          <p className="text-sm text-arc-text-3 mt-1">Real-time market analytics across the ARC ecosystem.</p>
        </div>
        <button
          onClick={refresh}
          disabled={isLoading}
          className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40 px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border"
        >
          {isLoading ? 'Loading...' : 'Refresh'}
        </button>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <MarketOverview data={overview} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <VolumeTrendChart trends={trends} />
        <TopArtistsChart artists={topArtists} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <RecentSalesTable trends={trends} />
        </div>
        <EditionBreakdown editions={editions} />
      </div>
    </div>
  );
}
```

- [ ] **Step 8: Commit**

```bash
git add web/arc-hub/app/market/ web/arc-hub/components/market/
git commit -m "feat(hub): add Market Intelligence Dashboard with KPIs, volume chart, top artists, edition breakdown"
```

---

### Task 10: Cultural Discovery Page

**Files:**
- Create: `web/arc-hub/app/discover/page.tsx`
- Create: `web/arc-hub/app/discover/loading.tsx`
- Create: `web/arc-hub/components/discover/DiscoveryGrid.tsx`
- Create: `web/arc-hub/components/discover/DiscoveryFilters.tsx`
- Create: `web/arc-hub/components/discover/AssetCard.tsx`

- [ ] **Step 1: Create loading skeleton**

```typescript
// web/arc-hub/app/discover/loading.tsx
export default function DiscoverLoading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-arc-text-3">Discovering art...</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create DiscoveryFilters component**

```typescript
// web/arc-hub/components/discover/DiscoveryFilters.tsx
'use client';

import { DISCOVERY_TAB_LABELS, type DiscoveryTab } from '../../lib/discoveryTypes';

export function DiscoveryFilters({ active, onChange }: { active: DiscoveryTab; onChange: (tab: DiscoveryTab) => void }) {
  const tabs: DiscoveryTab[] = ['trending', 'new', 'certified'];

  return (
    <div className="flex gap-1 p-1 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 w-fit">
      {tabs.map((tab) => (
        <button
          key={tab}
          onClick={() => onChange(tab)}
          className={[
            'px-4 py-1.5 rounded-[var(--arc-radius-small)] text-xs font-medium transition-all',
            active === tab
              ? 'bg-arc-gold-dim text-arc-gold-1 shadow-sm'
              : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3',
          ].join(' ')}
        >
          {DISCOVERY_TAB_LABELS[tab]}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 3: Create AssetCard component**

```typescript
// web/arc-hub/components/discover/AssetCard.tsx
'use client';

import Link from 'next/link';
import { STATE_COLORS, type DiscoveryAsset } from '../../lib/discoveryTypes';

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function AssetCard({ asset }: { asset: DiscoveryAsset }) {
  const stateColor = STATE_COLORS[asset.state] ?? 'text-arc-text-3';

  return (
    <Link
      href={`/asset/${asset.master_id}`}
      className="group block rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-card-hover)] transition-all"
    >
      {/* Placeholder thumbnail */}
      <div className="aspect-[4/3] bg-arc-bg-3 flex items-center justify-center">
        <svg className="w-10 h-10 text-arc-text-3/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5a1.5 1.5 0 001.5-1.5V5.25a1.5 1.5 0 00-1.5-1.5H3.75a1.5 1.5 0 00-1.5 1.5v14.25c0 .828.672 1.5 1.5 1.5z" />
        </svg>
      </div>

      <div className="p-3">
        <h3 className="text-sm font-semibold text-arc-text-1 truncate group-hover:text-arc-gold-1 transition-colors">
          {asset.title}
        </h3>
        <p className="text-xs text-arc-text-3 truncate mt-0.5">
          {asset.creator_name ?? asset.creator_person_id}
        </p>
        <div className="flex items-center justify-between mt-2">
          <span className={`text-[0.625rem] font-semibold uppercase tracking-wider ${stateColor}`}>
            {asset.state}
          </span>
          {asset.quality_score != null && (
            <span className="text-[0.625rem] text-arc-text-3">
              Q: {(asset.quality_score * 100).toFixed(0)}%
            </span>
          )}
        </div>
        <div className="flex items-center justify-between mt-1">
          <span className="text-[0.625rem] text-arc-text-3">{timeAgo(asset.created_at)}</span>
          {asset.event_count != null && (
            <span className="text-[0.625rem] text-arc-gold-1">{asset.event_count} events</span>
          )}
        </div>
      </div>
    </Link>
  );
}
```

- [ ] **Step 4: Create DiscoveryGrid component**

```typescript
// web/arc-hub/components/discover/DiscoveryGrid.tsx
'use client';

import type { DiscoveryAsset } from '../../lib/discoveryTypes';
import { AssetCard } from './AssetCard';

export function DiscoveryGrid({ assets, isLoading }: { assets: DiscoveryAsset[]; isLoading: boolean }) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden animate-pulse">
            <div className="aspect-[4/3] bg-arc-bg-3" />
            <div className="p-3 space-y-2">
              <div className="h-4 bg-arc-bg-3 rounded w-3/4" />
              <div className="h-3 bg-arc-bg-3 rounded w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (assets.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-arc-text-3">No artworks found.</p>
        <p className="text-xs text-arc-text-3 mt-1">Try a different filter or check back later.</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {assets.map((asset) => (
        <AssetCard key={asset.master_id} asset={asset} />
      ))}
    </div>
  );
}
```

- [ ] **Step 5: Create the Discover page**

```typescript
// web/arc-hub/app/discover/page.tsx
'use client';

import { useState } from 'react';
import { useDiscovery } from '../../hooks/useDiscovery';
import { DiscoveryFilters } from '../../components/discover/DiscoveryFilters';
import { DiscoveryGrid } from '../../components/discover/DiscoveryGrid';
import type { DiscoveryTab } from '../../lib/discoveryTypes';

export default function DiscoverPage() {
  const [tab, setTab] = useState<DiscoveryTab>('trending');
  const { assets, isLoading, error, refresh } = useDiscovery(tab, 40);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Cultural Discovery</h1>
          <p className="text-sm text-arc-text-3 mt-1">Explore the ARC cultural collection.</p>
        </div>
        <button
          onClick={refresh}
          disabled={isLoading}
          className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40 px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border"
        >
          Refresh
        </button>
      </div>

      <DiscoveryFilters active={tab} onChange={setTab} />

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <DiscoveryGrid assets={assets} isLoading={isLoading} />
    </div>
  );
}
```

- [ ] **Step 6: Commit**

```bash
git add web/arc-hub/app/discover/ web/arc-hub/components/discover/
git commit -m "feat(hub): add Cultural Discovery page with trending/new/certified tabs and asset grid"
```

---

## Chunk 4: Frontend — Asset Intelligence, Collector Intelligence & Navigation

### Task 11: Asset Intelligence Page

**Files:**
- Create: `web/arc-hub/app/asset/[id]/page.tsx`
- Create: `web/arc-hub/app/asset/[id]/loading.tsx`
- Create: `web/arc-hub/components/asset/AssetHeader.tsx`
- Create: `web/arc-hub/components/asset/PriceHistoryChart.tsx`
- Create: `web/arc-hub/components/asset/ProvenanceTimeline.tsx`
- Create: `web/arc-hub/components/asset/QualityPanel.tsx`
- Create: `web/arc-hub/components/asset/ExhibitionList.tsx`
- Create: `web/arc-hub/components/asset/AuthenticityPanel.tsx`

- [ ] **Step 1: Create loading skeleton**

```typescript
// web/arc-hub/app/asset/[id]/loading.tsx
export default function AssetLoading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-arc-text-3">Loading asset intelligence...</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create AssetHeader component**

```typescript
// web/arc-hub/components/asset/AssetHeader.tsx
'use client';

import type { AssetProfile } from '../../lib/assetIntelTypes';

const STATE_BADGES: Record<string, { label: string; color: string }> = {
  captured: { label: 'Captured', color: 'bg-arc-info-dim text-arc-info' },
  mastered: { label: 'Certified', color: 'bg-arc-gold-dim text-arc-gold-1' },
  activated: { label: 'Activated', color: 'bg-arc-success-dim text-arc-success' },
  distributed: { label: 'Distributed', color: 'bg-arc-warning-dim text-arc-warning' },
  archived: { label: 'Archived', color: 'bg-arc-bg-3 text-arc-text-3' },
};

export function AssetHeader({ profile }: { profile: AssetProfile }) {
  const badge = STATE_BADGES[profile.state] ?? { label: profile.state, color: 'bg-arc-bg-3 text-arc-text-3' };
  const qPct = profile.quality_score != null ? Math.round(profile.quality_score * 100) : null;

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-lg font-semibold text-arc-text-1 truncate">{profile.title}</h1>
            <span className={`px-2 py-0.5 rounded-full text-[0.625rem] font-semibold uppercase tracking-wider ${badge.color}`}>
              {badge.label}
            </span>
          </div>
          <p className="text-sm text-arc-text-2">
            by <span className="text-arc-gold-1 font-medium">{profile.creator_name ?? profile.creator_person_id}</span>
          </p>
          <div className="flex items-center gap-4 mt-3 text-xs text-arc-text-3">
            <span>Era: {profile.era_id}</span>
            <span>Phase: {profile.lifecycle_phase.replace(/_/g, ' ')}</span>
            <span>{profile.edition_count} edition{profile.edition_count !== 1 ? 's' : ''}</span>
          </div>
        </div>

        {qPct != null && (
          <div className="flex flex-col items-center shrink-0">
            <div className="relative w-16 h-16">
              <svg viewBox="0 0 36 36" className="w-16 h-16 -rotate-90">
                <path
                  d="M18 2.0845a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke="var(--arc-border-1)"
                  strokeWidth="3"
                />
                <path
                  d="M18 2.0845a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                  fill="none"
                  stroke={qPct >= 90 ? 'var(--arc-gold-1)' : qPct >= 70 ? 'var(--arc-success)' : 'var(--arc-warning)'}
                  strokeWidth="3"
                  strokeDasharray={`${qPct}, 100`}
                  strokeLinecap="round"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-sm font-bold text-arc-text-1">
                {qPct}
              </span>
            </div>
            <span className="text-[0.625rem] text-arc-text-3 mt-1">Quality</span>
          </div>
        )}
      </div>
      <div className="mt-3 text-[0.625rem] text-arc-text-3 font-mono truncate">
        Fingerprint: {profile.fingerprint_hash}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Create ProvenanceTimeline component**

```typescript
// web/arc-hub/components/asset/ProvenanceTimeline.tsx
'use client';

import type { ProvenanceEvent } from '../../lib/assetIntelTypes';
import { EVENT_LABELS, EVENT_COLORS } from '../../lib/feedTypes';

export function ProvenanceTimeline({ events }: { events: ProvenanceEvent[] }) {
  if (events.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No provenance events recorded.</p>;
  }

  return (
    <div className="space-y-0">
      {events.map((ev, i) => {
        const label = EVENT_LABELS[ev.event_type] ?? ev.event_type.replace(/\./g, ' ');
        const color = EVENT_COLORS[ev.event_type] ?? 'text-arc-text-2';
        const isLast = i === events.length - 1;

        return (
          <div key={ev.event_id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <div className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${color.replace('text-', 'bg-')}`} />
              {!isLast && <div className="w-px flex-1 bg-arc-border-1 my-1" />}
            </div>
            <div className="pb-4 min-w-0">
              <div className="flex items-center gap-2">
                <span className={`text-sm font-medium ${color}`}>{label}</span>
                <span className="text-[0.625rem] text-arc-text-3">
                  {new Date(ev.occurred_at).toLocaleDateString()}
                </span>
              </div>
              {ev.actor_name && (
                <p className="text-xs text-arc-text-3 mt-0.5">{ev.actor_name}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 4: Create QualityPanel component**

```typescript
// web/arc-hub/components/asset/QualityPanel.tsx
'use client';

import { LineChart, MiniBar } from '@arc/shared/components';
import type { QualityRecord } from '../../lib/assetIntelTypes';

export function QualityPanel({ records }: { records: QualityRecord[] }) {
  if (records.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No quality assessments recorded.</p>;
  }

  const latest = records[records.length - 1];
  const series = [{
    name: 'Quality Score',
    data: records.map((r, i) => ({ x: i, y: r.quality_score * 100, label: r.calculated_at.slice(0, 10) })),
    color: 'var(--arc-gold-1)',
  }];

  return (
    <div className="space-y-4">
      <LineChart series={series} height={180} showGrid showLabels showDots={records.length <= 20} />

      <div className="grid grid-cols-2 gap-3">
        {latest.sharpness != null && (
          <div>
            <MiniBar value={latest.sharpness * 100} label="Sharpness" color="var(--arc-gold-1)" />
          </div>
        )}
        {latest.glare_severity != null && (
          <div>
            <MiniBar value={(1 - latest.glare_severity) * 100} label="Glare Control" color="var(--arc-success)" />
          </div>
        )}
        {latest.dynamic_range != null && (
          <div>
            <MiniBar value={latest.dynamic_range * 100} label="Dynamic Range" color="var(--arc-info)" />
          </div>
        )}
        {latest.calibration_delta_e != null && (
          <div>
            <MiniBar value={latest.calibration_delta_e * 100} label="Calibration" color="var(--arc-warning)" />
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Create ExhibitionList component**

```typescript
// web/arc-hub/components/asset/ExhibitionList.tsx
'use client';

import type { ExhibitionRecord } from '../../lib/assetIntelTypes';

const STATUS_COLORS: Record<string, string> = {
  on_display: 'text-arc-success',
  approved: 'text-arc-gold-1',
  pending_approval: 'text-arc-warning',
  returned: 'text-arc-text-3',
  shipped_to_venue: 'text-arc-info',
  cancelled: 'text-arc-danger',
};

function formatUsd(n: number | null): string {
  if (n == null) return '\u2014';
  return `$${n.toLocaleString()}`;
}

export function ExhibitionList({ exhibitions }: { exhibitions: ExhibitionRecord[] }) {
  if (exhibitions.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No exhibition history.</p>;
  }

  return (
    <div className="space-y-3">
      {exhibitions.map((ex) => {
        const statusColor = STATUS_COLORS[ex.loan_status] ?? 'text-arc-text-3';
        return (
          <div key={ex.loan_id} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="text-sm font-medium text-arc-text-1 truncate">{ex.exhibition_name ?? 'Untitled Exhibition'}</h4>
                <p className="text-xs text-arc-text-3 mt-0.5">{ex.borrower_institution ?? 'Unknown institution'}</p>
              </div>
              <span className={`text-[0.625rem] font-semibold uppercase tracking-wider ${statusColor} shrink-0`}>
                {ex.loan_status.replace(/_/g, ' ')}
              </span>
            </div>
            <div className="flex items-center gap-4 mt-2 text-[0.625rem] text-arc-text-3">
              {ex.exhibition_start_date && <span>{ex.exhibition_start_date.slice(0, 10)}</span>}
              {ex.exhibition_end_date && <span>to {ex.exhibition_end_date.slice(0, 10)}</span>}
              <span className="text-arc-gold-1">{formatUsd(ex.exhibition_fee_usd)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 6: Create AuthenticityPanel component**

```typescript
// web/arc-hub/components/asset/AuthenticityPanel.tsx
'use client';

import type { AuthenticityStatus } from '../../lib/assetIntelTypes';

export function AuthenticityPanel({ scan }: { scan: AuthenticityStatus | null }) {
  if (!scan) {
    return (
      <div className="py-8 text-center">
        <p className="text-xs text-arc-text-3">No authenticity scan has been performed.</p>
      </div>
    );
  }

  const riskPct = Math.round(scan.risk_score * 100);
  const confidencePct = Math.round(scan.confidence * 100);
  const riskLevel = riskPct <= 10 ? 'Low' : riskPct <= 30 ? 'Medium' : riskPct <= 60 ? 'High' : 'Critical';
  const riskColor = riskPct <= 10 ? 'text-arc-success' : riskPct <= 30 ? 'text-arc-gold-1' : riskPct <= 60 ? 'text-arc-warning' : 'text-arc-danger';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4 text-center">
          <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider mb-1">Risk Score</p>
          <p className={`text-2xl font-bold ${riskColor}`}>{riskPct}%</p>
          <p className={`text-xs font-medium mt-1 ${riskColor}`}>{riskLevel} Risk</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4 text-center">
          <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wider mb-1">Confidence</p>
          <p className="text-2xl font-bold text-arc-text-1">{confidencePct}%</p>
          <p className="text-xs text-arc-text-3 mt-1">Detection Confidence</p>
        </div>
      </div>

      <div className="text-xs text-arc-text-3 space-y-1">
        <div className="flex justify-between">
          <span>Scan Type</span>
          <span className="text-arc-text-2 uppercase">{scan.scan_type}</span>
        </div>
        <div className="flex justify-between">
          <span>Status</span>
          <span className="text-arc-success">{scan.status}</span>
        </div>
        <div className="flex justify-between">
          <span>Scanned</span>
          <span className="text-arc-text-2">{new Date(scan.scanned_at).toLocaleDateString()}</span>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Create the Asset Intelligence page**

```typescript
// web/arc-hub/app/asset/[id]/page.tsx
'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useAssetIntelligence } from '../../../hooks/useAssetIntelligence';
import { AssetHeader } from '../../../components/asset/AssetHeader';
import { ProvenanceTimeline } from '../../../components/asset/ProvenanceTimeline';
import { QualityPanel } from '../../../components/asset/QualityPanel';
import { ExhibitionList } from '../../../components/asset/ExhibitionList';
import { AuthenticityPanel } from '../../../components/asset/AuthenticityPanel';
import type { AssetTab } from '../../../lib/assetIntelTypes';

const TABS: { key: AssetTab; label: string }[] = [
  { key: 'provenance', label: 'Provenance' },
  { key: 'quality', label: 'Quality' },
  { key: 'exhibitions', label: 'Exhibitions' },
  { key: 'authenticity', label: 'Authenticity' },
];

export default function AssetIntelligencePage() {
  const params = useParams();
  const assetId = params.id as string;
  const { data, isLoading, error } = useAssetIntelligence(assetId);
  const [activeTab, setActiveTab] = useState<AssetTab>('provenance');

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-arc-text-3">Loading asset intelligence...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-arc-danger">{error}</p>
        <a href="/discover" className="text-xs text-arc-gold-1 hover:underline mt-2 inline-block">Back to Discovery</a>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <a href="/discover" className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">
        ← Back to Discovery
      </a>

      <AssetHeader profile={data.profile} />

      {/* Tab bar */}
      <div className="flex gap-1 p-1 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 w-fit">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={[
              'px-4 py-1.5 rounded-[var(--arc-radius-small)] text-xs font-medium transition-all',
              activeTab === tab.key
                ? 'bg-arc-gold-dim text-arc-gold-1 shadow-sm'
                : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3',
            ].join(' ')}
          >
            {tab.label}
            {tab.key === 'exhibitions' && data.exhibitions.length > 0 && (
              <span className="ml-1.5 text-[0.5625rem] bg-arc-bg-3 px-1 py-0.5 rounded-full">
                {data.exhibitions.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
        {activeTab === 'provenance' && <ProvenanceTimeline events={data.provenance} />}
        {activeTab === 'quality' && <QualityPanel records={data.quality} />}
        {activeTab === 'exhibitions' && <ExhibitionList exhibitions={data.exhibitions} />}
        {activeTab === 'authenticity' && <AuthenticityPanel scan={data.authenticity} />}
      </div>
    </div>
  );
}
```

- [ ] **Step 8: Commit**

```bash
git add web/arc-hub/app/asset/ web/arc-hub/components/asset/
git commit -m "feat(hub): add Asset Intelligence page with provenance, quality, exhibitions, authenticity tabs"
```

---

### Task 12: Collector Intelligence Page

**Files:**
- Create: `web/arc-hub/app/collector/page.tsx`
- Create: `web/arc-hub/app/collector/loading.tsx`
- Create: `web/arc-hub/components/collector/PortfolioSummary.tsx`
- Create: `web/arc-hub/components/collector/CompositionChart.tsx`
- Create: `web/arc-hub/components/collector/HoldingsTable.tsx`
- Create: `web/arc-hub/components/collector/CollectorActivity.tsx`

- [ ] **Step 1: Create loading skeleton**

```typescript
// web/arc-hub/app/collector/loading.tsx
export default function CollectorLoading() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm text-arc-text-3">Loading your portfolio...</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create PortfolioSummary component**

```typescript
// web/arc-hub/components/collector/PortfolioSummary.tsx
'use client';

import { KpiCard } from '@arc/shared/components';
import type { PortfolioData } from '../../lib/collectorTypes';

function formatUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

export function PortfolioSummary({ data }: { data: PortfolioData | null }) {
  const uniqueArtists = data
    ? new Set(data.holdings.map((h) => h.creator_name).filter(Boolean)).size
    : 0;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard label="Portfolio Value" value={data ? formatUsd(data.total_value_usd) : '\u2014'} />
      <KpiCard label="Tokens Held" value={data?.token_count ?? '\u2014'} />
      <KpiCard label="Unique Artists" value={data ? uniqueArtists : '\u2014'} />
      <KpiCard label="Watchlist" value={data?.watchlist.length ?? '\u2014'} />
    </div>
  );
}
```

- [ ] **Step 3: Create CompositionChart component**

```typescript
// web/arc-hub/components/collector/CompositionChart.tsx
'use client';

import { DonutChart } from '@arc/shared/components';
import type { CompositionEntry } from '../../lib/collectorTypes';

const EDITION_LABELS: Record<string, string> = {
  open: 'Open',
  limited: 'Limited',
  master: 'Master',
};

export function CompositionChart({ composition }: { composition: CompositionEntry[] }) {
  const data = composition.map((c) => ({
    label: EDITION_LABELS[c.edition_type] ?? c.edition_type,
    value: c.count,
  }));

  const total = data.reduce((s, d) => s + d.value, 0);

  if (data.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No tokens in portfolio.</p>;
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Collection Composition</h3>
      <div className="flex items-center justify-center">
        <DonutChart data={data} size={180} centerLabel="Tokens" centerValue={total.toString()} />
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Create HoldingsTable component**

```typescript
// web/arc-hub/components/collector/HoldingsTable.tsx
'use client';

import Link from 'next/link';
import type { Holding } from '../../lib/collectorTypes';

function formatUsd(n: number | null): string {
  if (n == null) return '\u2014';
  return `$${n.toLocaleString()}`;
}

const EDITION_BADGES: Record<string, string> = {
  open: 'bg-arc-bg-3 text-arc-text-3',
  limited: 'bg-arc-gold-dim text-arc-gold-1',
  master: 'bg-arc-success-dim text-arc-success',
};

export function HoldingsTable({ holdings }: { holdings: Holding[] }) {
  if (holdings.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No tokens in your portfolio.</p>;
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      <div className="px-4 py-3 border-b border-arc-border-1">
        <h3 className="text-sm font-semibold text-arc-text-1">Holdings ({holdings.length})</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-arc-border-1 text-arc-text-3 text-[0.6875rem] uppercase tracking-wider">
              <th className="px-4 py-2 text-left font-medium">Artwork</th>
              <th className="px-4 py-2 text-left font-medium">Artist</th>
              <th className="px-4 py-2 text-center font-medium">Edition</th>
              <th className="px-4 py-2 text-right font-medium">Value</th>
            </tr>
          </thead>
          <tbody>
            {holdings.map((h) => (
              <tr key={h.token_id} className="border-b border-arc-border-1 hover:bg-arc-bg-2/50 transition-colors">
                <td className="px-4 py-2">
                  <Link href={`/asset/${h.master_id}`} className="text-arc-text-1 hover:text-arc-gold-1 transition-colors font-medium truncate block max-w-[200px]">
                    {h.title}
                  </Link>
                </td>
                <td className="px-4 py-2 text-arc-text-2 truncate max-w-[150px]">{h.creator_name ?? '\u2014'}</td>
                <td className="px-4 py-2 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[0.5625rem] font-semibold uppercase ${EDITION_BADGES[h.edition_type] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
                    {h.edition_type}
                    {h.edition_number != null && ` #${h.edition_number}`}
                  </span>
                </td>
                <td className="px-4 py-2 text-right text-arc-gold-1 font-medium tabular-nums">{formatUsd(h.price_usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Create CollectorActivity component**

```typescript
// web/arc-hub/components/collector/CollectorActivity.tsx
'use client';

import { EVENT_LABELS, EVENT_COLORS } from '../../lib/feedTypes';
import type { ActivityEvent } from '../../lib/collectorTypes';

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function CollectorActivity({ events }: { events: ActivityEvent[] }) {
  if (events.length === 0) {
    return <p className="text-xs text-arc-text-3 py-8 text-center">No recent activity.</p>;
  }

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
      <div className="px-4 py-3 border-b border-arc-border-1">
        <h3 className="text-sm font-semibold text-arc-text-1">Recent Activity</h3>
      </div>
      <div className="max-h-[400px] overflow-y-auto">
        {events.map((ev) => {
          const label = EVENT_LABELS[ev.event_type] ?? ev.event_type.replace(/\./g, ' ');
          const color = EVENT_COLORS[ev.event_type] ?? 'text-arc-text-2';
          return (
            <div key={ev.event_id} className="flex items-center gap-3 px-4 py-2.5 border-b border-arc-border-1 hover:bg-arc-bg-2/50 transition-colors">
              <div className={`w-2 h-2 rounded-full shrink-0 ${color.replace('text-', 'bg-')}`} />
              <span className={`text-sm font-medium ${color} flex-1 truncate`}>{label}</span>
              <span className="text-[0.625rem] text-arc-text-3 shrink-0">{timeAgo(ev.occurred_at)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
```

- [ ] **Step 6: Create the Collector page**

```typescript
// web/arc-hub/app/collector/page.tsx
'use client';

import { useCollectorIntelligence } from '../../hooks/useCollectorIntelligence';
import { PortfolioSummary } from '../../components/collector/PortfolioSummary';
import { CompositionChart } from '../../components/collector/CompositionChart';
import { HoldingsTable } from '../../components/collector/HoldingsTable';
import { CollectorActivity } from '../../components/collector/CollectorActivity';

export default function CollectorIntelligencePage() {
  const { portfolio, activity, isLoading, error, refresh } = useCollectorIntelligence();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-arc-text-3">Loading your portfolio...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Collector Intelligence</h1>
          <p className="text-sm text-arc-text-3 mt-1">Your personal portfolio analytics and insights.</p>
        </div>
        <button
          onClick={refresh}
          disabled={isLoading}
          className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors disabled:opacity-40 px-3 py-1.5 rounded-[var(--arc-radius-button)] border border-arc-border-1 hover:border-arc-gold-border"
        >
          Refresh
        </button>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      <PortfolioSummary data={portfolio} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <HoldingsTable holdings={portfolio?.holdings ?? []} />
        </div>
        <CompositionChart composition={portfolio?.composition ?? []} />
      </div>

      <CollectorActivity events={activity} />
    </div>
  );
}
```

- [ ] **Step 7: Commit**

```bash
git add web/arc-hub/app/collector/ web/arc-hub/components/collector/
git commit -m "feat(hub): add Collector Intelligence page with portfolio summary, holdings, composition, activity"
```

---

### Task 13: Sidebar Navigation Update & Loading Skeletons

**Files:**
- Modify: `web/arc-hub/components/HubSidebar.tsx`

- [ ] **Step 1: Add new navigation items to HubSidebar.tsx**

Update the `NAV_ITEMS` array (line ~7-10) to include the four new pages:

```typescript
const NAV_ITEMS = [
  { href: '/', label: 'Intelligence Feed', icon: ActivityIcon },
  { href: '/atlas', label: 'Platform Atlas', icon: AtlasIcon },
  { href: '/market', label: 'Market Intelligence', icon: MarketIcon },
  { href: '/discover', label: 'Discovery', icon: DiscoverIcon },
  { href: '/collector', label: 'My Portfolio', icon: CollectorIcon },
];
```

- [ ] **Step 2: Add icon components at the bottom of HubSidebar.tsx**

Add after the existing `ExternalIcon` component:

```typescript
function MarketIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
    </svg>
  );
}

function DiscoverIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418" />
    </svg>
  );
}

function CollectorIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 11-6 0H5.25A2.25 2.25 0 003 12m18 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 9m18 0V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v3" />
    </svg>
  );
}
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx -w arc-hub tsc --noEmit`
Expected: Clean

- [ ] **Step 4: Commit**

```bash
git add web/arc-hub/components/HubSidebar.tsx
git commit -m "feat(hub): add Market, Discovery, and Collector nav items to Hub sidebar"
```

---

### Task 14: Final Verification

- [ ] **Step 1: Build backend**

Run: `npm run build:app`
Expected: Clean compile

- [ ] **Step 2: Run all hub tests**

Run: `NODE_ENV=test node --experimental-strip-types --test tests/hub/hubFeed.test.ts tests/hub/hubSearch.test.ts tests/hub/hubMarketIntelligence.test.ts tests/hub/hubDiscovery.test.ts tests/hub/hubAssetIntelligence.test.ts tests/hub/hubCollectorIntelligence.test.ts tests/hub/hubRoutes.phase2.test.ts`
Expected: All 32 tests PASS

- [ ] **Step 3: Type-check frontend**

Run: `cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web && npx -w arc-hub tsc --noEmit`
Expected: Clean

- [ ] **Step 4: Verify file count**

Run: `find web/arc-hub -type f | wc -l`
Expected: ~65 files (29 Phase 1 + ~36 Phase 2)

- [ ] **Step 5: Final commit (if any uncommitted changes remain)**

```bash
git add -A web/arc-hub/ src/services/hub*.ts src/routes/hub.ts src/auth/capabilities.ts src/auth/roleMap.ts src/routes/routeMap.ts tests/hub/
git commit -m "feat(hub): complete Phase 2 Intelligence Layer — market, discovery, asset, collector"
```
