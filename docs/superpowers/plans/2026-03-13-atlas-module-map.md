# Atlas Module Map Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Modules" tab to the Platform Atlas page showing 20 backend engines with live activity stats from `request_log`/`request_metrics`.

**Architecture:** Static module config (`moduleConfig.ts`) defines 20 modules with route prefixes. A new backend endpoint aggregates `request_log` stats per prefix. Frontend polls every 30s and renders module cards in a domain-grouped grid. Tab state managed client-side in the atlas page.

**Tech Stack:** Next.js 15, React 19, TypeScript, Fastify, SQLite (better-sqlite3)

**Spec:** `docs/superpowers/specs/2026-03-13-atlas-module-map-design.md`

**Test commands:**
- Backend: `NODE_ENV=test node --test $(find tests -name 'hubModuleStats.test.ts' | sort)`
- Frontend: `cd web && npx vitest run arc-hub/tests`

---

## Chunk 1: Config, Backend, and Frontend

### Task 1: Create module config

**Files:**
- Create: `web/arc-hub/lib/moduleConfig.ts`

- [ ] **Step 1: Create the module config file**

Create `web/arc-hub/lib/moduleConfig.ts`:

```typescript
export interface ModuleDef {
  id: string;
  name: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure';
  routePrefixes: string[];
}

export const MODULES: ModuleDef[] = [
  // Recognition & Analysis
  { id: 'vision-analysis', name: 'Vision Analysis', description: 'OpenAI Vision for style, subject, and composition extraction', domain: 'recognition', routePrefixes: ['/v1/vision', '/v1/asset-analysis'] },
  { id: 'defect-detection', name: 'Defect Detection', description: 'ML banding, color shift, and nozzle clog classification', domain: 'recognition', routePrefixes: ['/v1/defect', '/v1/quality/defect'] },
  { id: 'fingerprint-service', name: 'Fingerprint Service', description: 'Perceptual hash duplicate detection and asset verification', domain: 'recognition', routePrefixes: ['/v1/fingerprint'] },
  { id: 'metadata-extractor', name: 'Metadata Extractor', description: 'Confidence-gated AI metadata population', domain: 'recognition', routePrefixes: ['/v1/metadata'] },
  { id: 'quality-scoring', name: 'Quality Scoring', description: 'Composite scoring across 5 tiers (Museum → Basic)', domain: 'recognition', routePrefixes: ['/v1/quality'] },

  // Production & Rendering
  { id: 'derivative-factory', name: 'Derivative Factory', description: 'Recipe-based derivative generation with trust gates', domain: 'production', routePrefixes: ['/v1/derivatives'] },
  { id: 'print-state-machine', name: 'Print State Machine', description: 'Legal state transitions with audit trail', domain: 'production', routePrefixes: ['/v1/print'] },
  { id: 'stcc-engine', name: 'STCC Engine', description: 'Spectral thermal color calibration', domain: 'production', routePrefixes: ['/v1/efos/stcc', '/v1/efos/calibration'] },
  { id: 'sublimation-pipeline', name: 'Sublimation Pipeline', description: 'Ink-jet production pipeline state machine', domain: 'production', routePrefixes: ['/v1/efos/sublimation'] },
  { id: 'deep-zoom-tiles', name: 'Deep Zoom Tiles', description: 'Gigapixel image pyramid generation', domain: 'production', routePrefixes: ['/v1/deep-zoom', '/v1/tiles'] },
  { id: 'certificate-pdf', name: 'Certificate PDF', description: 'RSA-2048 signed certificates with QR verification', domain: 'production', routePrefixes: ['/v1/certificates'] },

  // Commerce & Rights
  { id: 'fraud-detection', name: 'Fraud Detection', description: 'GAN detection, reverse image search, risk scoring', domain: 'commerce', routePrefixes: ['/v1/fraud'] },
  { id: 'rights-engine', name: 'Rights Engine', description: 'REL policy evaluator with deny-wins ABAC', domain: 'commerce', routePrefixes: ['/v1/rights'] },
  { id: 'order-matching', name: 'Order Matching Engine', description: 'Continuous double auction for fractional shares', domain: 'commerce', routePrefixes: ['/v1/fractional', '/v1/secondary-market'] },
  { id: 'recommendation-engine', name: 'Recommendation Engine', description: 'Collaborative + content-based recommendations', domain: 'commerce', routePrefixes: ['/v1/recommendations', '/v1/discover'] },
  { id: 'passport-service', name: 'Passport Service', description: 'Asset passport issuance and confidence vectors', domain: 'commerce', routePrefixes: ['/v1/passport'] },

  // Intelligence
  { id: 'cortex-ai', name: 'Cortex AI', description: 'Autonomous task engine, 6 agents, knowledge graph', domain: 'intelligence', routePrefixes: ['/v1/cortex'] },
  { id: 'turnaround-prediction', name: 'Turnaround Prediction', description: 'ETA prediction using historical duration analysis', domain: 'intelligence', routePrefixes: ['/v1/turnaround', '/v1/eta'] },
  { id: 'hybrid-search', name: 'Hybrid Search', description: 'Lexical + vector similarity search', domain: 'intelligence', routePrefixes: ['/v1/search', '/v1/hub/search'] },

  // Infrastructure
  { id: 'etl-orchestrator', name: 'ETL Orchestrator', description: 'Job orchestration with retry and deadletter', domain: 'infrastructure', routePrefixes: ['/v1/etl'] },
];

export const MODULE_DOMAIN_LABELS: Record<string, string> = {
  recognition: 'Recognition & Analysis',
  production: 'Production & Rendering',
  commerce: 'Commerce & Rights',
  intelligence: 'Intelligence',
  infrastructure: 'Infrastructure',
};
```

