---
chapter: 02
title: "Architecture"
part: "0 — Overview"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 02 — Architecture

**Part:** 0 — Overview | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

ARC is a monorepo containing a single Fastify 5 backend, 22 Next.js 15 frontend portals, six native packages (EFOS RIP engine, color management, image codecs, shared types), a SQLite database with 445+ sequential migrations, and Kubernetes infrastructure manifests. Everything lives in one repository and deploys as a coordinated set of containers. This chapter describes how those pieces are organized and how they connect at runtime.

---

## 2. Who Uses It

This chapter is most relevant to:

| Role | Why They Need It |
|------|----------------|
| **Developer** | Understands where to add routes, services, portals, and migrations |
| **Administrator** | Understands deployment topology, service boundaries, and scaling levers |
| **New Team Member** | Mental model of how every subsystem relates to every other |
| **Operator** | Context for why certain things require backend restarts vs. hot config changes |

---

## 3. Architecture

### Repository Layout

```
arc-core/
├── src/                        Backend — Fastify 5 + TypeScript
│   ├── server.ts               Entry point: wires all services, plugins, routes
│   ├── routes/                 80+ route handler files (one domain per file)
│   ├── services/               Business logic services (decorated onto Fastify instance)
│   ├── auth/                   JWT + CBAC plugin, capability definitions, ROUTE_MAP
│   ├── middleware/              Security plugin (Helmet, rate-limit)
│   ├── plugins/                Fastify plugins (audit, session, IP whitelist, rights enforcer)
│   ├── cortex/                 Cortex AI subsystem (kernel, brain, governance, memory, tools)
│   ├── cms/kernel/             Color management (LUTs, proofing, halftoning)
│   ├── trust/                  Provenance and forensic analysis utilities
│   ├── config/                 Environment variable validation
│   ├── core/                   Service registry, event bus, tool registry
│   ├── db/                     Migration runner
│   └── tracing.ts              OpenTelemetry auto-instrumentation setup
│
├── packages/                   Native and shared packages (npm workspaces)
│   ├── efos/                   EFOS RIP engine + Eagle routes plugin
│   │   ├── src/efos/rip/       Screening, dithering, tile generation
│   │   ├── src/efos/cmm/       LCMS2 color management adapter
│   │   └── src/routes/         Eagle print + config routes
│   ├── lcms2-native/           LCMS2 ICC color management (native addon)
│   ├── chroma-libraw-native/   RAW image decoding
│   ├── chroma-libtiff-native/  TIFF handling
│   ├── chroma-turbojpeg-native/ JPEG encoding/decoding
│   └── shared/                 Shared TypeScript types used by backend
│
├── web/                        Frontend — Next.js 15 + React 19 (npm workspaces)
│   ├── shared/                 @arc/shared — hooks, API client, UI components
│   ├── cortex/                 Port 3960 — Primary operator interface
│   ├── cortex-dashboard/       Port 3950 — AI observability
│   ├── cortex-lab/             Port 3965 — Experimental AI features
│   ├── arc-hub/                Port 3050 — Ecosystem dashboard
│   ├── arc-community/          Port 3055 — Community features
│   ├── marketplace/            Port 3100 — Buyer storefront
│   ├── artist-portal/          Port 3200 — Creator asset management
│   ├── arc-portal/             Port 3300 — Multi-tool creative suite
│   ├── public-portal/          Port 3400 — Unauthenticated browsing
│   ├── chroma/                 Port 3900 — GPU image editor
│   ├── chroma-portal/          Port 3500 — Studio operator portal
│   ├── chroma-artist-portal/   Port 3510 — Capture operator portal
│   ├── eagle-portal/           Port 3700 — Print production management
│   ├── eagle-customer/         Port 3800 — Self-serve print ordering
│   ├── eagle-merch/            Port 3850 — Print merchandise
│   ├── eagle-public/           Port 4000 — Public print portal
│   ├── admin/                  Port 3600 — Platform administration
│   ├── licensing-portal/       Port 4200 — Digital rights and licensing
│   ├── developer-portal/       Port 4100 — API and webhook management
│   ├── gallery-exchange/       Port 4300 — B2B asset trading
│   ├── arc-exchange/           Port 4400 — P2P asset trading
│   └── docs/                   Port 4500 — This manual
│
├── db/
│   └── migrations/             Sequential SQL migration files (001–445+)
│
├── infra/
│   ├── k8s/base/               Kubernetes base manifests (Kustomize)
│   └── k8s/overlays/           Staging + production overlays
│
├── .github/workflows/          CI/CD pipelines
├── tests/                      Backend tests (node:test)
└── data/icc/                   ICC color profiles
```

