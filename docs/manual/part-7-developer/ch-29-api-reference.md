---
chapter: 29
title: "API Reference"
part: "7 — Developer"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 29 — API Reference

**Part:** 7 — Developer | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

The ARC API is a REST API built on Fastify 5 + TypeScript, running on port **3000**. It exposes **1,262 routes** across all ARC surface areas — from public certificate verification to Cortex AI cognitive subsystems. All portals (admin, marketplace, artist, developer, exchange, gallery) communicate exclusively through this API.

**Base URL:**
- Development: `http://localhost:3000`
- Production (in-cluster): `http://api.arc-platform.svc.cluster.local:3000`
- External (via nginx ingress): `https://api.arc.io` (or as configured in Chapter 24)

**Interactive API documentation:**
- Swagger UI: `GET /docs` — browser-based interactive documentation
- OpenAPI JSON: `GET /docs/json` — machine-readable OpenAPI 3.1.0 spec

The spec is generated from `src/openapi/spec.ts` using the canonical `ROUTE_MAP`. It documents 35 typed routes with full request/response schemas; the remainder share the standard `{ ok, data }` / `{ ok, error, reason }` envelope.

---

## 2. Who Uses It

| Consumer | Usage |
|----------|-------|
| ARC portals (Next.js apps) | All data reads and mutations |
| External developers | Integration via API keys (see Chapter 18 — Developer Portal) |
| Cortex AI shell | Tool calls to ARC data and mutation surfaces |
| Monitoring / Prometheus | `GET /metrics` scrape endpoint |
| Kubernetes probes | `GET /health/live` and `GET /health/ready` |

---

## 3. Architecture

```
HTTP request (port 3000)
        │
        ▼
[@fastify/compress]      — gzip/brotli, 1KB threshold
        │
        ▼
[security plugin]        — IP blocklist, rate limiting, helmet, CORS, body size
        │
        ▼
[auth plugin]            — JWT verification, capability extraction
        │                  (public routes bypass verification)
        ▼
[route handler]          — Business logic, service calls, DB queries
        │
        ▼
[errorHandler]           — Converts HttpError / ApiError / AJV errors
        │                  to standard response envelope
        ▼
Response: { ok, data } or { ok, error, reason }

Route catalog:
  src/routes/routeMap.ts  — ROUTE_MAP: authoritative list of all 1,262 routes
  src/openapi/spec.ts     — OpenAPI spec generator (reads ROUTE_MAP, adds typed schemas)
  src/utils/response.ts   — sendOk(), sendError(), sendPaginated(), HttpError, ApiError
```

---

## 4. Interface Walkthrough

### Authentication

All non-public routes require a JWT in the `Authorization` header:

```http
Authorization: Bearer <access_token>
```

**Obtaining a token:**
```http
POST /auth/token
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "password123"
}
```

**Response:**
```json
{
  "ok": true,
  "data": {
    "access_token": "eyJ...",
    "refresh_token": "eyJ...",
    "expires_in": 900
  }
}
```

Access tokens expire in **15 minutes**. Use the refresh token to obtain a new access token:

```http
POST /auth/refresh
Content-Type: application/json

{ "refresh_token": "eyJ..." }
```

**MFA challenge:** If the account has MFA enabled, `POST /auth/token` returns HTTP 200 with `{ ok: true, data: { mfa_required: true, mfa_token: "..." } }`. Complete MFA:

```http
POST /auth/mfa/verify
Content-Type: application/json

{ "mfa_token": "...", "code": "123456" }
```

### Response Envelope

Every response follows one of these shapes:

**Success (2xx):**
```json
{
  "ok": true,
  "data": { ... }
}
```

**Success — paginated list:**
```json
{
  "ok": true,
  "data": [ ... ],
  "pagination": {
    "total": 500,
    "limit": 50,
    "offset": 0,
    "has_more": true
  }
}
```

**Success — message only:**
```json
{
  "ok": true,
  "data": { "message": "Operation completed" }
}
```