- [ ] **Step 2: Commit**

```bash
git add web/arc-hub/lib/moduleConfig.ts
git commit -m "feat(hub): add module config registry for atlas module map"
```

---

### Task 2: Add backend stats endpoint

**Files:**
- Modify: `src/routes/hub.ts`
- Create: `tests/routes/hubModuleStats.test.ts`

- [ ] **Step 1: Write the test**

Create `tests/routes/hubModuleStats.test.ts`:

```typescript
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

describe('GET /v1/hub/modules/stats', () => {
  let app: ReturnType<typeof Fastify>;
  let db: Database.Database;

  before(async () => {
    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE IF NOT EXISTS request_log (
        log_id TEXT PRIMARY KEY,
        timestamp TEXT NOT NULL,
        method TEXT DEFAULT 'GET',
        path TEXT NOT NULL,
        status_code INTEGER DEFAULT 200,
        response_time_ms REAL DEFAULT 50,
        ip_address TEXT DEFAULT '127.0.0.1',
        actor_id TEXT,
        user_agent TEXT,
        error_code TEXT,
        correlation_id TEXT
      )
    `);

    // Seed: 3 requests to /v1/cortex/chat in last hour, 1 error
    const now = new Date();
    for (let i = 0; i < 3; i++) {
      const ts = new Date(now.getTime() - i * 60000).toISOString();
      db.prepare('INSERT INTO request_log (log_id, timestamp, path, status_code, response_time_ms) VALUES (?, ?, ?, ?, ?)').run(
        randomUUID(), ts, '/v1/cortex/chat', i === 2 ? 500 : 200, 100 + i * 50,
      );
    }
    // Seed: 1 request to /v1/quality/score in last hour
    db.prepare('INSERT INTO request_log (log_id, timestamp, path, status_code, response_time_ms) VALUES (?, ?, ?, ?, ?)').run(
      randomUUID(), now.toISOString(), '/v1/quality/score', 200, 30,
    );
    // Seed: 1 old request (>1hr ago, should not appear)
    db.prepare('INSERT INTO request_log (log_id, timestamp, path, status_code, response_time_ms) VALUES (?, ?, ?, ?, ?)').run(
      randomUUID(), new Date(now.getTime() - 7200000).toISOString(), '/v1/cortex/status', 200, 10,
    );

    app = Fastify();
    app.decorate('db', db);
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { actor_person_id: 'test', caps: ['cap:hub.read'] };
    });

    const hubRoutes = (await import('../../src/routes/hub.js')).default;
    await app.register(hubRoutes, { prefix: '/v1' });
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  it('returns stats for modules with matching routes', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/hub/modules/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.modules);

    // cortex-ai should have 3 requests (path starts with /v1/cortex)
    const cortex = body.modules['cortex-ai'];
    assert.ok(cortex, 'cortex-ai module should exist');
    assert.equal(cortex.requests, 3);
    assert.equal(cortex.errors, 1);
    assert.ok(cortex.avg_latency_ms > 0);
    assert.ok(cortex.last_active);

    // quality-scoring should have 1 request
    const quality = body.modules['quality-scoring'];
    assert.ok(quality, 'quality-scoring module should exist');
    assert.equal(quality.requests, 1);
    assert.equal(quality.errors, 0);
  });

  it('returns 0 counts for modules with no recent activity', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/hub/modules/stats' });
    const body = res.json();
    const fraud = body.modules['fraud-detection'];
    assert.ok(fraud, 'fraud-detection module should exist');
    assert.equal(fraud.requests, 0);
    assert.equal(fraud.errors, 0);
    assert.equal(fraud.avg_latency_ms, 0);
    assert.equal(fraud.last_active, null);
  });
});
```

- [ ] **Step 2: Add the endpoint to hub.ts**

At the end of `src/routes/hub.ts` (before the closing `};`), add:

```typescript
  // ── Module Stats for Atlas Module Map ────────────────────────
  const MODULE_PREFIXES: Record<string, string[]> = {
    'vision-analysis': ['/v1/vision', '/v1/asset-analysis'],
    'defect-detection': ['/v1/defect', '/v1/quality/defect'],
    'fingerprint-service': ['/v1/fingerprint'],
    'metadata-extractor': ['/v1/metadata'],
    'quality-scoring': ['/v1/quality'],
    'derivative-factory': ['/v1/derivatives'],
    'print-state-machine': ['/v1/print'],
    'stcc-engine': ['/v1/efos/stcc', '/v1/efos/calibration'],
    'sublimation-pipeline': ['/v1/efos/sublimation'],
    'deep-zoom-tiles': ['/v1/deep-zoom', '/v1/tiles'],
    'certificate-pdf': ['/v1/certificates'],
    'fraud-detection': ['/v1/fraud'],
    'rights-engine': ['/v1/rights'],
    'order-matching': ['/v1/fractional', '/v1/secondary-market'],
    'recommendation-engine': ['/v1/recommendations', '/v1/discover'],
    'passport-service': ['/v1/passport'],
    'cortex-ai': ['/v1/cortex'],
    'turnaround-prediction': ['/v1/turnaround', '/v1/eta'],
    'hybrid-search': ['/v1/search', '/v1/hub/search'],
    'etl-orchestrator': ['/v1/etl'],
  };

  fastify.get('/hub/modules/stats', async (_request, reply) => {
    const since = new Date(Date.now() - 3600_000).toISOString();
    const rows: any[] = db.prepare(`
      SELECT path, COUNT(*) as cnt,
             SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as errs,
             AVG(response_time_ms) as avg_ms,
             MAX(timestamp) as last_ts
      FROM request_log
      WHERE timestamp >= ?
      GROUP BY path
    `).all(since);

    const modules: Record<string, { requests: number; errors: number; avg_latency_ms: number; last_active: string | null }> = {};

    for (const [moduleId, prefixes] of Object.entries(MODULE_PREFIXES)) {
      let requests = 0, errors = 0, totalMs = 0, totalForAvg = 0;
      let lastActive: string | null = null;

      for (const row of rows) {
        if (prefixes.some(p => row.path.startsWith(p))) {
          requests += row.cnt;
          errors += row.errs;
          totalMs += row.avg_ms * row.cnt;
          totalForAvg += row.cnt;
          if (!lastActive || row.last_ts > lastActive) lastActive = row.last_ts;
        }
      }

      modules[moduleId] = {
        requests,
        errors,
        avg_latency_ms: totalForAvg > 0 ? Math.round(totalMs / totalForAvg) : 0,
        last_active: lastActive,
      };
    }

    return reply.send({ ok: true, modules });
  });
