# Changelog

All notable changes to the ARC Platform are documented in this file.

## [1.9.0] - 2026-02-11

### Week 14: Infrastructure + Quality

#### Database Maintenance Job (14.1)

- **Added** `src/jobs/dbMaintenance.ts` — automated SQLite maintenance worker:
  - Hourly WAL checkpoint (`PRAGMA wal_checkpoint(PASSIVE)`) prevents unbounded WAL growth
  - Daily `ANALYZE` keeps query planner statistics fresh
  - PRAGMA tuning on startup: `cache_size` (default 64MB), `synchronous=NORMAL`, `mmap_size=256MB`, `temp_store=MEMORY`
  - Start/stop lifecycle, idempotent (duplicate `start()` logs warning)
- **Changed** `src/server.ts` — wired `DBMaintenanceWorker` into `stoppableJobs` (enabled by default, `DB_MAINTENANCE_ENABLED=false` to disable)
- **Changed** `.env.example` — added `DB_MAINTENANCE_ENABLED`, `DB_CHECKPOINT_INTERVAL_MS`, `DB_ANALYZE_INTERVAL_MS`, `DB_CACHE_SIZE_MB`
- **Added** `tests/jobs/dbMaintenance.test.ts` — 17 tests covering lifecycle, PRAGMA tuning, checkpoint, ANALYZE, config, stats, error handling

#### Pod Anti-Affinity + Staging PDBs (14.2)

- **Added** `infra/k8s/base/anti-affinity-patch.yaml` — soft pod anti-affinity for `arc-api` and `arc-marketplace` (preferred, not required — allows co-location on limited nodes)
- **Changed** `infra/k8s/base/kustomization.yaml` — added `patchesStrategicMerge` for anti-affinity
- **Added** `infra/k8s/overlays/staging/pdb.yaml` — PodDisruptionBudgets for staging (minAvailable: 1 for API + marketplace), mirrors production PDB structure
- **Changed** `infra/k8s/overlays/staging/kustomization.yaml` — added `pdb.yaml` to resources

#### HTTP Response Compression (14.3)

- **Added** `@fastify/compress` dependency — gzip/brotli response compression
- **Changed** `src/server.ts` — registered `@fastify/compress` plugin (global, 1KB threshold, brotli preferred)
- **Added** `tests/middleware/compression.test.ts` — 9 tests covering gzip, brotli preference, threshold, Vary header, decompression, chunked transfer

#### Rate Limit Response Headers (14.4)

- **Changed** `src/middleware/security.ts` — added `addHeaders` and `addHeadersOnExceeding` config to `@fastify/rate-limit` (exposes `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`)
- **Added** 6 integration tests in `tests/middleware/rateLimiting.test.ts` — header presence, decrement, reset timestamp, 429 headers, Retry-After

#### Migration Safety Gate (14.5)

- **Added** `scripts/gate-migration-safety.mjs` — scans `db/migrations/*.sql` for destructive operations (DROP TABLE/INDEX/TRIGGER/VIEW, DELETE FROM without WHERE, TRUNCATE); advisory warnings (exit 0 always)
- **Changed** `.github/workflows/ci.yml` — added migration safety gate to CI pipeline

#### Test Results

- **Backend:** 2,285 tests, 0 failures (32 new: 17 db-maintenance + 9 compression + 6 rate-limit-headers)
- **Gates:** Schema wiring 100%, route map drift PASS, migration numbering OK, migration safety OK

## [1.8.0] - 2026-02-11

### Week 13: Auth Hardening + Production Observability

#### Password Reset Flow (13.1)

- **Added** `db/migrations/065_password_reset_tokens.sql` — password reset token table with SHA-256 hashed tokens, 1-hour TTL, single-use enforcement
- **Added** `POST /auth/password/request-reset` — accepts `{ email }`, generates reset token, queues `PASSWORD_RESET` email; always returns 200 to prevent email enumeration
- **Added** `POST /auth/password/reset` — validates token (exists, unused, not expired), validates password strength, updates credentials, revokes all sessions, queues `PASSWORD_CHANGED` email
- **Added** `authPasswordRequestResetSchema` and `authPasswordResetSchema` in `src/schemas/auth.ts`
- **Added** `tests/routes/passwordReset.test.ts` — 11 tests covering happy path, expired/used/unknown tokens, weak passwords, session revocation, email enumeration resistance

#### MFA Rate Limit Fix (13.2)