**Error (4xx / 5xx):**
```json
{
  "ok": false,
  "error": "NOT_FOUND",
  "reason": "Master asset not found",
  "details": { ... }
}
```

**Validation error (400):**
```json
{
  "ok": false,
  "error": "validation.schema_failed",
  "reason": "Request validation failed: Title is required.",
  "details": {
    "label_version": "labels.v1",
    "errors": [ { "path": "/title", "keyword": "required", "message": "Title is required." } ],
    "field_errors": { "/title": ["Title is required."] },
    "field_labels": { "/title": { "label_key": "field.title", "label": "Title" } }
  }
}
```

**Note:** Fastify schema validation errors (before the handler runs) return `{ statusCode: 400, error: "Bad Request" }` directly — not the `{ ok, error, reason }` envelope.

### Standard Error Codes

| HTTP | `error` code | When |
|------|-------------|------|
| 400 | `INVALID_REQUEST` | Malformed or invalid body |
| 400 | `VALIDATION_FAILED` | Business validation failure |
| 400 | `MISSING_FIELD` | Required field absent |
| 400 | `validation.schema_failed` | Fastify/AJV schema rejection |
| 401 | `AUTH_REQUIRED` | Missing or invalid JWT |
| 401 | `TOKEN_EXPIRED` | JWT past its expiry |
| 401 | `TOKEN_INVALID` | JWT signature invalid or revoked |
| 403 | `FORBIDDEN` | Valid JWT, missing capability |
| 403 | `INSUFFICIENT_CAPABILITIES` | Explicit cap check failure |
| 403 | `IP_BLOCKED` | Caller IP on blocklist |
| 404 | `NOT_FOUND` | Resource does not exist |
| 409 | `ALREADY_EXISTS` | Duplicate resource |
| 409 | `CONFLICT` | State conflict |
| 409 | `INVALID_STATE` | Resource in wrong lifecycle state |
| 429 | `RATE_LIMIT_EXCEEDED` | Rate limit exceeded |
| 500 | `INTERNAL_ERROR` | Unhandled server error |
| 503 | `SERVICE_UNAVAILABLE` | Downstream dependency unavailable |

### Pagination

Paginated list endpoints accept `limit` and `offset` query parameters:

```http
GET /ops/master-assets?limit=50&offset=100
```

Defaults: `limit=50`, `offset=0`. Maximum: `limit=1000`.

The response `pagination` object includes `total` (total matching records), `limit`, `offset`, and `has_more` (boolean: `offset + data.length < total`).

### Route Groups

Routes are organized by surface area. The full OpenAPI spec at `GET /docs/json` provides complete endpoint documentation. High-level surface areas:

