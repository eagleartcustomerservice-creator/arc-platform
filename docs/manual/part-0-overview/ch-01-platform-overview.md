---
chapter: 01
title: "Platform Overview"
part: "0 — Overview"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 01 — Platform Overview

**Part:** 0 — Overview | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

ARC is an integrated creative-technology platform built for professional artists, print operators, collectors, licensing managers, and the organizations that work with high-value creative assets. It combines four major subsystems into a unified backend and portal ecosystem:

- **Cortex** — An AI orchestration constellation with autonomous agents, tool catalogs, memory, and multi-agent coordination. Operators interact with the platform through the Cortex shell; the AI observes system events and can act on the platform's behalf.

- **EAGLE + EFOS** — A production-grade print pipeline with a deterministic raster image processor (EFOS RIP), per-channel color screening, ICC color management (LCMS2), 8-gate policy enforcement, and blockchain attestation of print runs.

- **Chroma** — A GPU-accelerated image editing and studio management suite with 47 WebGL shaders, a real-time adjustment pipeline, and a capture session workflow for CHROMA studio operators and artists.

- **Trust + Rights** — A comprehensive provenance chain covering digital fingerprinting, AIx authenticity scoring, Merkle accumulation, sealed color transforms, blockchain-backed asset passports, licensing deal rooms, and an immutable rights ledger.

These subsystems are supported by a marketplace, collector portal, developer API, and a full administration layer, all built on a single Fastify 5 backend with SQLite and a suite of Next.js 15 portals.

---

## 2. Who Uses It

| Role | Primary Portals | Key Needs |
|------|----------------|-----------|
| **Operator** | Cortex (3960), Eagle Portal (3700), Chroma (3500) | AI-assisted workflow management, print job oversight, studio scheduling |
| **Administrator** | Admin Console (3600), Cortex Dashboard (3950) | Platform configuration, user management, security, monitoring |
| **Artist / Creator** | Artist Portal (3200), Chroma Artist Portal (3510) | Asset uploads, certification, rights management |
| **Collector / Buyer** | Marketplace (3100), Public Portal (3400) | Browsing, purchasing, managing holdings |
| **Print Technician** | Eagle Customer (3800), Eagle Portal (3700) | Print ordering, job tracking, calibration |
| **Licensing Manager** | Licensing Portal (4200), Arc Exchange (4400) | License negotiations, deal rooms, contract signing |
| **Developer** | Developer Portal (4100) | API key management, webhook setup, API reference |
| **New Team Member** | Cortex (3960), this Manual | Platform orientation, architecture understanding |

All roles except unauthenticated public browsing require a JWT issued by the `/v1/auth/login` endpoint. Capabilities determine what each authenticated actor can do — see Chapter 3 (Auth & Permissions) for the full capability reference.

---

## 3. Architecture

### System Layers

```
┌─────────────────────────────────────────────────────────────┐
│                    Browser / Client                         │
│   22 Next.js Portals  ·  React 19  ·  Tailwind CSS          │
│   Ports 3050–4500                                           │
└────────────────────────┬────────────────────────────────────┘
                         │ HTTP/REST + SSE
┌────────────────────────▼────────────────────────────────────┐
│                  Fastify 5 Backend                          │
│   Port 3000  ·  TypeScript  ·  80+ route groups             │
│   JWT + CBAC (160+ capabilities)                            │
│   OpenTelemetry tracing  ·  Prometheus metrics              │
└──────────┬──────────────────────────────────┬───────────────┘
           │                                  │
┌──────────▼──────────┐          ┌────────────▼──────────────┐
│   SQLite (WAL)      │          │   Object Storage (S3)     │
│   445+ migrations   │          │   Media, archives,        │
│   Litestream → S3   │          │   derivatives, audit      │
└─────────────────────┘          └───────────────────────────┘
```

### Backend Services

The Fastify server boots approximately 35 services at startup, all decorated onto the Fastify instance and available to every route handler. Key service groups:

**AI & Cortex**
- `aiChatService` — LLM-backed assistant with tool calling
- `cortexRuntimeService` — AI command catalog, policy gates, and execution receipts
- `toolRegistry` — Typed AI-operable tool layer with capability enforcement and execution logging
- `eventBus` — System-wide pub/sub observed by Cortex agents

