---
chapter: 32
title: "Rate Limits & Quotas"
part: "7 — Developer"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 32 — Rate Limits & Quotas

## 1. Overview

ARC applies two independent layers of API throttling:

1. **Request-rate limits** — applied per-request via `@fastify/rate-limit`. Every route on the API is subject to a tier-based limit on requests per minute. Authenticated users are bucketed by their JWT `sub`; unauthenticated callers are bucketed by IP. Progressive penalties apply to callers that repeatedly exceed their limit.

2. **Monthly API quotas** — applied to Developer Portal API keys. Each developer tier has a monthly call budget. Requests via developer keys are counted against this budget. Enterprise tier has an unlimited quota (`-1`).

The two systems are orthogonal: hitting a rate limit blocks a burst; exhausting a monthly quota blocks further calls until the next billing period.

---

## 2. Who Uses This

| Audience | How They Interact |
|----------|-------------------|
| **Third-party developers** | Monitor quota consumption via Developer Portal; read `X-RateLimit-*` headers on every response |
| **Platform engineers** | Tune tier limits via env vars; investigate IP ban escalations |
| **System administrators** | Review auto-banned IPs; adjust developer tier via admin API |
| **Kubernetes / monitoring** | Health probes use the generous `health` tier to avoid false 429s during load |

---

## 3. Architecture

### 3.1 Request-Rate Layer

`@fastify/rate-limit` is registered globally in `src/middleware/security.ts`. It intercepts every request before route handlers run.

**Classification** — `classifyRequest()` maps each request to a tier by URL prefix and HTTP method:

| Tier | Condition |
|------|-----------|
| `health` | `/health*`, `/metrics`, `/metrics/json` |
| `auth` | `/auth/token*`, `/auth/refresh`, `/auth/logout`, `/auth/mfa/*`, `/auth/password/*` |
| `payment` | `POST/PUT/PATCH/DELETE /payments/*`, `POST /marketplace/checkout*` |
| `blockchain` | `/blockchain/mint*`, `/blockchain/retry*` |
| `upload` | `/ops/media/upload*` |
| `compliance` | `/ops/compliance/erasure*`, `/ops/gdpr/*` |
| `write` | Any other `POST`, `PUT`, `PATCH`, `DELETE` |
| `default` | Everything else (primarily `GET` read requests) |

**Keying** — The rate-limit bucket key is composed from tier + caller identity:

- Authenticated caller (valid `Authorization: Bearer <jwt>`): `<tier>:user:<sub>`
- Unauthenticated caller: `<tier>:ip:<ip_address>`

Using JWT `sub` for authenticated callers means the limit follows the user across IP changes (mobile networks, VPNs). The JWT signature is **not** re-verified for rate-limit keying — only decoded — to keep latency minimal.

**Response headers** — all responses include:

| Header | Value |
|--------|-------|
| `X-RateLimit-Limit` | Max requests allowed in the current window |
| `X-RateLimit-Remaining` | Requests remaining in the current window |
| `X-RateLimit-Reset` | Unix timestamp when the window resets |

### 3.2 Progressive Penalties

`PenaltyTracker` escalates the effective retry-after window for IPs that repeatedly hit the limit:

| Rate-Limit Hit Count (within 5 min) | Multiplier | Effective Retry-After (default tier) |
|-------------------------------------|-----------|--------------------------------------|
| 1st hit | 1× | 60 seconds |
| 2nd hit | 2× | 120 seconds |
| 3rd hit | 3× | 180 seconds |
| 4th+ hits | 4× (cap) | 240 seconds |

Penalty state decays after 5 minutes of no further violations. The tracker is keyed by IP regardless of auth state.

After a rate-limit violation, `IpBlocklistService.recordAbuseEvent()` is called. If an IP accumulates ≥50 abuse events within 1 hour, it is auto-banned (see Ch. 27 — Security).

### 3.3 Monthly Quota Layer

Developer API keys are issued via the Developer Portal (see Ch. 18 — Developer Portal). Each key is associated with a developer account on a subscription tier. Every request authenticated via an API key is logged to `api_usage_logs` and deducted from the current month's `quota_remaining` in `api_usage_monthly`.

Quota check flow:
1. Route receives request with `Authorization: Bearer <dev_key>`.
2. `DeveloperPortalService.checkRateLimit(developer_id)` queries `api_usage_monthly` for the current month.
3. If `quota_remaining <= 0` (and tier is not enterprise): return 429.
4. Otherwise: process request, decrement `quota_remaining`.

Enterprise accounts have `monthly_quota = -1` which bypasses quota checks entirely.

---

## 4. Rate Tier Reference