| Surface | Path prefix | Auth | Description |
|---------|-------------|------|-------------|
| Health | `/health/*` | Public | Liveness, readiness, backup health |
| Auth | `/auth/*` | Mixed | Token, refresh, logout, MFA, password |
| Master Assets | `/ops/master-assets/*` | Cap | Artwork master asset CRUD + lifecycle |
| Capture Sessions | `/ops/capture/*` | Cap | Photography capture workflow |
| Certifications | `/ops/certifications/*` | Cap | Optical authentication certificates |
| Media | `/ops/media/*` | Cap | File upload, derivatives, signed URLs |
| Tokens | `/ops/tokens/*` | Cap | NFT token management |
| Listings | `/ops/listings/*` | Cap | Marketplace listing management |
| Print Orders | `/ops/print-orders/*` | Cap | Print order lifecycle and fulfillment |
| Print Partners | `/ops/print-partners/*` | Cap | Print partner network |
| Lab Queue | `/lab/*` | Cap | Print lab fulfillment queue |
| Marketplace | `/marketplace/*` | Mixed | Consumer browse, cart, checkout |
| Blockchain | `/blockchain/*` | Mixed | NFT minting and chain status |
| Analytics | `/analytics/*` | Cap | Funnel, SLA, revenue analytics |
| Payments | `/payments/*` | Cap | Stripe Connect, payouts, ledger |
| Artist Payouts | `/payouts/*` | Cap | Artist earnings and onboarding |
| Revenue | `/ops/revenue/*` | Cap | Revenue split configuration |
| Financials | `/ops/financials/*` | Cap | Transaction history, earnings |
| Admin (Ops) | `/ops/*` | Cap | Control tower, dashboard, users |
| Cortex AI | `/cortex/*` | Cap | Chat, tasks, governance, cognitive subsystems |
| Chroma | `/chroma/*` | Mixed | Booking, CMA intake, Master Studio |
| Exhibition Loans | `/ops/exhibition-loans/*` | Cap | Gallery loan lifecycle |
| Fractional Ownership | `/ops/fractional-*` | Cap | Fractional share trading |
| Secondary Market | `/ops/secondary-market/*` | Cap | Order book, trade execution |
| Quality Scoring | `/ops/quality-scoring/*` | Cap | Artwork quality assessment |
| KYC / AML | `/ops/kyc/*` | Cap | Identity verification |
| Fraud Detection | `/ops/fraud-detection/*` | Cap | Fraud signals and scoring |
| Compliance | `/ops/compliance/*` | Cap | GDPR erasure, compliance export |
| Enterprise Licensing | `/ops/licensing/*` | Cap | Enterprise license management |
| Provenance | `/ops/provenance/*` | Cap | Provenance chain and events |
| Metadata | `/ops/metadata/*` | Cap | AI metadata extraction |
| Webhooks | `/webhooks/*` | Public | Inbound Stripe and print partner webhooks |
| Public | `/public/*` | Public | Certificate verification, media access |
| Prometheus | `/metrics` | Public | Prometheus scrape endpoint |
| OpenAPI | `/docs`, `/docs/json` | Public | Interactive docs and spec |

### Public Routes

Routes that do not require a JWT:

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` / `/health/live` / `/health/ready` | Health probes |
| `POST` | `/auth/token` | Login |
| `POST` | `/auth/refresh` | Token refresh |
| `POST` | `/auth/logout` | Logout |
| `POST` | `/auth/password/request-reset` | Password reset request |
| `POST` | `/auth/password/reset` | Password reset confirmation |
| `POST` | `/auth/mfa/verify` | MFA code verification |
| `GET` | `/marketplace/search` | Search listings |
| `GET` | `/marketplace/discover` | Browse public listings |
| `GET` | `/marketplace/listings/:listing_id` | Single listing detail |
| `GET` | `/marketplace/artists` | Artist directory |
| `GET` | `/blockchain/status/:token_id` | Token chain status |
| `GET` | `/blockchain/config` | Chain configuration |
| `POST` | `/public/verify-certificate` | Certificate authenticity check |
| `GET` | `/public/media/:file_id` | Public media access |
| `GET` | `/v1/verify/:certificate_id` | Certificate truth oracle |
| `GET` | `/docs` | Swagger UI |
| `GET` | `/docs/json` | OpenAPI 3.1.0 JSON |
| `GET` | `/metrics` | Prometheus metrics |

---

## 5. Key Workflows

### Workflow 1 — Authenticating and Making a Request

```bash
# 1. Log in
TOKEN=$(curl -s -X POST http://localhost:3000/auth/token \
  -H "Content-Type: application/json" \
  -d '{"email":"user@arc.io","password":"pass"}' \
  | jq -r '.data.access_token')

# 2. Make an authenticated request
curl http://localhost:3000/ops/master-assets \
  -H "Authorization: Bearer $TOKEN" \
  | jq '.data[0]'
```

### Workflow 2 — Handling Token Expiry

Access tokens expire in 15 minutes. Detect expiry by checking `{ ok: false, error: "TOKEN_EXPIRED" }` on any request, then refresh:

```bash
REFRESH=$(curl -s -X POST http://localhost:3000/auth/refresh \
  -H "Content-Type: application/json" \
  -d "{\"refresh_token\":\"$REFRESH_TOKEN\"}" \
  | jq -r '.data.access_token')