**Print & Production**
- `eaglePrintOrchestrator` — Print job lifecycle management
- `eagleEfosConfigService` — EFOS determinism and configuration versioning
- `eagleCustomerPortalService` — Self-serve and commercial print lanes

**Trust & Provenance**
- `arcTrustGateService` — Provenance chain assignment and verification
- `assetPassportService` — Master asset metadata and provenance records
- `arcDerivativeFactory` — Derivative scheduling and governance
- `arcRightsLedgerService` — Rights tracking and entitlement management
- `arcLicensingDealRoomService` — License negotiation workflows
- `contractManagementService` — Smart contract tracking
- `contractSignaturesService` — E-signature orchestration

**Data & Analytics**
- `dataLakeWriter` — Streaming event writes to the analytics store
- `dataLakeQuery` — DuckDB-backed analytics queries
- `requestLogger` — Buffered HTTP request/response logging with hourly rollup

**Security & Compliance**
- `ipBlocklistService` — IP-range enforcement
- `tokenBlacklistService` — JWT revocation by JTI
- `adminAuditLog` — SOC2-compliant action log with S3 WORM export
- `adminSessionManager` — Admin session timeout and concurrency control

### Frontend Portals

All 22 portals are Next.js 15 applications in the `web/` monorepo, built as npm workspaces and deployed as independent containers behind the Kubernetes Ingress. Each portal communicates with the backend exclusively via the REST API.

| Portal | Port | Audience |
|--------|------|----------|
| Cortex | 3960 | Operators — primary daily interface |
| Cortex Dashboard | 3950 | Operators — AI observability |
| Cortex Lab | 3965 | Operators — experimental AI features |
| Arc Hub | 3050 | Operators — ecosystem dashboard |
| Arc Community | 3055 | Community features |
| Marketplace | 3100 | Buyers — storefront and checkout |
| Artist Portal | 3200 | Artists — asset and rights management |
| Arc Portal | 3300 | Creators — multi-tool suite |
| Public Portal | 3400 | Unauthenticated browsing |
| Chroma | 3900 | GPU image editor |
| Chroma Portal | 3500 | Studio operators |
| Chroma Artist Portal | 3510 | Capture operators |
| Eagle Portal | 3700 | Print production management |
| Eagle Customer | 3800 | Self-serve print ordering |
| Eagle Merch | 3850 | Print merchandise |
| Eagle Public | 4000 | Public print portal |
| Admin Console | 3600 | Platform administration |
| Licensing Portal | 4200 | Digital rights and licensing |
| Developer Portal | 4100 | API and webhook management |
| Gallery Exchange | 4300 | B2B asset trading |
| Arc Exchange | 4400 | P2P trading |
| Docs | 4500 | This manual |

### Key Data Flows

**Asset creation path:**
1. Artist uploads file via Artist Portal → `media` route stores it in S3
2. Capture session created → `captureSession` service links file to session
3. Operator certifies via Chroma → optical certification locks quality metrics
4. Master asset created → `masterAssets` route, fingerprint computed
5. Token minted → blockchain queue → Polygon Amoy attestation
6. Asset passport sealed → Merkle accumulation, color transform locked

**Print order path:**
1. Buyer places order via Marketplace or Eagle Customer portal
2. Order enters `printFulfillmentQueue` → Eagle Print Orchestrator picks up
3. EFOS RIP processes the image (ICC color transform, per-channel screening)
4. Physical print job dispatched to provider facility
5. Blockchain attestation records the print run hash

---

## 4. Interface Walkthrough

### Cortex Shell (Port 3960)

The primary operator interface. A full-screen canvas shows an animated brain visualization surrounded by a rotating Saturn ring, with the Constellation of portal nodes orbiting it. The topbar shows **ARC CORTEX**, a live digital clock with calendar popup, and a connection status indicator. Double-clicking the background canvas toggles the Chat with Cortex panel.

The Constellation groups portals into five color-coded clusters:
- **Community** (amber) — Marketplace, Creator Portal, ARC Community
- **Production** (orange) — Eagle portals and EFOS pipeline
- **Creative** (cyan) — Chroma portals and Color Engine
- **Governance** (emerald) — Trust, Licensing, Developer, Exchange
- **Cortex** (violet) — The AI shell itself

Click any node to navigate to that portal. Hover for the portal name. Dragging a node opens a floating preview sub-window (up to 4 open simultaneously).