### How the Backend Is Structured

The entire backend is one Fastify application (`buildServer()` in `src/server.ts`). There is no microservice split at the network layer — all services run in the same Node.js process and communicate via direct function calls.

**Startup sequence (in order):**

1. Load `.env` and validate required environment variables
2. Initialize OpenTelemetry tracing (must run before all other imports)
3. Run SQLite migrations (`migrate()`) — applies all pending `.sql` files
4. Create Fastify instance with 1MB body limit and `x-request-id` correlation
5. Register CORS `onRequest` hook (handles preflight before auth can reject it)
6. Set global error handler (`errorHandler` — standard `{ ok, error, reason }` envelope)
7. Instantiate and decorate all ~35 services onto the Fastify instance
8. Register Fastify plugins in order: Static files → Sentry → Security (Helmet + rate-limit) → Cookie → Compress → CDN cache → Auth → Admin Audit → IP Whitelist → Admin Session → Creator Session → Rights Enforcer
9. Register `onSend` hook (adds `X-API-Version: v1` and `x-request-id` to every response)
10. Register `onRequest` hook (structured logging, OTel span enrichment)
11. Register `onResponse` hook (feeds buffered request logger)
12. Register all 80+ route groups
13. Start health endpoint background jobs (holder reward cron, Chroma render worker, EFOS workers)
14. Listen on `PORT` (default 3000)

**Service decoration pattern:**