| Tier | Limit | Window | Rationale |
|------|-------|--------|-----------|
| `health` | **200 req/min** | 60 s | Kubernetes liveness/readiness probes must not be blocked |
| `auth` | **10 req/min** | 60 s | Brute-force protection for login, MFA, password reset |
| `payment` | **5 req/min** | 60 s | Financial mutations — checkout, payment state changes |
| `blockchain` | **5 req/min** | 60 s | On-chain operations (mint, retry) — costly and irreversible |
| `upload` | **10 req/min** | 60 s | Media upload — bandwidth protection |
| `compliance` | **5 req/min** | 60 s | GDPR erasure — irreversible, auditable |
| `write` | **30 req/min** | 60 s | General mutations across all other endpoints |
| `default` | **100 req/min** | 60 s | Read endpoints — the common case |

All tier limits are **per bucket** (user or IP + tier combination). A single caller can simultaneously have separate buckets for `default` and `write` tier requests.

---

## 5. Developer Tier Quotas

Quota values are stored in `developer_subscription_plans` and copied to `developer_accounts.monthly_quota` at signup or tier change. Administrators can adjust tier quotas directly in the database or via the Admin Console → Developer Plans without any code deployment.

| Tier | Monthly API Calls | Intended Use | Support |
|------|------------------|-------------|---------|
| `free` | Configurable — check `developer_subscription_plans` table | Personal projects, prototypes | Community forum |
| `starter` | Configurable | Small integrations, hobby applications | Email |
| `professional` | Configurable | Production applications with moderate traffic | Priority |
| `enterprise` | **Unlimited** (`monthly_quota = -1`) | High-volume, mission-critical integrations | Dedicated CSM |

**Checking current tier quotas:**

```sql
SELECT plan_name, monthly_quota, rate_limit_per_second, price_monthly_cents
FROM developer_subscription_plans
ORDER BY monthly_quota ASC;
```

**Checking a specific developer account's current quota:**

```
GET /api/developers/:developerId/rate-limit
Authorization: Bearer <admin_token>
```

Returns `{ allowed: boolean, quotaRemaining: number }`. `quotaRemaining: -1` = enterprise (unlimited).

**Overage tracking** — `api_usage_monthly.overage_requests` counts requests after quota exhaustion. `overage_cost_cents` records any overage charges per the plan's billing configuration. Overage billing is plan-specific and may be zero (hard cutoff) or metered (pay-per-call above quota).

**Monthly reset** — `api_usage_monthly` is keyed by `(developer_id, year, month)`. The first request of each calendar month creates a new row with `quota_remaining = developer.monthly_quota`. Prior months' rows are retained for billing history. Enterprise accounts (`monthly_quota = -1`) skip the quota decrement entirely.

---

## 6. Interface Walkthrough

### 6.1 Reading Rate Limit Headers

Every API response includes the three rate-limit headers:

```bash
curl -i https://api.arc.example.com/v1/master-assets \
  -H "Authorization: Bearer $TOKEN"

# Response headers:
# X-RateLimit-Limit: 100
# X-RateLimit-Remaining: 87
# X-RateLimit-Reset: 1743840060
```

Parse `X-RateLimit-Reset` as a Unix timestamp to know exactly when the window resets.

### 6.2 Handling 429 Responses

```json
{
  "ok": false,
  "error": "RATE_LIMIT_EXCEEDED",
  "reason": "Too many requests. Please try again in 120 seconds.",
  "retry_after": 120
}
```

Clients should:
1. Read the `retry_after` field (seconds).
2. Back off for at least that duration before retrying.
3. Implement exponential backoff for repeated 429s — progressive penalties mean fixed-interval retry will escalate the ban window.

### 6.3 Checking Developer Quota

```
GET /api/developers/:developerId/rate-limit
Authorization: Bearer <admin_token>
```

Returns `{ allowed: boolean, quotaRemaining: number }`. `-1` indicates unlimited (enterprise).

Developers can also view their quota on the Developer Portal dashboard.

---

## 7. Configuration

### 7.1 Environment Variables

| Variable | Default | Effect |
|----------|---------|--------|
| `RATE_LIMIT_MAX` | `100` | Overrides the `default` tier max; does not affect other tiers |
| `RATE_LIMIT_WINDOW` | `60000` | Overrides the window (ms) for **all** tiers |
| `RATE_LIMIT_ALLOW_LIST` | `""` | Comma-separated IPs exempt from rate limiting |

Tier-specific limits (`auth`, `payment`, etc.) can only be changed via code in `security.ts` (the `RATE_TIERS` constant). `RATE_LIMIT_MAX` only modifies the `default` tier.

### 7.2 Allow List

IPs in `RATE_LIMIT_ALLOW_LIST` bypass rate limiting entirely. Use for trusted internal services (CI runners, monitoring scrapers, internal microservices that call the API directly).