### Admin Console (Port 3600)

Platform administration: user and role management, capability assignment, IP whitelist, session monitoring, audit log review, ETL control, and system diagnostics.

### Cortex Dashboard (Port 3950)

AI observability: agent activity, tool execution logs, policy gate outcomes, memory store, and Cortex runtime health.

### Artist Portal (Port 3200)

Creator-facing asset management: file upload, certification request, metadata editing, rights configuration, edition management, and revenue tracking.

### Marketplace (Port 3100)

Buyer storefront: asset browsing, cart, checkout, order history, and collector dashboard (wishlists, holdings, holder rewards).

### Eagle Portal (Port 3700)

Print production management: job queue, calibration schedules, EFOS configuration, provider facility management, and production analytics.

### Developer Portal (Port 4100)

API key management, webhook subscription management, rate limit status, and developer documentation.

---

## 5. Key Workflows

### Workflow 1 — Operator Daily Start

1. Open the Cortex portal at the configured URL (development: `http://localhost:3960`)
2. Log in with operator credentials
3. Observe the Constellation — hover portal nodes to see which are active
4. Open the Chat panel and ask Cortex for a status summary: "What needs attention today?"
5. Navigate to any flagged portals from the Constellation or via direct URL

### Workflow 2 — Starting the Full Local Development Stack

```bash
# From repo root — starts backend + all portals
npm run dev:all

# Backend only (port 3000)
npm run dev:api

# Individual portal (example: Cortex)
cd web && npm run dev:cortex
```

Wait for `Server listening on http://localhost:3000` before opening any portal.

### Workflow 3 — Running the Test Suite

```bash
# All tests (backend + EFOS)
npm run test:all

# Backend tests only
NODE_ENV=test node --test $(find tests -name '*.test.ts' | sort)

# Frontend tests (Vitest, from web/)
cd web && npm test

# Financial / ledger tests only
npm run test:financial
```

### Workflow 4 — Applying a New Database Migration

Migrations run automatically on server startup in development. For production:

1. Add a new file to `db/migrations/` following the sequential numbering convention (e.g., `446_my_change.sql`)
2. The CI migration safety gate validates the SQL before merge (rejects unsafe patterns like DROP TABLE or NOT NULL without a default)
3. Deploy — the server applies all pending migrations on startup

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `PORT` | `.env` / K8s ConfigMap | `3000` | Fastify backend port |
| `JWT_SECRET` | `.env` / K8s Secret | — | JWT signing secret (required in all environments) |
| `DATABASE_PATH` | `.env` | `./arc.db` | SQLite database file path |
| `DATA_LAKE_ROOT` | `.env` | `./data-lake` | Analytics event store directory |
| `OPENAI_API_KEY` | `.env` / K8s Secret | — | Required for AI chat and vision analysis |
| `SENTRY_DSN` | `.env` | — | Optional — enables Sentry error tracking |
| `STRIPE_SECRET_KEY` | `.env` / K8s Secret | — | Stripe payment processing |
| `S3_BUCKET` / `S3_REGION` | `.env` / K8s Secret | — | Object storage for media, backups, and WORM audit export |
| `SMTP_HOST` / `SMTP_PORT` | `.env` | — | Email service configuration |
| `NODE_ENV` | Environment | `development` | `development` \| `test` \| `production` |
| `CORS_ORIGIN` | `.env` | `*` (dev) | Allowed origins for the API server |

Portal ports are fixed per workspace in their `dev` and `start` scripts. In production, all traffic enters through the Kubernetes Ingress and is routed by hostname/path to the appropriate portal container.

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `401 Unauthorized` | Missing or expired JWT | Re-authenticate via `POST /v1/auth/login` |
| `403 Forbidden` | JWT valid but actor lacks required capability | Check role and capability assignment in Admin Console |
| `429 Too Many Requests` | Rate limit exceeded | Wait for the `X-RateLimit-Reset` timestamp; reduce request frequency |
| `500 SQLITE_ERROR` | Database constraint violation or schema mismatch | Check server logs for the specific SQL error; a new migration may be needed |
| Portal shows blank page | Next.js dev server not started, or build cache stale | Run `npm run dev:all`; or clear cache: `rm -rf web/<portal>/.next` |
| `ECONNREFUSED :3000` | Fastify API not running | Run `npm run dev:api` and wait for the listening message |
| Migration drift warning in CI | New migration file without a safety review | Ensure migration is non-destructive; the CI gate blocks merge if unsafe patterns are detected |
| `Cannot find module 'marked'` | Build script dependency not installed | Run `cd web && npm install` from repo root |