```

- [ ] **Step 3: Run the test**

Run: `NODE_ENV=test node --test tests/routes/hubModuleStats.test.ts`
Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add src/routes/hub.ts tests/routes/hubModuleStats.test.ts
git commit -m "feat(hub): add GET /hub/modules/stats endpoint for atlas module map"
```

---

### Task 3: Create `useModuleStats` hook

**Files:**
- Create: `web/arc-hub/hooks/useModuleStats.ts`

- [ ] **Step 1: Create the hook**

Create `web/arc-hub/hooks/useModuleStats.ts`:

```typescript
'use client';

import { useState, useEffect } from 'react';
import { MODULES, type ModuleDef } from '../lib/moduleConfig';

export interface ModuleStats {
  requests: number;
  errors: number;
  avg_latency_ms: number;
  last_active: string | null;
}

export interface ModuleStatus extends ModuleDef {
  stats: ModuleStats;
  status: 'active' | 'idle';
}

const EMPTY_STATS: ModuleStats = { requests: 0, errors: 0, avg_latency_ms: 0, last_active: null };

export function useModuleStats(): { modules: ModuleStatus[]; isLoading: boolean } {
  const [statsMap, setStatsMap] = useState<Record<string, ModuleStats>>({});
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fetchStats() {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
        const token = typeof window !== 'undefined' ? localStorage.getItem('arc_access_token') : null;
        const res = await fetch(`${apiUrl}/v1/hub/modules/stats`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) throw new Error(`${res.status}`);
        const data = await res.json();
        if (!cancelled && data.ok) {
          setStatsMap(data.modules);
        }
      } catch {
        // Silent fail — cards show 0 stats
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    fetchStats();
    const id = setInterval(fetchStats, 30_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  const modules: ModuleStatus[] = MODULES.map((m) => ({
    ...m,
    stats: statsMap[m.id] ?? EMPTY_STATS,
    status: (statsMap[m.id]?.requests ?? 0) > 0 ? 'active' : 'idle',
  }));

  return { modules, isLoading };
}
```

