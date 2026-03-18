# Platform Atlas — Module Map Tab Design Spec

**Date:** 2026-03-13
**Scope:** Add a "Modules" tab to the Platform Atlas page showing backend engines/services with live activity stats
**Status:** Draft

---

## Overview

Add a second tab to the existing Platform Atlas page (`/atlas`). The "Portals" tab shows the 18 frontend portals (existing). The new "Modules" tab shows 20 backend engines and specialized services with live activity stats (requests/hour, errors, latency, last activity).

---

## Tab Component

Two tab buttons at the top of the atlas page, above the existing content:

```
[ Portals ]  [ Modules ]
```

- Client-side tab state (no URL change)
- Default tab: "Portals" (preserves current behavior)
- Tab buttons use the existing ARC design tokens: active = `bg-arc-gold-dim text-arc-gold-1`, inactive = `text-arc-text-2 hover:bg-arc-bg-3`
- Switching tabs is instant (both views are rendered, hidden via CSS)

---

## Module Registry

A static config file (`lib/moduleConfig.ts`) defines the 20 modules, similar to `atlasConfig.ts` for portals:

```typescript
interface ModuleDef {
  id: string;
  name: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure';
  icon: string;       // emoji or icon name
  routePrefix: string; // for matching request logs (e.g. '/v1/quality')
}
```

**Domain groups (5):**

| Domain | Label | Modules |
|--------|-------|---------|
| `recognition` | Recognition & Analysis | Vision Analysis, Defect Detection, Fingerprint Service, Metadata Extractor, Quality Scoring |
| `production` | Production & Rendering | Derivative Factory, Print Order State Machine, STCC Engine, Sublimation Pipeline, Deep Zoom Tiles, Certificate PDF |
| `commerce` | Commerce & Rights | Fraud Detection, Rights Engine, Order Matching Engine, Recommendation Engine, Passport Service |
| `intelligence` | Intelligence | Cortex AI, Turnaround Prediction, Hybrid Search |
| `infrastructure` | Infrastructure | ETL Orchestrator |

---

## Module Card

Each module card shows:

1. **Header row:** Icon + Module name + status dot (green/gray)
2. **Description:** One-line description
3. **Stats row (4 metrics):**
   - Requests (last hour)
   - Errors (last hour)
   - Avg latency (ms)
   - Last active (relative time, e.g. "3m ago")

Card styling matches `PortalCard.tsx` — dark background, gold border on hover, same dimensions and grid layout.

**Status dot logic:**
- Green: at least 1 request in the last hour
- Gray: no requests in the last hour

---

## Backend Endpoint

### `GET /v1/hub/modules/stats`

Returns live stats for all modules by aggregating the existing `request_log_hourly` table.

**Response:**
```json
{
  "ok": true,
  "modules": {
    "vision-analysis": {
      "requests": 42,
      "errors": 1,
      "avg_latency_ms": 230,
      "last_active": "2026-03-13T21:45:00Z"
    },
    "quality-scoring": {
      "requests": 156,
      "errors": 0,
      "avg_latency_ms": 45,
      "last_active": "2026-03-13T21:58:00Z"
    }
  }
}
```

**Implementation:** The route queries the `request_log_hourly` table (already exists, populated by the request logger's hourly rollup). Each module's `routePrefix` is matched against the logged routes using `LIKE` to aggregate counts. The query is a single pass over the last hour's rollup rows.

```sql
SELECT
  route,
  SUM(count) as requests,
  SUM(error_count) as errors,
  AVG(avg_latency_ms) as avg_latency_ms,
  MAX(hour_bucket) as last_active
FROM request_log_hourly
WHERE hour_bucket >= datetime('now', '-1 hour')
GROUP BY route
```

The route handler maps these SQL results to module IDs using the `routePrefix` matching from the module config (duplicated server-side as a simple prefix→id map).

**Polling:** The frontend polls this endpoint every 30 seconds (same pattern as `useAtlas` for portal health).

---

## Files

### New Files (4)

| File | Purpose |
|------|---------|
| `web/arc-hub/lib/moduleConfig.ts` | Module registry (20 entries + domain labels) |
| `web/arc-hub/components/ModuleMap.tsx` | Module grid component (mirrors `PlatformAtlas.tsx`) |
| `web/arc-hub/components/ModuleCard.tsx` | Individual module card (mirrors `PortalCard.tsx`) |
| `web/arc-hub/hooks/useModuleStats.ts` | Polling hook for `/v1/hub/modules/stats` |

### Modified Files (2)

| File | Change |
|------|--------|
| `web/arc-hub/app/atlas/page.tsx` | Add tab state + tab buttons + render both views |
| `src/routes/hub.ts` | Add `GET /v1/hub/modules/stats` endpoint |

---

## Route Prefix Mapping

Each module maps to one or more route prefixes for stats aggregation:

| Module ID | Route Prefixes |
|-----------|---------------|
| `vision-analysis` | `/v1/vision`, `/v1/asset-analysis` |
| `defect-detection` | `/v1/defect`, `/v1/quality/defect` |
| `fingerprint-service` | `/v1/fingerprint` |
| `metadata-extractor` | `/v1/metadata` |
| `quality-scoring` | `/v1/quality` |
| `derivative-factory` | `/v1/derivatives` |
| `print-state-machine` | `/v1/print` |
| `stcc-engine` | `/v1/efos/stcc`, `/v1/efos/calibration` |
| `sublimation-pipeline` | `/v1/efos/sublimation` |
| `deep-zoom-tiles` | `/v1/deep-zoom`, `/v1/tiles` |
| `certificate-pdf` | `/v1/certificates` |
| `fraud-detection` | `/v1/fraud` |
| `rights-engine` | `/v1/rights` |
| `order-matching` | `/v1/fractional`, `/v1/secondary-market` |
| `recommendation-engine` | `/v1/recommendations`, `/v1/discover` |
| `passport-service` | `/v1/passport` |
| `cortex-ai` | `/v1/cortex` |
| `turnaround-prediction` | `/v1/turnaround`, `/v1/eta` |
| `hybrid-search` | `/v1/search`, `/v1/hub/search` |
| `etl-orchestrator` | `/v1/etl` |

**Note:** These prefixes will be validated against the actual route map during implementation. Some modules may not have dedicated route prefixes (e.g., they're invoked internally by other services). For these, the stats will show 0 requests, which is accurate — they're backend-only engines.

---

## What We're NOT Building

- No click-through to module details (future enhancement)
- No module dependency graph or relationship visualization
- No log streaming or real-time request viewer
- No module health checks beyond request-based activity
- No changes to `cortex-lab` or other portals
- No module configuration or management UI

---

## Testing Strategy

**Backend:**
- Unit test: `/v1/hub/modules/stats` returns valid JSON with expected shape
- Unit test: empty `request_log_hourly` returns all modules with 0 counts

**Frontend:**
- Unit test: `moduleConfig.ts` has 20 entries, all with valid domains
- Unit test: tab switching renders correct content
- Visual: confirm module cards show stats and status dots
- Visual: confirm domain grouping matches the spec