```

Retry the original request with the new access token.

### Workflow 3 — Paginating Through a Large List

```bash
OFFSET=0
LIMIT=100

while true; do
  RESULT=$(curl -s "http://localhost:3000/ops/master-assets?limit=$LIMIT&offset=$OFFSET" \
    -H "Authorization: Bearer $TOKEN")

  HAS_MORE=$(echo "$RESULT" | jq '.pagination.has_more')
  echo "$RESULT" | jq '.data[]'

  if [ "$HAS_MORE" = "false" ]; then break; fi
  OFFSET=$((OFFSET + LIMIT))
done
```

### Workflow 4 — Handling Validation Errors

When the server returns `400 validation.schema_failed`, the `details.field_errors` object maps field paths to human-readable messages:

```json
{
  "ok": false,
  "error": "validation.schema_failed",
  "reason": "Request validation failed: Title is required.",
  "details": {
    "field_errors": {
      "/title": ["Title is required."],
      "/era_id": ["Era Id must match format: uuid."]
    }
  }
}
```

Display `field_errors[path]` messages next to form fields. Use `details.items[n].path` for programmatic field matching.

### Workflow 5 — Checking Capabilities

A `403 FORBIDDEN` or `403 INSUFFICIENT_CAPABILITIES` response means the JWT does not carry the required capability. The current user's capabilities are in the token payload's `caps` array (inspect via `GET /auth/me`):

```bash
curl http://localhost:3000/auth/me \
  -H "Authorization: Bearer $TOKEN" \
  | jq '.data.caps'