- [ ] **Step 2: Commit**

```bash
git add web/arc-hub/hooks/useModuleStats.ts
git commit -m "feat(hub): add useModuleStats polling hook"
```

---

### Task 4: Create ModuleCard component

**Files:**
- Create: `web/arc-hub/components/ModuleCard.tsx`

- [ ] **Step 1: Create the component**

Create `web/arc-hub/components/ModuleCard.tsx`:

```typescript
'use client';

import type { ModuleStatus } from '../hooks/useModuleStats';

const STATUS_COLORS = {
  active: 'bg-arc-success',
  idle: 'bg-arc-text-3',
};

function relativeTime(iso: string | null): string {
  if (!iso) return '—';
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  return `${Math.round(diff / 3600)}h ago`;
}

export function ModuleCard({ module }: { module: ModuleStatus }) {
  const { stats } = module;

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5 hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-card-hover)] transition-all">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-arc-text-1">{module.name}</h3>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${STATUS_COLORS[module.status]}`} />
          <span className="text-[10px] text-arc-text-3">{module.status}</span>
        </div>
      </div>
      <p className="text-xs text-arc-text-3 leading-relaxed mb-4">{module.description}</p>
      <div className="grid grid-cols-4 gap-2">
        <div>
          <div className="text-[10px] text-arc-text-3">Requests</div>
          <div className="text-sm font-mono text-arc-text-1">{stats.requests}</div>
        </div>
        <div>
          <div className="text-[10px] text-arc-text-3">Errors</div>
          <div className={`text-sm font-mono ${stats.errors > 0 ? 'text-arc-danger' : 'text-arc-text-1'}`}>{stats.errors}</div>
        </div>
        <div>
          <div className="text-[10px] text-arc-text-3">Latency</div>
          <div className="text-sm font-mono text-arc-text-1">{stats.avg_latency_ms}ms</div>
        </div>
        <div>
          <div className="text-[10px] text-arc-text-3">Last Active</div>
          <div className="text-sm font-mono text-arc-text-1">{relativeTime(stats.last_active)}</div>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/arc-hub/components/ModuleCard.tsx