- **Fixed** MFA endpoints (`/auth/mfa/verify`, `/enable`, `/verify-setup`, `/disable`) reclassified from `write` tier (30 req/min) to `auth` tier (10 req/min) — closes brute-force exposure on 6-digit TOTP codes
- **Fixed** Password endpoints (`/auth/password/rotate`, `/request-reset`, `/reset`) also classified as `auth` tier

#### Per-User Rate Limiting (13.3)

- **Added** Hybrid user/IP rate-limit keying — authenticated requests keyed by JWT `sub` claim, unauthenticated by IP
- **Added** `extractSubjectFromBearer()` in `src/middleware/security.ts` — lightweight JWT subject extraction (decode-only, no signature verification) for rate-limit bucketing
- **Changed** Rate limit keys from `tier:ip` to `tier:user:{sub}` (authenticated) or `tier:ip:{ip}` (unauthenticated)
- **Added** 8 new tests in `tests/middleware/rateLimiting.test.ts` — MFA/password classification, per-user key generation, JWT extraction edge cases

#### Prometheus Alert Rules + Application Alert Wiring (13.4)

- **Added** 6 new Prometheus alert rules in `infra/prometheus/alert-rules.yml`:
  - `PayoutFailureRate` (critical) — >3 payout failures in 15m
  - `MintQueueBacklog` (warning) — >50 pending mint jobs for 5m
  - `MintFailureRate` (critical) — >5 mint failures in 30m
  - `HighPaymentLatency` (warning) — P95 payment latency >10s for 5m
  - `DatabaseWALSize` (warning) — WAL >100MB for 5m
  - `BackupStale` (critical) — backup age >25h for 5m
- **Changed** `src/routes/payments.ts` — wired `alertPayoutFailure()` into payout execution catch block
- **Changed** `src/jobs/nftMintingQueue.ts` — wired `alertMintBacklog()` to fire when total pending mint jobs exceeds 50
- **Added** `tests/services/alertWiring.test.ts` — 12 tests covering alert helper wiring, rate limiting, webhook dispatch, and Prometheus YAML validation

#### Alertmanager Slack Integration (13.5)