```

Contact an ARC administrator to add the required capability to the account.

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `PORT` | Env var | `3000` | API server listen port |
| `APP_VERSION` | Env var | `1.2.0` | Version string returned in readiness response |
| `CORS_ORIGIN` | Env var | (empty) | Allowed CORS origins (comma-separated); see Chapter 27 |
| `JWT_SECRET` | Env var (secret) | (required) | HMAC secret for JWT signing |
| `RATE_LIMIT_MAX` | Env var | `100` | Default tier max requests per window |
| `RATE_LIMIT_WINDOW` | Env var | `60000ms` | Rate limit window (all tiers) |
| `DB_PATH` | Env var | `db/arc.sqlite` | SQLite database path |
| `MEDIA_STORAGE_PROVIDER` | Env var | `filesystem` | Storage backend: `filesystem` or `s3` |
| `QUEUE_PROVIDER` | Env var | `local` | Queue provider for background jobs |
| Access token TTL | JWT config | `900s` (15 min) | Access token lifetime |

---

## 7. Error Reference

| Error / Symptom | Cause | Resolution |
|----------------|-------|------------|
| `401 AUTH_REQUIRED` on every request | JWT not in `Authorization: Bearer` header, or token is expired/revoked | Log in fresh via `POST /auth/token`; check token is in header correctly |
| `403 INSUFFICIENT_CAPABILITIES` | Token valid but lacks required cap | Check `GET /auth/me` for current caps; request capability grant from admin |
| `403 IP_BLOCKED` | Caller IP is on the block list | See Chapter 27 — Security; contact ARC admin if false positive |
| `429 RATE_LIMIT_EXCEEDED` | Rate limit tier exhausted | Wait `retry_after` seconds from response body; reduce call frequency or use `RATE_LIMIT_ALLOW_LIST` |
| `400 validation.schema_failed` | Request body failed AJV schema validation | Inspect `details.field_errors` for per-field messages; see Chapter 31 for schema details |
| `400 Bad Request` (no `ok` field) | Fastify rejected the request before the handler ran (route not found, content-type mismatch) | Verify route path, method, and `Content-Type: application/json` |
| `404 NOT_FOUND` on a known route | Route registered but resource does not exist; or route has been misspelled | Check `GET /docs` for correct path; verify resource ID |
| `500 INTERNAL_ERROR` | Unhandled server exception | Check API pod logs: `kubectl logs statefulset/arc-api -n arc-platform --since=5m` |
| Response body is `{ statusCode: 500, code: "SQLITE_ERROR" }` | SQL error in route handler (usually a schema mismatch in a route's query) | Check API logs for the specific SQLite error; may indicate a migration or column name bug |

---

## 8. Troubleshooting

**Problem:** Swagger UI at `GET /docs` shows no routes or loads blank.
**Check:** The OpenAPI spec is served from `src/openapi/spec.ts`. If the server can't read `ROUTE_MAP`, the spec will be empty.
**Fix:** Verify the API server started successfully (`kubectl logs statefulset/arc-api -n arc-platform`). If running locally, confirm `npm run dev` completed startup without migration errors.

---

**Problem:** `POST /auth/token` returns `{ ok: false, error: "AUTH_REQUIRED", reason: "Invalid credentials" }`.
**Check:** This is the generic failure for wrong email or password. ARC does not distinguish which field is wrong to prevent enumeration.
**Fix:** Confirm the account exists with correct email. If password was recently changed, use the new password. For forgotten password: `POST /auth/password/request-reset`.

---

**Problem:** A previously-working token returns `401 TOKEN_INVALID`.
**Check:** The token may have been explicitly revoked (by the user revoking all sessions, or admin suspension) rather than naturally expired.
**Fix:** The difference between `TOKEN_EXPIRED` (natural expiry) and `TOKEN_INVALID` (revoked or malformed) is intentional. Re-authenticate to get a new token. If the account is suspended, the new token will also fail.

---

**Problem:** `GET /docs/json` returns an empty `paths` object.
**Check:** `src/openapi/spec.ts` only documents routes that have explicit Fastify schema bindings (35 routes with typed schemas). All other routes appear as path stubs.
**Fix:** This is expected — the spec is partially typed. For complete API exploration, use `GET /docs` (Swagger UI) which shows all routes from `ROUTE_MAP` as stubs, even without full typing.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **ROUTE_MAP** | Canonical list of all 1,262 API routes in `src/routes/routeMap.ts`; defines method, path, and required capability for each route |
| **`sendOk(reply, data)`** | Helper that sends `{ ok: true, data }` with HTTP 200 |
| **`sendError(reply, code, errorCode, reason)`** | Helper that sends `{ ok: false, error, reason }` with the specified HTTP status code |
| **`sendPaginated(reply, items, { total, limit, offset })`** | Helper that sends a paginated list response with `pagination` metadata |
| **`HttpError`** | Throwable error class in `src/utils/response.ts`; carries statusCode, errorCode, and reason |
| **`ApiError`** | Throwable business/policy error with dot-notation code (e.g., `color.missing_profile`) |
| **`errorHandler`** | Global Fastify error handler registered in `server.ts`; converts all thrown errors to the standard envelope |
| **`validation.schema_failed`** | Error code for AJV schema validation failures; `details.field_errors` contains per-field messages |
| **CBAC** | Capability-Based Access Control; capabilities are `cap:surface.action` strings embedded in JWTs |
| **Bearer token** | JWT passed in `Authorization: Bearer <token>` header; required for all non-public routes |
| **Access token** | 15-minute JWT issued on login; carries identity and capabilities |
| **Refresh token** | Long-lived token used to obtain new access tokens without re-logging in |
| **`GET /docs`** | Swagger UI providing interactive API documentation |
| **`GET /docs/json`** | OpenAPI 3.1.0 JSON spec; auto-generated from ROUTE_MAP |
| **`GET /metrics`** | Prometheus scrape endpoint; returns custom ARC counters and gauges |
| **`has_more`** | Boolean in pagination response: `offset + data.length < total`; false when the last page has been reached |
| **`retry_after`** | Seconds to wait before retrying after a 429 response; set by the rate limiter with progressive penalty multiplier |