git commit -m "feat(hub): add ModuleCard component with live stats"
```

---

### Task 5: Create ModuleMap component

**Files:**
- Create: `web/arc-hub/components/ModuleMap.tsx`

- [ ] **Step 1: Create the component**

Create `web/arc-hub/components/ModuleMap.tsx`:

```typescript
'use client';

import { useModuleStats } from '../hooks/useModuleStats';
import { ModuleCard } from './ModuleCard';
import { MODULE_DOMAIN_LABELS } from '../lib/moduleConfig';

export function ModuleMap() {
  const { modules, isLoading } = useModuleStats();
  const grouped = modules.reduce<Record<string, typeof modules>>((acc, m) => {
    (acc[m.domain] ??= []).push(m);
    return acc;
  }, {});
  const activeCount = modules.filter((m) => m.status === 'active').length;

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-arc-success" />
          <span className="text-sm text-arc-text-2">{activeCount}/{modules.length} modules active</span>
        </div>
        {isLoading && <span className="text-xs text-arc-text-3 animate-pulse">Loading stats...</span>}
      </div>
      {Object.entries(grouped).map(([domain, domainModules]) => (
        <div key={domain}>
          <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">{MODULE_DOMAIN_LABELS[domain] ?? domain}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {domainModules.map((m) => <ModuleCard key={m.id} module={m} />)}
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add web/arc-hub/components/ModuleMap.tsx
git commit -m "feat(hub): add ModuleMap grid component"
```

---

### Task 6: Add tabs to the Atlas page

**Files:**
- Modify: `web/arc-hub/app/atlas/page.tsx`

- [ ] **Step 1: Convert to client component with tab state**

Replace the entire contents of `web/arc-hub/app/atlas/page.tsx`:

```typescript
'use client';

import { useState } from 'react';
import { PlatformAtlas } from '../../components/PlatformAtlas';
import { ModuleMap } from '../../components/ModuleMap';

type Tab = 'portals' | 'modules';

export default function AtlasPage() {
  const [tab, setTab] = useState<Tab>('portals');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Platform Atlas</h1>
        <p className="text-sm text-arc-text-3 mt-1">
          {tab === 'portals'
            ? 'Interactive map of the ARC infrastructure — every portal, its status, and a direct link.'
            : 'Backend engines and specialized services — live activity stats updated every 30 seconds.'}
        </p>
      </div>

      {/* Tab buttons */}
      <div className="flex gap-1 border-b border-arc-border-1 pb-px">
        <button
          onClick={() => setTab('portals')}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
            tab === 'portals'
              ? 'bg-arc-gold-dim text-arc-gold-1 border-b-2 border-arc-gold-1'
              : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1'
          }`}
        >
          Portals
        </button>
        <button
          onClick={() => setTab('modules')}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
            tab === 'modules'
              ? 'bg-arc-gold-dim text-arc-gold-1 border-b-2 border-arc-gold-1'
              : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1'
          }`}
        >
          Modules
        </button>
      </div>

      {/* Tab content */}
      {tab === 'portals' ? <PlatformAtlas /> : <ModuleMap />}
    </div>
  );
}
```

- [ ] **Step 2: Verify the build compiles**

Run: `cd web/arc-hub && npx next build 2>&1 | tail -10`
Expected: Build succeeds

- [ ] **Step 3: Commit**

```bash
git add web/arc-hub/app/atlas/page.tsx
git commit -m "feat(hub): add Portals/Modules tabs to Platform Atlas page"
```

---

### Task 7: Final verification

- [ ] **Step 1: Run backend test**

Run: `NODE_ENV=test node --test tests/routes/hubModuleStats.test.ts`
Expected: All tests PASS

- [ ] **Step 2: Run frontend build**

Run: `cd web/arc-hub && npx next build 2>&1 | tail -10`
Expected: Build succeeds

- [ ] **Step 3: Visual smoke test**

Open `http://localhost:3050/atlas` in browser:
1. Verify "Portals" tab shows the existing portal grid
2. Click "Modules" tab — verify 20 module cards in 5 domain groups
3. Verify stats update (requests, errors, latency, last active)
4. Verify active modules show green dot, idle show gray
5. Switch back to "Portals" — verify it still works