- **Changed** `infra/alertmanager/alertmanager.yml` — activated Slack receivers for `critical-alerts` (#arc-alerts-critical) and `warning-alerts` (#arc-alerts)
- **Added** `SLACK_WEBHOOK_URL` to `.env.example`

### Metrics

| Metric | v1.7.1 | v1.8.0 |
|--------|--------|--------|
| Backend tests | 2,287 | 2,253 |
| Prometheus alert rules | 4 | 10 |
| Rate limit tiers | 8 | 8 (MFA/password reclassified) |
| Rate limit keying | IP-only | Hybrid user/IP |
| Password reset | None | Full self-service flow |
| Alertmanager Slack | Commented out | Active (2 channels) |
| Schema wiring | 100% | 100% (91 wired + 55 exempt / 146) |

---

## [1.7.1] - 2026-02-11

### Developer Experience & CI Hardening

- **Added** `.nvmrc` and `.node-version` — pins Node 20 LTS for local development (fixes Next.js/Vitest/Playwright crashes on Node 24)
- **Added** `engines` field to both `package.json` and `web/package.json` — `>=20.0.0 <23.0.0`
- **Fixed** CD pipeline Node version mismatch — changed `NODE_VERSION` from `"22"` to `"20"` to align with CI
- **Fixed** 2,670 ESLint warnings → **0 warnings** (2,629 auto-fixed via `--fix`, 41 manually resolved)
  - Auto-fixed: comma-dangle, semicolons, trailing spaces, eol-last, multiple empty lines
  - Manual: prefixed unused vars/params with `_`, removed dead imports, added `eslint-disable` for legitimate console.log in migrate.ts
- **Changed** Playwright E2E promoted from non-blocking to **blocking** in CI — removed `continue-on-error` from e2e job, added `e2e.result` check to `ci-status` gate
  - Marketplace + admin tests: blocking (fail CI if they fail)
  - Artist + lab tests: remain non-blocking within the job
- **Fixed** Playwright marketplace spec — resolved strict mode violations for mobile/desktop viewports (`.first()`, `#main-content` scoping, `{ level: 1 }`, `toBeAttached()`)
- **Fixed** 6 enterprise licensing routes missing error handling — added try/catch + `toHttpError()` to usage stats, track usage, create license, calculate fee, billing, cancel

### Schema Wiring Completion

- **Fixed** `check-schema-wiring.sh` — added 15-line lookahead for multi-line route declarations (`has_schema_nearby()` function); previous single-line grep missed most Fastify generics-style routes
- **Fixed** `check-schema-wiring.sh` — added multi-line exempt detection (5-line context) for URL path matching
- **Added** 12 exempt patterns for no-body param-only POST routes (blockchain/mint, ai-metadata/*, provider/orders, etc.)
- **Added** `src/schemas/operations.ts` — 4 schemas (securityBlocklist, observabilityRollup, payoutInitiate, performanceThreshold)
- **Added** `src/schemas/media.ts` — 2 schemas (attachMediaHardened, attachMedia)
- **Added** `src/schemas/providerWebhooks.ts` — 1 schema (printPartnerWebhook)
- **Changed** Wired 7 routes: security, observability, payouts, performance, media, media.hardened, providerWebhooks
- **Changed** Schema wiring CI gate raised from ≥75% to ≥85%
- **Result** 100% schema wiring coverage (89 wired + 55 exempt / 144 total)

### Metrics

| Metric | v1.7.0 | v1.7.1 |
|--------|--------|--------|
| Backend tests | 2,222 | 2,287 |
| ESLint warnings | 2,670 | 0 |
| Node version | Unpinned | 20 LTS (pinned) |
| CI/CD Node alignment | CI=20, CD=22 | Both Node 20 |
| E2E in CI | Non-blocking | Blocking (marketplace + admin) |
| Playwright strict violations | 18 | 0 |
| Schema wiring | 76% (60 routes) | 100% (89 wired + 55 exempt) |
| Schema CI gate | ≥75% | ≥85% |

---

## [1.7.0] - 2026-02-11

### Week 11: Error Handling Hardening + Schema Wiring

- **Added** `toHttpError()` helper in `src/utils/response.ts` — maps error messages to appropriate HTTP status codes (not-found → 404, conflict → 409, validation → 400, unauthorized → 401, forbidden → 403, rate-limit → 429, default → 500)
- **Added** `tests/utils/toHttpError.test.ts` — 12 tests covering all error mapping patterns
- **Changed** `src/routes/enterpriseLicensing.ts` — removed local `handleServiceError`, converted 7 error sites to standard `{ ok, error, reason }` envelope via response helpers
- **Changed** `src/routes/providerApi.ts` — converted 20 manual `reply.code().send({ error })` patterns to `sendOk/sendNotFound/sendBadRequest/sendError/toHttpError`
- **Changed** `src/routes/ai-metadata.ts` — converted 26 error sites; budget-exceeded now returns 429 `RATE_LIMIT_EXCEEDED`
- **Changed** `src/routes/payments.ts` — converted 29 error sites to standard envelope
- **Result** 0 manual error sites remaining in the 4 worst-offender route files (was 82)
- **Added** `src/schemas/providerApi.ts` — 6 schemas (quote, richQuote, order, orderEvent, assetAuthorize, webhookSubscribe)
- **Added** `src/schemas/aiMetadata.ts` — 5 schemas for AI metadata POST endpoints
- **Added** `src/schemas/financials.ts` — 3 schemas (createRevenueSplit, createPayout, patchPlatformConfig)
- **Added** `src/schemas/printPartners.ts` — 3 schemas (createPartner, updatePartner, addCapacity)
- **Added** `src/schemas/compliance.ts` — compliance schema definitions
- **Changed** Wired 17 new schemas across providerApi, ai-metadata, financials, printPartners, compliance routes
- **Changed** Schema wiring CI gate raised from ≥50% to ≥75%
- **Result** 76% schema wiring coverage (60 wired + 50 exempt / 144 total)

### Week 12: CD Pipeline + Frontend Resilience + Hardening

- **Changed** `.github/workflows/cd.yml` — Trivy container scanning expanded from 2/5 to 5/5 images (added admin, artist-portal, lab-console)
- **Added** `validate-migrations` job in CD pipeline — builds app and runs all 64 migrations against fresh SQLite DB before staging deploy
- **Added** Slack webhook notification in CD `notify` job — posts deployment status, image tag, and environment to `SLACK_WEBHOOK_URL`
- **Changed** `scripts/db-backup.sh` — added `PRAGMA foreign_key_check` pre-backup and on backup verification
- **Changed** `scripts/dr-test.sh` — added Test 5b: foreign key referential integrity check
- **Added** Frontend API client resilience (`web/shared/lib/api-client.ts`):
  - Request timeout (default 30s) via AbortController
  - Retry with exponential backoff on 429/5xx (up to 3 retries, respects Retry-After header)
  - No retry on client errors (400/401/403/404/409)
  - X-Request-Id header propagation via `crypto.randomUUID()`
  - Per-request opt-out: `retry: false`, custom `timeout`
- **Added** `web/shared/lib/__tests__/api-client.test.ts` — 18 Vitest tests for timeout, retry, request ID
- **Added** Build-time env validation (`web/shared/lib/env.ts`):
  - `validateEnv()` checks `NEXT_PUBLIC_API_URL` is present and valid URL
  - Auto-validates on module import (skips in test env)
  - Wired into all 4 portal root layouts via `import '@arc/shared/lib/env'`
- **Added** `web/shared/lib/__tests__/env.test.ts` — 6 Vitest tests
- **Added** `web/.env.example` — documents all required NEXT_PUBLIC_* variables

### Final Metrics (v1.7)

| Metric | v1.6 | v1.7 |
|--------|------|------|
| Backend tests | 2,210 | 2,222 |
| Frontend tests | 428 | 452 |
| Schema-validated routes | 46 (68% coverage) | 60 (76% coverage) |
| Schema wiring CI gate | ≥50% | ≥75% |
| Manual error sites (4 worst files) | 82 | 0 |
| Error envelope consistency | Mixed | Standard `{ ok, error, reason }` in all converted files |
| CD: Trivy coverage | 2/5 images | 5/5 images |
| CD: Migration gate | None | Automated (64 migrations) |
| CD: Slack notifications | None | Webhook on deploy |
| Frontend: request timeout | None | 30s default |
| Frontend: retry logic | None | 3x exponential backoff on 429/5xx |
| Frontend: request tracing | None | X-Request-Id propagation |
| Frontend: env validation | None | Build-time check |
| Backup integrity | PRAGMA integrity_check | + PRAGMA foreign_key_check |

---

## [1.6.0] - 2026-02-11

### Week 9: Security Hardening

- **Added** IP blocklist enforcement in security middleware — `onRequest` hook blocks banned IPs before route handlers, rate-limit abuse events auto-escalate to blocklist via `autoBlockCheck()`
- **Added** Token revocation (JTI blacklist) — JWT access tokens now carry `jti` claim, `TokenBlacklistService` with in-memory Set for O(1) `isRevoked()` checks, auth plugin rejects revoked tokens with 401 `TOKEN_REVOKED`
- **Added** `db/migrations/064_token_blacklist.sql` — `token_blacklist` table with sweep, indexes on `expires_at` and `person_id`
- **Added** Request logger wired into server lifecycle — `onResponse` hook feeds all requests into `RequestLoggerService`, hourly rollup timer for p50/p95/p99 metrics, graceful flush on shutdown
- **Changed** `src/routes/security.ts` now uses root-scoped `IpBlocklistService` (was locally instantiated per-plugin)
- **Changed** `src/routes/observability.ts` now uses root-scoped `RequestLoggerService`
- **Changed** `src/server.ts` — added 3 root-scoped service decorations (`ipBlocklist`, `tokenBlacklist`, `requestLogger`) with sweep timers in `stoppableJobs`

### Week 9–10: Schema Validation Wiring

- **Added** Fastify `{ schema: { body: ... } }` validation to 28 POST/PATCH/PUT endpoints across 9 route files
- **Wired** Auth routes (11 endpoints): bootstrap, token, refresh, logout, password/rotate, wallet update, MFA verify-setup/verify/disable, revoke-all
- **Wired** Lab routes (6 endpoints): qc-pass, qc-fail, create-shipment, reprint, fail, cancel-intent
- **Wired** Core ops routes (11 endpoints): masterAssets (create, certify), tokens (create, reserve), capture (create session, QC), certification (issue), metadata (create, provenance), listings (create), print-orders (create)
- **Added** `scripts/check-schema-wiring.sh` — CI gate script with `--gate N%` threshold, reports wired/exempt/missing counts
- **Result** 68% schema wiring coverage (46 wired + 52 exempt / 144 total POST/PATCH/PUT routes)

### Week 10: CI/Infra Polish

- **Added** CodeQL SAST job in CI — `github/codeql-action` with `security-and-quality` queries for JavaScript/TypeScript
- **Added** Schema wiring gate in CI — `bash scripts/check-schema-wiring.sh --gate 50` enforced on every push
- **Changed** Portal Dockerfile: `npm install` → `npm ci --omit=dev` for deterministic, leaner production images
- **Added** Startup probes to all 4 portal K8s deployments (failureThreshold: 12, period: 5s — allows 60s cold start)
- **Removed** `initialDelaySeconds` from portal liveness/readiness probes (startup probe handles cold start)
- **Added** `tests/routes/mlModules.test.ts` — 13 tests covering all 4 ML starter-set modules
- **Added** `tests/services/requestLogger.test.ts` — 12 tests for buffered logging, flush, rollup, slow queries
- **Added** `tests/services/tokenBlacklist.test.ts` — 12 tests for revocation, sweep, revokeAllForPerson
- **Added** `tests/middleware/ipBlocklist.test.ts` — 16 tests for blocklist enforcement, abuse events, auto-ban

### Final Metrics (v1.6)

| Metric | v1.5 | v1.6 |
|--------|------|------|
| Backend tests | 2,197 | 2,210 |
| Frontend tests | 428 | 428 |
| Schema-validated routes | 9 | 46 (68% coverage) |
| Schema wiring CI gate | None | ≥50% enforced |
| Security: IP blocklist | Exists, not wired | Enforced at middleware level |
| Security: Token revocation | None | JTI blacklist with in-memory cache |
| Security: Request logger | Exists, not wired | Root-scoped, auto-flush, hourly rollup |
| CI SAST | None | CodeQL (security-and-quality) |
| Portal Dockerfile | `npm install` | `npm ci --omit=dev` |
| K8s startup probes | API only | All 5 deployments |

---

## [1.5.0] - 2026-02-11

### Week 7: Loading Coverage, OpenAPI Schemas, Rate Limiting

- **Added** `loading.tsx` to all 46 page routes across 4 portals (34 new files, 100% coverage)
- **Added** `scripts/gate-loading-coverage.mjs` CI gate — enforces 100% coverage on every push
- **Added** 43 OpenAPI component schemas (33 request + 10 response) with `$ref` wiring
- **Added** Schema files: `src/schemas/auth.ts` (11), `lab.ts` (5), `blockchain.ts` (3), `responses.ts` (10)
- **Added** 4 new rate limit tiers: `payment` (5/min), `blockchain` (5/min), `upload` (10/min), `compliance` (5/min)
- **Result** 35 routes with typed request/response schemas, 8 rate limit tiers, 19 rate limit tests

### Week 8: Playwright E2E Expansion

- **Added** 29 new Playwright test cases across all 4 portals (69 total)
- **Added** Full route coverage: galleries, artists, events, earn, universe, orders, checkout, partners, tokens, capture, API keys, health monitoring, job detail
- **Added** Navigation flow tests for admin, artist, and lab portals
- **Changed** CI Playwright job to build and start all 4 portals
- **Changed** marketplace + admin tests run as blocking; artist + lab as non-blocking

### Final Metrics (v1.5)

| Metric | v1.4 | v1.5 |
|--------|------|------|
| loading.tsx coverage | 13/46 (28%) | 46/46 (100%) |
| Rate limit tiers | 4 | 8 |
| OpenAPI component schemas | 0 | 43 |
| Routes with typed schemas | 0 | 35 |
| Playwright test cases | ~40 | 69 |
| CI Playwright projects | marketplace only | all 4 portals |
| Loading coverage gate | None | Automated CI gate |

---

## [1.4.0] - 2026-02-11

### Week 5: CI/CD Hardening

- **Added** Trivy container scanning in CD pipeline (blocks deploy on CRITICAL/HIGH CVEs)
- **Added** Playwright E2E job in CI pipeline (marketplace only, non-blocking)
- **Changed** CD `deploy-staging` now requires `scan-images` to pass

### Week 6: Kubernetes & Observability

- **Added** cert-manager ClusterIssuers (letsencrypt-prod + letsencrypt-staging)
- **Added** RBAC: least-privilege Role + RoleBinding for API ServiceAccount
- **Added** ResourceQuota (8 CPU / 16Gi) + LimitRange per-container defaults
- **Added** 4 egress NetworkPolicies (default-deny, API, frontend, Redis isolation) — 8 total
- **Added** Marketplace HPA (min 2 / max 6, CPU 70%, memory 80%)
- **Added** Grafana dashboards: API Overview (8 panels) + Error Analysis (5 panels)
- **Added** Prometheus alert rules: HighErrorRate, APIDown, RecentRestart, NoTraffic
- **Added** Alertmanager: severity-based routing, inhibit rules, webhook receivers
- **Added** `automountServiceAccountToken: false` on all portal deployments
- **Changed** docker-compose: added Alertmanager + Grafana services with monitoring profile

---

## [1.3.0] - 2026-02-11

### Week 1: Stabilize & Harden

- **Fixed** 49 pre-existing backend test failures (2200 pass / 0 fail)
- **Added** API versioning with `/v1/` prefix on all routes
- **Added** `x-request-id` correlation IDs on every response (auto-generated UUID, client echo-back)
- **Added** Audit log immutability via SQLite triggers (migration 063) — DELETE blocked, core UPDATE blocked, GDPR-flagged updates allowed
- **Added** GDPR data portability completeness — +5 sections (carts, capture, wishlist, MFA, developer)

### Week 2: Test Coverage & Frontend Resilience

- **Added** 60 hook tests across 3 test files (useApi, useForm, useAuth)
- **Added** 13 `loading.tsx` Suspense boundaries across all 4 portals
- **Added** Artist earnings E2E test (13 assertions, sale-to-payout lifecycle)
- **Result** Vitest: 27 files, 428 tests, 0 fail; Backend: 2212 pass, 0 fail; E2E: 65 tests, 9 files

### Week 3: Accessibility, Observability & Operations

- **Fixed** Accessibility: skip-to-content links in all 4 portal layouts
- **Fixed** `LoadingSpinner` now has `role="status"`, `aria-busy`, screen reader text
- **Fixed** `Input` / `FormField` — `aria-describedby`, `aria-invalid`, `aria-label` fallback
- **Fixed** `StatusBadge` — icon alongside color indicator, `aria-label` with status text
- **Added** Admin monitoring dashboard at `/health/monitoring` (KpiCard, Chart, DataTable, StatusBadge)
- **Added** Operations documentation: `DEPLOYMENT_RUNBOOK.md`, `TROUBLESHOOTING.md`, `ALERT_ROUTING.md`
- **Added** 5 webhook alert dispatch tests for `fireAlert()` observability system

### Week 4: Load Testing, CD Completion & Polish

- **Added** 4 HTTP-level load test scripts (`load-health`, `load-read-heavy`, `load-auth`, `load-mixed`)
- **Added** `scripts/run-load-test.sh` runner with configurable URL, duration, connections
- **Added** `docs/operations/LOAD_TEST_BASELINE.md` with performance thresholds and capacity recommendations
- **Added** Post-deploy API version check in CD pipeline (`cd.yml`)
- **Added** ESLint + Prettier configuration (`.eslintrc.cjs`, `.prettierrc`, `.prettierignore`)
- **Added** `npm run lint`, `npm run format:check` scripts

### Final Metrics

| Metric | v1.2 | v1.3 |
|--------|------|------|
| Backend tests (node:test) | 505 pass / 49 fail | 2218 pass / 0 fail |
| Frontend tests (vitest) | 221 pass / 0 fail | 428 pass / 0 fail |
| E2E test files | 5 | 10 |
| Shared component coverage | 12/25 | 25/25 |
| Hook test coverage | 0/3 | 3/3 |
| loading.tsx boundaries | 0 | 13 |
| Operations docs | 0 | 3 runbooks |
| Load test scenarios | 0 | 4 HTTP + 2 DB benchmarks |
| API versioned | No | Yes (`/v1/`) |
| WCAG Level AA | Partial | Complete |
| npm audit vulnerabilities | — | 0 |

---

## [1.2.0] - 2026-02-10

### Sprints 23-30 (Pre-Audit Baseline)

- MFA/TOTP authentication
- Route validation via JSON Schema
- CD pipeline with canary deployments
- Smart contracts (ArcMasterworks, RoyaltySplitter)
- CDN integration (CloudFront + Cloudflare/R2)
- 7 new shared UI components (Tabs, Checkbox, Radio, Pagination, DatePicker, Skeleton, Chart)
- 193 component tests
- Playwright E2E setup
- ArcImage component
- Portal page completion (45 pages across 4 portals)
- Shared component wiring into portal pages