```bash
RATE_LIMIT_ALLOW_LIST=10.0.0.5,10.0.0.6
```

Loopback addresses (`127.0.0.1`, `::1`) are always exempt from **IP blocklist** enforcement but are still subject to rate limiting unless in the allow list.

---

## 8. Error Reference

### Rate-Limit and Quota Errors

| HTTP Status | Error | Condition |
|-------------|-------|-----------|
| `429 Too Many Requests` | `RATE_LIMIT_EXCEEDED` | Request-rate limit exceeded for the current bucket |
| `429 Too Many Requests` | `Rate limit exceeded` (Developer Portal key) | Monthly quota exhausted for the developer account |
| `403 Forbidden` | `IP_BLOCKED` | Caller IP is in the blocklist (auto-ban from repeated violations) |

**429 rate-limit response:**

```json
{
  "ok": false,
  "error": "RATE_LIMIT_EXCEEDED",
  "reason": "Too many requests. Please try again in 60 seconds.",
  "retry_after": 60
}
```

**429 developer quota response (Developer Portal routes):**

```json
{
  "success": false,
  "error": "Rate limit exceeded",
  "quota_remaining": 0
}
```

Note: developer quota 429s use `{ success, error }` envelope (Developer Portal convention) rather than `{ ok, error }` (main API convention).

---

## 9. Troubleshooting

**Unexpectedly hitting the `auth` limit (10 req/min)**

Auth-tier routes include all of: `/auth/token`, `/auth/refresh`, `/auth/logout`, `/auth/mfa/*`, `/auth/password/*`. A service that re-authenticates or refreshes tokens on every request will hit this quickly. Cache tokens and only refresh near expiry.

**`X-RateLimit-Remaining` shows 0 but no 429 yet**

`@fastify/rate-limit` sends the 429 on the request that *exceeds* the limit. `Remaining: 0` means the next request will trigger the 429. Pause before the next call.

**Same user getting different limits from different nodes**

The rate-limit store is in-memory per pod. In a multi-pod deployment, a user's 100 req/min limit is effectively `100 × pod_count`. This is by design — the rate limit is a per-instance soft ceiling that protects individual pod resources. If absolute rate limiting is needed across the cluster, replace the in-memory store with a Redis adapter.

**Developer quota not resetting at month boundary**

Monthly quota is tracked in `api_usage_monthly` keyed by `(developer_id, year, month)`. The new month's row is created on the first request of the month with `quota_remaining = developer.monthly_quota`. If usage from the previous month's row is being read, check that the `year/month` calculation in `DeveloperPortalService.updateMonthlyUsage()` matches the server's UTC clock.

**Auto-banned IP in the allow list**

The allow list exempts from *rate limiting* but not from the *IP blocklist*. An IP in the allow list can still be auto-banned if it triggers abuse events. To clear an auto-ban, remove it via the admin security panel (see Ch. 27 — Security) or directly via `DELETE /v1/ops/security/blocklist/:ip`.

---

## 10. Glossary

| Term | Definition |
|------|-----------|
| **Rate tier** | Named bucket classification (health, auth, payment, blockchain, upload, compliance, write, default) that determines the per-minute request limit |
| **Bucket key** | The composite key used for rate-limit accounting: `<tier>:user:<sub>` for authenticated callers or `<tier>:ip:<ip>` for unauthenticated |
| **Window** | The sliding time period (default: 60 seconds) over which the request count is measured |
| **`X-RateLimit-Limit`** | Response header: maximum requests allowed in the current window for this bucket |
| **`X-RateLimit-Remaining`** | Response header: requests remaining before a 429 is returned |
| **`X-RateLimit-Reset`** | Response header: Unix timestamp when the current window expires and the counter resets |
| **Progressive penalty** | Per-IP multiplier applied to `retry_after` when a caller repeatedly exceeds its limit; escalates 1×→2×→3×→4× within a 5-minute window |
| **`PenaltyTracker`** | In-memory store tracking rate-limit hit counts per IP for progressive penalty calculation |
| **Monthly quota** | The total API calls a developer account may make in a calendar month; tracked in `api_usage_monthly` |
| **`quota_remaining`** | Integer field in `api_usage_monthly`; decremented on each successful API call; `-1` = unlimited (enterprise) |
| **Overage** | Requests made after `quota_remaining` reaches 0; tracked in `overage_requests` and billed per plan configuration |
| **Allow list** | Env-configured list of IPs (`RATE_LIMIT_ALLOW_LIST`) exempt from rate limiting entirely |
| **Auto-ban** | Automatic IP block triggered when an IP accumulates ≥50 abuse events in 1 hour; escalates from 24h to 7d to permanent (see Ch. 27) |
