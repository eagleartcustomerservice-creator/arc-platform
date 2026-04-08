# EF Control Portal — Design Spec
**Date:** 2026-04-08
**Status:** Approved

## Problem

The Enterprise Fleet system (DBMS, process chains, fleet dispatch, KB, roles, compliance, integrity) runs entirely in a Python process with no visual surface. The only exposed APIs are inference and fleet dispatch via the sidecar at `:8080`. Everything else — DBMS state, chain activity, role assignments, KB contents, hash integrity, compliance records — is invisible. There is no way to audit, observe, or understand how the system is being used.

The ARC platform is currently entirely arc-core interface dominant (Cortex AI, artist portal, marketplace, etc.). Enterprise Fleet needs its own dedicated UI.

## Decision Summary

| Question | Decision |
|---|---|
| Where does it live? | Dedicated portal — `web/ef-control/`, port 3970 |
| Relationship to Cortex? | Separate. Cortex = public-facing AI chat + Personal AI. EF Control = private ops layer. |
| Phase 1 scope? | Read-only observability — all 8 system sections |
| Data source? | Extend EF sidecar (:8080) with `/management/*` endpoints |
| Phase 2 scope? | Dispatch controls, DBMS state triggers, KB write — not in this spec |

## Architecture

### 1. EF Sidecar Extension (Python — `system/sidecar/`)

New file: `system/sidecar/management_endpoint.py`
Mounted on the existing sidecar FastAPI app at port 8080.

**Process boundary note:** DBMS state (`healthy/flagged/degraded/locked`) lives in-memory inside `main.py`'s process. The sidecar is a separate process and cannot share that memory. To bridge this, `main.py` writes a small `runtime/status.json` file on every DBMS cycle. The management endpoint reads that file. All other data (KB chains, hash registry, compliance records, constitution, roles) is already on disk and can be read directly.

**Endpoints (all GET, all read-only):**

| Endpoint | Data source | Returns |
|---|---|---|
| `GET /management/status` | `runtime/status.json` (written by main.py each cycle) | DBMS state, anomaly count, cycle count, last cycle timestamp |
| `GET /management/chains` | `kb/process_chains/*.json` directory listing | Chain names + active status |
| `GET /management/roles` | `roles/` module imports | T1/T2/T3 assignments |
| `GET /management/kb` | `kb/process_chains/` + `kb/vectors/` directory | Chain list + vector store summary |
| `GET /management/integrity` | `dbms/hash_registry.json` + constitution hash | Per-file hash entries + verified status |
| `GET /management/compliance` | `compliance/records/` directory | Recent log entries, newest first |
| `GET /management/dispatch` | `compliance/records/` filtered by dispatch type | Job history |

All endpoints return JSON. No auth in phase 1 (internal-only, same LAN as sidecar).

The sidecar's existing `server.py` registers the new router alongside `inference_router` and `fleet_router`.

**main.py change:** After each DBMS cycle, write `runtime/status.json` with `{ state, anomaly_count, cycle_count, last_cycle }`. One new file write per cycle — no structural change to the loop.

### 2. EF Control Portal (Next.js — `web/ef-control/`)

Standalone Next.js 15 app. Added to `npm run dev:all` at port 3970.

**Structure:**
```
web/ef-control/
  app/
    layout.tsx          — shell: sidebar + topbar
    page.tsx            — redirects to /status
    status/page.tsx     — DBMS State (stat cards)
    chains/page.tsx     — Process Chains panel
    sidecar/page.tsx    — Sidecar Health panel
    dispatch/page.tsx   — Dispatch Jobs panel
    roles/page.tsx      — Role Chain panel
    compliance/page.tsx — Compliance Records panel
    kb/page.tsx         — Knowledge Base browser
    integrity/page.tsx  — Integrity panel
  components/
    Sidebar.tsx         — nav with 8 items grouped System/Fleet/Knowledge
    Topbar.tsx          — breadcrumb + polling indicator + timestamps
    HealthPulse.tsx     — animated dot + DBMS state label in sidebar header
    StatCard.tsx        — reusable stat card (label / value / sub)
    Panel.tsx           — reusable panel wrapper (header + body)
  lib/
    ef-api.ts           — typed fetch client, base URL http://localhost:8080
    usePolling.ts       — hook: polls an endpoint on interval (default 5s)
  next.config.ts
  package.json
  tsconfig.json
```

**Data flow:**
- `usePolling(endpoint, interval)` fetches on mount and on interval, returns `{ data, loading, error }`
- Each page imports `usePolling` and the relevant EF API function from `lib/ef-api.ts`
- No global state store — each panel manages its own fetch lifecycle
- 5 second default poll interval, configurable per panel

**Design language:**
- Dark background: `#0a0b0f` shell, `#0d0e14` panels
- Border color: `#1e2130`
- Monospace font throughout
- DBMS healthy = green (`#4ade80`), flagged = yellow (`#facc15`), degraded = orange, locked = red
- Matches ARC's existing dark aesthetic without importing shared components (self-contained portal)

**Navigation sidebar (8 items, 3 groups):**
- **System:** DBMS State, Process Chains, Sidecar Health
- **Fleet:** Dispatch Jobs, Role Chain, Compliance
- **Knowledge:** Knowledge Base, Integrity

**Polling indicator:** Topbar shows "polling 5s" with a last-updated timestamp so the operator always knows data freshness.

### 3. `npm run dev:all` Integration

Add `ef-control` to the existing `dev:all` script in `web/package.json` at port 3970.

## What Does Not Change

- **Cortex AI** (`web/cortex/`, port 3960) — untouched. Personal AI popup, canvas, chat all remain exactly as-is.
- **Personal AI API** (`:8000`) — no changes. Cortex continues to talk to it directly.
- **EF sidecar inference + dispatch** — existing endpoints untouched. Management endpoints are additive.
- **EF main process** (`python3 main.py`) — no changes. Sidecar reads from the same modules.

## Phase 2 (Out of Scope for This Spec)

- Fleet dispatch trigger form (POST /fleet/dispatch from the portal)
- DBMS state transition controls
- KB write / vector upload
- Compliance record detail view with full payload
- Auth/access control for the management endpoints

## Success Criteria (Phase 1)

- EF Control Portal loads at `http://localhost:3970`
- All 8 panels display live data polled from the sidecar
- DBMS state, 3 process chains, T1/T2/T3 roles, 4 hash registry files, KB chain list all visible
- Polling indicator shows data freshness
- Portal runs alongside arc-core with a single `npm run dev:all`
- Sidecar management endpoints return structured JSON without breaking existing inference/dispatch endpoints