All services are instantiated once and attached to the Fastify instance via `app.decorate('serviceName', instance)`. This makes them available as `fastify.serviceName` inside any route handler, middleware, or plugin — no dependency injection framework is used. The decoration must happen before any plugin or route that needs the service is registered (Fastify's encapsulation enforces this).

```
Route handler → (fastify.serviceX) → Service → (fastify.db) → SQLite
```

### The Auth Plugin and ROUTE_MAP

Authentication is enforced by a single plugin registered at the root scope (`src/auth/plugin.js`). It intercepts every request, verifies the JWT, and looks up the required capability in `ROUTE_MAP` (a static map of HTTP method + path pattern → required capability string). If the actor's JWT does not include the required capability, the request is rejected with `403 Forbidden`.

Public routes (like `/health`, `/v1/auth/login`, and ATP verification endpoints) are listed in an allow-list that bypasses JWT verification entirely.

### Frontend to Backend Communication

All 22 portals communicate with the backend exclusively through the REST API at `http://localhost:3000` (development) or the configured API hostname (production). There is no server-side rendering that calls backend services directly — portals are purely client-side React applications making `fetch` calls.

The `web/shared` workspace (`@arc/shared`) provides:
- `lib/api-client.ts` — Typed API client with configurable timeout, retry, and request ID injection
- `hooks/useAuth.ts` — React hook for JWT auth state
- `hooks/useEventStream.ts` — Server-Sent Events (SSE) connection to the backend event bus
- Shared UI components (buttons, inputs, layout primitives)

Portals import from `@arc/shared` via the npm workspace resolution — no code duplication across portals.

---

## 4. Interface Walkthrough

### Directory Navigation Reference

| You want to... | Look here |
|---------------|-----------|
| Add a new API route | `src/routes/<domain>.ts` + register in `src/server.ts` |
| Add a new service | `src/services/<name>.ts` + decorate in `src/server.ts` |
| Change auth for a route | `src/auth/capabilities.ts` (add capability) + `src/auth/plugin.ts` (update ROUTE_MAP) |
| Add a database table | `db/migrations/<next-number>_<description>.sql` |
| Modify a portal | `web/<portal-name>/` — Next.js app router conventions |
| Add a shared UI component | `web/shared/components/` |
| Change the Cortex AI kernel | `src/cortex/kernel/` |
| Modify the print RIP | `packages/efos/src/efos/rip/` |
| Change ICC color transforms | `packages/efos/src/efos/cmm/` or `packages/lcms2-native/` |
| Update Kubernetes config | `infra/k8s/base/` (base) or `infra/k8s/overlays/` (env-specific) |

### Key Source Files

| File | Purpose |
|------|---------|
| `src/server.ts` | Complete server bootstrap — source of truth for startup order |
| `src/auth/capabilities.ts` | All 160+ capability strings and role-to-capability mappings |
| `src/auth/plugin.ts` | JWT verification + ROUTE_MAP enforcement |
| `src/middleware/security.ts` | Helmet headers + rate-limit tiers |
| `src/cortex/index.ts` | Cortex plugin entry — registers kernel, brain, governance, tools |
| `packages/efos/src/plugin.ts` | EFOS + Eagle routes plugin entry |
| `web/shared/lib/api-client.ts` | Typed API client used by all portals |
| `db/migrations/` | Complete schema history — read these to understand the data model |

---

## 5. Key Workflows

### Workflow 1 — Adding a New API Route

1. Create `src/routes/<domain>.ts`:
   ```typescript
   import type { FastifyInstance } from 'fastify';
   export default async function myRoutes(fastify: FastifyInstance) {
     fastify.get('/v1/my-domain/items', async (req, reply) => {
       const rows = fastify.db.prepare('SELECT * FROM items').all();
       return reply.send({ ok: true, data: rows });
     });
   }
   ```
2. Import and register in `src/server.ts`:
   ```typescript
   import myRoutes from './routes/myDomain.js';
   // ... (inside buildServer, after plugins)
   await app.register(myRoutes);
   ```
3. Add the capability requirement to `src/auth/plugin.ts` ROUTE_MAP:
   ```typescript
   'GET /v1/my-domain/items': 'my_domain:items:read',
   ```
4. Add the capability string to `src/auth/capabilities.ts`
5. Write tests in `tests/routes/myDomain.test.ts`

### Workflow 2 — Adding a Database Migration

1. Find the current highest migration number:
   ```bash
   ls db/migrations/ | sort | tail -3
   ```
2. Create `db/migrations/<N+1>_<description>.sql`:
   ```sql
   CREATE TABLE IF NOT EXISTS my_table (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     created_at TEXT NOT NULL DEFAULT (datetime('now'))
   );
   ```
3. The migration runs automatically on next server start
4. The CI migration safety gate validates it before merge (rejects destructive patterns)

### Workflow 3 — Adding a New Frontend Portal

1. Create `web/<portal-name>/` with `package.json`, `tsconfig.json`, `next.config.ts`, and `app/` directory
2. Add `"<portal-name>"` to the `workspaces` array in `web/package.json`
3. Add `dev:<name>` and `start:<name>` scripts to `web/package.json`
4. Run `cd web && npm install` to link the new workspace
5. Add a Kubernetes deployment entry to `infra/k8s/base/portals.yaml`

### Workflow 4 — Understanding a Request End-to-End

Follow a `GET /v1/master-assets` request:

1. Request arrives at Fastify on port 3000
2. `onRequest` hook: CORS header set; OTel span enriched with `arc.request_id`
3. Security plugin: checks IP blocklist; applies rate-limit bucket
4. Auth plugin: verifies JWT signature; checks `ops:master_assets:read` capability in ROUTE_MAP
5. Route handler: calls `fastify.db.prepare(...)` for the query
6. `onSend` hook: adds `X-API-Version: v1` and `x-request-id` headers
7. `onResponse` hook: feeds request logger (method, path, status, timing, actor_id)
8. Response sent to portal

---

## 6. Configuration

### Backend Build Configuration

| File | Purpose |
|------|---------|
| `tsconfig.json` | TypeScript config for the trust framework (all of `src/`) |
| `tsconfig.app.json` | Production app build config (used by `npm run build:app`) |
| `package.json` `engines` | Node.js version constraint: `>=22.10.0 <23.0.0` |
| `.nvmrc` / `.node-version` | Pin Node version for local development |

### Frontend Build Configuration

Each portal has its own `tsconfig.json` extending `web/tsconfig.base.json`. The shared configuration ensures consistent TypeScript strict mode, path aliases, and Next.js plugin settings across all 22 portals.

### Environment-Specific Configuration

| Environment | How config is loaded |
|-------------|---------------------|
| Development | `.env` file at repo root (loaded by `dotenv/config`) |
| Test | `NODE_ENV=test` — database uses in-memory SQLite |
| Production | Kubernetes ConfigMap (non-secret) + Kubernetes Secret (sensitive values) |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `Service 'X' not decorated` (Fastify error) | A plugin or route tried to access a service that wasn't registered yet | In `src/server.ts`, ensure `app.decorate('X', ...)` appears before the plugin that uses it |
| TypeScript error: `Property 'X' does not exist on type 'FastifyInstance'` | A service decoration is missing a type declaration | Add the decoration type to `src/types/fastify.d.ts` |
| Migration error on startup | A SQL file is malformed or violates constraints | Check the error message for the SQL statement; fix the migration file (never edit deployed migrations — add a new one) |
| Port already in use | Another process is using 3000 (or a portal's port) | `lsof -i :3000` to find the process; kill it or change the `PORT` env var |
| `Cannot find module '@arc/shared'` in a portal | Workspace link is broken | Run `cd web && npm install` to re-link workspaces |

---

## 8. Troubleshooting

**Problem:** `app.decorate()` throws "FST_ERR_DEC_ALREADY_PRESENT" on startup
**Check:** Is the same service being decorated twice? This happens when `buildServer()` is called more than once (e.g., in test setup).
**Fix:** In tests, use `buildServer()` once per test file, not once per test. Call `app.close()` in the cleanup hook.

---

**Problem:** A route returns 401 even though the JWT is valid
**Check:** Is the route in the ROUTE_MAP with the correct capability? Is the actor's role assigned that capability?
**Fix:** Check `src/auth/plugin.ts` ROUTE_MAP entry for the route. Check `src/auth/capabilities.ts` to confirm the capability exists and is in the role's capability list.

---

**Problem:** TypeScript build succeeds but the server throws a runtime error about a missing module
**Check:** Did you import a file using a `.ts` extension instead of `.js`? Node.js ESM requires `.js` extensions in import paths even when the source is TypeScript.
**Fix:** Change `import foo from './foo.ts'` to `import foo from './foo.js'`

---

**Problem:** A portal shows stale data after a backend schema change
**Check:** Did you add a migration? Did the server restart after the migration was applied?
**Fix:** Restart the backend. Verify the migration file exists in `db/migrations/` and the startup log shows it was applied.

---

**Problem:** `npm run dev:all` hangs or doesn't start all portals
**Check:** Does any portal have a `package.json` missing or a TypeScript error that prevents Next.js from starting?
**Fix:** Start portals individually (`npm run dev:cortex`, `npm run dev:marketplace`) to isolate which portal is failing.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **Monorepo** | A single git repository containing all platform code: backend, frontend portals, native packages, migrations, and infrastructure. |
| **Fastify plugin** | A registered unit of functionality in Fastify. Each plugin has its own encapsulation scope. ARC uses plugins for auth, session management, audit logging, and rights enforcement. |
| **Service decoration** | The pattern of attaching a singleton service to the Fastify instance via `app.decorate('name', instance)`, making it accessible in all route handlers as `fastify.name`. |
| **ROUTE_MAP** | A static dictionary in `src/auth/plugin.ts` mapping HTTP method + path pattern to the required CBAC capability string. The auth plugin consults this on every request. |
| **npm workspace** | A sub-package within the `web/` monorepo. Each portal is a workspace with its own `package.json`. They share `web/node_modules/`. |
| **Migration** | A numbered SQL file in `db/migrations/`. Applied in order at server startup. Never edited after deployment — changes require a new migration. |
| **Kustomize** | The Kubernetes configuration management tool used to manage base manifests and environment-specific overlays (`infra/k8s/`). |
| **Litestream** | Continuous SQLite replication to S3. Runs as a sidecar in production, streaming every WAL write. Enables point-in-time recovery. |
| **encapsulation** | Fastify's plugin scoping system. A service decorated inside a plugin scope is not visible to sibling plugins. ARC decorates all services at the root scope in `server.ts` to ensure cross-plugin visibility. |
| **SSE** | Server-Sent Events — the HTTP streaming protocol used by `useEventStream` in `@arc/shared` to receive real-time backend events in portal UIs. |
| **EFOS** | Eagle Fulfillment Operating System. The print RIP engine in `packages/efos/`. Runs as a worker process alongside the main Fastify server. |
| **@arc/shared** | The shared library workspace at `web/shared/`. Provides the API client, auth hooks, SSE hook, and reusable UI components for all 22 portals. |