---

## 8. Troubleshooting

**Problem:** Cortex portal shows "Offline" in the topbar connection indicator
**Check:** Is the Fastify backend running? Run `curl http://localhost:3000/health`
**Fix:** Start the backend with `npm run dev:api`. If it crashes immediately, a required environment variable (usually `JWT_SECRET`) is likely missing from `.env`.

---

**Problem:** AI chat returns no response or hangs after sending a message
**Check:** Is `OPENAI_API_KEY` set in `.env`? Check server logs for errors from `aiChatService`
**Fix:** Set the API key and restart the backend. Confirm the key is valid by testing it directly against the OpenAI API.

---

**Problem:** Login succeeds but the portal immediately redirects back to `/login`
**Check:** Is `JWT_SECRET` set? Is the JWT cookie domain matching the portal origin?
**Fix:** Verify `.env` has a non-empty `JWT_SECRET`. In development all portals and the API must run on `localhost` with no port mismatch in cookie domain settings.

---

**Problem:** A portal page shows a blank white screen with no visible error
**Check:** Open browser devtools → Console. Look for a Next.js hydration error or a `fetch` failure
**Fix:** If hydration error, clear the Next.js cache (`rm -rf web/<portal>/.next`) and restart the dev server. If a fetch failure, confirm the API backend is running.

---

**Problem:** Database won't start / migrations fail
**Check:** Is there a stale WAL lock (`arc.db-wal`, `arc.db-shm`) from a previous crash?
**Fix:** Stop all processes that access the database and restart. If the WAL file is corrupt, restore from the latest Litestream backup in S3.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **ARC** | The platform name. Also used as shorthand for the provenance and trust subsystem (ARC Trust Gate, ARC Rights Ledger). |
| **Cortex** | The AI orchestration shell and primary operator interface. Hosts autonomous agents, a tool registry, and the Constellation visualization. |
| **Constellation** | The interactive node map in the Cortex portal showing all platform portals grouped into five clusters (Community, Production, Creative, Governance, Cortex). |
| **EAGLE** | The print production subsystem. Eagle Portal manages production jobs; Eagle Customer is self-serve print ordering. |
| **EFOS RIP** | Eagle Fulfillment Operating System Raster Image Processor — the deterministic engine that converts asset files to print-ready output with ICC color management and per-channel screening. |
| **Chroma** | The studio and GPU image editing subsystem. Chroma Portal is for studio operators; Chroma Artist Portal is for capture operators working with artists. |
| **CBAC** | Capability-Based Access Control — ARC's authorization model. Every API action requires a specific named capability string. Roles are named collections of capabilities. |
| **Master Asset** | A source creative work (photograph, video, print file) stored in ARC. The canonical record around which all editions, derivatives, and provenance records are built. |
| **Capability** | A named permission string (e.g., `ops:master_assets:create`) that gates a specific API action. Actors are granted capabilities through their assigned role. |
| **Asset Passport** | The complete provenance record for a master asset: fingerprints, certifications, sealed color transforms, rights chain, and blockchain attestations. |
| **Trust Gate** | The service that assigns and verifies provenance records, ensuring an asset's authenticity chain is unbroken from capture to distribution. |
| **Rights Ledger** | The append-only log of who holds what rights to an asset, including all licensing grants, restrictions, and transfers. |
| **Data Lake** | The analytics store (DuckDB-backed) that receives streaming events from the backend for reporting and business intelligence. |
| **Litestream** | The SQLite continuous replication tool that streams WAL changes to S3, providing real-time backup and disaster recovery capability. |
| **Portal** | A Next.js frontend application in the `web/` monorepo. ARC has 22 portals, each serving a specific audience at a dedicated port. |
| **WAL** | Write-Ahead Log — SQLite's durability mechanism. ARC runs SQLite in WAL mode for better concurrent read performance. |
| **Workspace** | An npm workspace within `web/` — each portal has its own `package.json` and shares the `web/node_modules` directory with all sibling portals. |
