---
chapter: 27
title: "Security"
part: "6 — Administration"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 27 — Security

**Part:** 6 — Administration | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

ARC's security model is enforced at multiple layers from the network edge to the database:

1. **JWT authentication** — 15-minute access tokens with CBAC (160+ fine-grained capabilities). Refresh tokens for session continuity.
2. **Token revocation** — Two-layer: JTI blacklist for individual tokens; iat-based blanket revocation for "log out all sessions."
3. **IP blocklist** — Persistent block list (SQLite-backed, in-memory cache) with auto-ban escalation driven by abuse event counting.
4. **Rate limiting** — 8 tiers, per-user (JWT subject) or per-IP, with progressive penalties for repeat offenders.
5. **Security headers** — `@fastify/helmet` enforcing CSP, HSTS, and related headers.
6. **Input validation** — Server-side validators for UUIDs, filenames, emails, pagination, USD amounts, capability strings, and ISO dates.
7. **Request size limits** — 10 MB maximum for non-multipart request bodies.

All layers are implemented as a single Fastify plugin (`src/middleware/security.ts`) registered at the root scope of the API server.

---

## 2. Who Uses It

| Role | Activities |
|------|-----------|
| ARC administrator | Manually blocks / unblocks IPs, reviews abuse events, manages token revocations |
| On-call engineer | Investigates `IP_BLOCKED` or `RATE_LIMIT_EXCEEDED` patterns in logs, escalates bans |
| Developer | Uses `validators` helpers for input sanitization, calls `revokeAllForPerson()` on account suspension |

End users are affected by rate limits and IP blocks but do not configure them.

---

## 3. Architecture

```
Incoming HTTP request
       │
       ▼
[IP Blocklist check]         — onRequest hook; O(1) in-memory Set; loopback exempt
       │ blocked → 403 IP_BLOCKED
       ▼
[@fastify/rate-limit]        — Per-user (JWT sub) or per-IP keying; 8 tiers
       │ exceeded → 429 RATE_LIMIT_EXCEEDED (with penalty multiplier)
       │             → PenaltyTracker records hit; IpBlocklistService.recordAbuseEvent()
       │             → autoBlockCheck(): if >50 abuse events/hr → auto-ban escalation
       ▼
[@fastify/helmet]            — Security headers: CSP, HSTS, X-Frame-Options, etc.
       ▼
[CORS onSend hook]           — Ensures CORS headers present on error responses
       ▼
[Body size check]            — preHandler; rejects non-multipart bodies > 10MB
       ▼
[Auth plugin]                — Verifies JWT, checks JTI blacklist, checks iat revocation
       ▼
Route handler

Supporting services (decorated on Fastify root):
  src/services/ipBlocklist.ts     — ip_blocklist + abuse_events tables; in-memory Set cache
  src/services/tokenBlacklist.ts  — token_blacklist + person_revocations tables; in-memory Set + Map
```

---

## 4. Interface Walkthrough

### Rate Limiting

**8 tiers** — classified by `classifyRequest()` based on URL and HTTP method:

| Tier | Limit | Routes |
|------|-------|--------|
| `health` | 200/min | `/health/*`, `/metrics`, `/metrics/json` |
| `auth` | 10/min | `/auth/token`, `/auth/password/*`, `/auth/refresh`, `/auth/logout`, `/auth/mfa/*` |
| `payment` | 5/min | `/marketplace/checkout`, `POST/PUT/PATCH/DELETE /payments/*` |
| `blockchain` | 5/min | `/blockchain/mint`, `/blockchain/retry` |
| `upload` | 10/min | `/ops/media/upload` |
| `compliance` | 5/min | `/ops/compliance/erasure`, `/ops/gdpr/*` |
| `write` | 30/min | All other `POST`, `PUT`, `PATCH`, `DELETE` |
| `default` | 100/min | All `GET` requests and anything not matched above |

**Rate limit key:** Hybrid per-user/per-IP. When the request carries a `Bearer` JWT, the `sub` claim is extracted (without signature verification — for rate-limit keying only) and the key is `{tier}:user:{sub}`. Unauthenticated requests key on `{tier}:ip:{ip}`.

**Rate limit headers** returned on every response:
- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`

**Override via env:** `RATE_LIMIT_MAX` overrides the `default` tier max. `RATE_LIMIT_WINDOW` overrides all tier windows. `RATE_LIMIT_ALLOW_LIST` (comma-separated IPs) exempts those IPs entirely.

### Progressive Penalties

`PenaltyTracker` tracks per-IP rate-limit hit counts. Each hit increases the `retry_after` value returned in the 429 response:

| Hits | `retry_after` multiplier |
|------|--------------------------|
| 1st hit | 1× (normal TTL) |
| 2nd hit | 2× |
| 3rd hit | 3× |
| 4+ hits | 4× (capped) |

Hit counts decay after 5 minutes of no new violations. The tracker is purely in-memory (resets on restart).

### IP Blocklist

`IpBlocklistService` combines a SQLite `ip_blocklist` table with an in-memory `Set` cache for O(1) `isBlocked()` checks.

**Manual block:** Administrators call `block(ip, reason, blockedBy, opts)` where reason is one of `'manual' | 'rate_limit' | 'abuse' | 'geographic'`. Optional `expiresAt` for timed blocks; null = permanent.

**Auto-ban escalation:** Triggered by `autoBlockCheck(ip)` called on every rate-limit violation:

| Abuse events in 1h | Action |
|-------------------|--------|
| > 50 (first trigger) | 24-hour block |
| > 50 (second trigger) | 7-day block |
| > 50 (third trigger) | Permanent block |

Abuse events are stored in `abuse_events` table and include the endpoint that was abused.

**Loopback exempt:** `127.0.0.1`, `::1`, `::ffff:127.0.0.1` are never blocked regardless of blocklist state.

### Token Revocation

`TokenBlacklistService` provides two revocation mechanisms:

**JTI blacklist** — Revokes a specific issued token:
```
revoke(jti, personId, expiresAt, reason)
```
The JTI is stored in `token_blacklist` and added to the in-memory `Set`. Every auth check calls `isRevoked(jti)` — O(1).

**Blanket revocation** — Invalidates all tokens for a person issued before a given timestamp:
```
revokeAllForPerson(personId, reason)
```
Writes to `person_revocations` (personId, revoked_all_before = now). Every auth check calls `isRevokedByTimestamp(personId, iat)`. Any token whose `iat` is earlier than `revoked_all_before` is rejected — O(1) Map lookup. This closes the gap where tokens with unknown JTIs would otherwise remain valid after account suspension.

### Security Headers

`@fastify/helmet` enforces the following on all API responses:

**Content Security Policy (CSP):**

| Directive | Value |
|-----------|-------|
| `default-src` | `'self'` |
| `style-src` | `'self' 'unsafe-inline'` |
| `script-src` | `'self' 'unsafe-inline'` |
| `img-src` | `'self' data: https:` |
| `connect-src` | `'self'` |
| `font-src` | `'self'` |
| `object-src` | `'none'` |
| `media-src` | `'self'` |
| `frame-src` | `'none'` |
| `report-uri` | `/ops/security/csp-report` |

CSP violations are reported to `POST /ops/security/csp-report` (send as `application/json`).

**HSTS:** `max-age=31536000; includeSubDomains; preload` (1-year, subdomains, browser preload eligible).

**Cross-origin embedder policy:** Disabled (`crossOriginEmbedderPolicy: false`) to allow embedding in admin tools.

### Input Validators

`validators` object exported from `src/middleware/security.ts`:

| Validator | What it checks |
|-----------|---------------|
| `isValidUUID(str)` | RFC 4122 UUID format |
| `isValidFilename(filename)` | Blocks `..`, `/`, `\\`, null bytes; max 255 chars |
| `isValidExtension(filename, allowed)` | Extension in allowlist |
| `sanitizeString(str)` | Strips `<>`, `javascript:`, `on*=` event handlers; trims; max 10,000 chars |
| `isValidEmail(email)` | Basic `@` format check; max 320 chars |
| `isValidNumber(value, min, max)` | Finite number within optional range |
| `validatePagination(limit, offset)` | limit 1–1000, offset ≥ 0 |
| `isValidUSD(amount)` | Non-negative, ≤$1,000,000, max 2 decimal places |
| `isValidCapability(cap)` | Pattern `^cap:[a-z_]+\.[a-z_]+\.[a-z_]+$` |
| `isValidISODate(dateStr)` | Full ISO 8601 (`date.toISOString() === dateStr`) |

---

## 5. Key Workflows

### Workflow 1 — Manually Blocking an IP

Via the admin portal `IpBlocklistService` or directly via admin API:

```bash
# POST /ops/security/blocklist
{
  "ip_address": "1.2.3.4",
  "reason": "manual",
  "note": "Reported by abuse team — scraping artwork at high rate",
  "expires_at": "2026-05-05T00:00:00.000Z"   # null for permanent
}
```

The service updates the `ip_blocklist` table and refreshes the in-memory `Set` cache. The block takes effect on the next request from that IP.

### Workflow 2 — Revoking a User's Sessions

When an account is suspended or compromised:

1. Call `TokenBlacklistService.revokeAllForPerson(personId, reason)`.
2. This writes a `person_revocations` entry with `revoked_all_before = now()`.
3. All tokens issued before that timestamp are immediately rejected on next use — no need to enumerate active JTIs.
4. New login with valid credentials issues a new token with `iat > revoked_all_before`, which passes the check.

### Workflow 3 — Investigating Rate Limit Abuse

1. Search API logs for `"Rate limit exceeded"` with structured fields: `ip`, `url`, `tier`, `penalty_multiplier`.
2. If `penalty_multiplier` is 4 (max), the IP has been hitting limits repeatedly. Check `abuse_events` table:
   ```sql
   SELECT ip_address, event_type, endpoint, occurred_at
   FROM abuse_events
   WHERE ip_address = '1.2.3.4'
   ORDER BY occurred_at DESC LIMIT 20;
   ```
3. If auto-ban has not triggered (< 50 events/hr), manually block via Workflow 1.
4. If the rate limit hit is a legitimate client that needs a higher allowance, add the IP to `RATE_LIMIT_ALLOW_LIST`.

### Workflow 4 — Responding to a CSP Violation Report

CSP violations are POSTed to `/ops/security/csp-report`. The payload contains the violated directive, the blocked URI, and the source file.

1. Review the report in the request logs (all CSP report POSTs are logged by the request logger).
2. If the blocked resource is legitimate (e.g., a new CDN domain needed for a feature), update the CSP directive in `src/middleware/security.ts`.
3. If the blocked content looks like an injection attempt, review the route or user input that triggered it.

### Workflow 5 — Reviewing Automatic Bans

```sql
-- Active auto-bans
SELECT ip_address, reason, blocked_at, expires_at, hit_count, last_hit_at
FROM ip_blocklist
WHERE reason = 'abuse' OR reason = 'rate_limit'
ORDER BY blocked_at DESC;

-- Abuse event counts per IP in last 24h
SELECT ip_address, COUNT(*) AS events, MAX(occurred_at) AS last_seen
FROM abuse_events
WHERE occurred_at > datetime('now', '-1 day')
GROUP BY ip_address
ORDER BY events DESC LIMIT 20;
```

Unblock if the ban was triggered by a misconfigured client or monitoring tool:
```bash
# DELETE /ops/security/blocklist/:ip
```

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `RATE_LIMIT_MAX` | Env var | `100` | Override `default` tier max requests per window |
| `RATE_LIMIT_WINDOW` | Env var | `60000` | Override all tier windows (ms) |
| `RATE_LIMIT_ALLOW_LIST` | Env var | (empty) | Comma-separated IPs exempt from rate limiting |
| `CORS_ORIGIN` | Env var | (empty) | Comma-separated allowed origins; empty = all blocked in production, all allowed in dev |
| Auto-ban threshold | `ipBlocklist.ts` | `50` | Abuse events per hour before auto-ban triggers |
| Auto-ban window | `ipBlocklist.ts` | `3,600,000ms` | Rolling window for auto-ban event counting |
| Auto-ban escalation | `ipBlocklist.ts` | `24h → 7d → permanent` | Ban duration escalation after repeated triggers |
| Penalty decay | `security.ts PenaltyTracker` | `300,000ms` (5 min) | Time after last hit before penalty count resets |
| Body size limit | `security.ts` | `10MB` | Max non-multipart request body |
| HSTS max-age | `security.ts helmet config` | `31,536,000` (1 year) | HSTS cache duration |
| CSP report endpoint | `security.ts helmet config` | `/ops/security/csp-report` | CSP violation report receiver |

**Rate tiers (all windows = 60 seconds by default):**

| Tier | Max/min |
|------|---------|
| `health` | 200 |
| `auth` | 10 |
| `payment` | 5 |
| `blockchain` | 5 |
| `upload` | 10 |
| `compliance` | 5 |
| `write` | 30 |
| `default` | 100 |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `403 IP_BLOCKED` — "Your IP address has been blocked" | IP is on the blocklist (manual or auto-ban) | Review via admin portal; unblock if false positive |
| `429 RATE_LIMIT_EXCEEDED` — "Too many requests. Please try again in N seconds." | Request tier limit exceeded | Wait `retry_after` seconds; for legitimate high-volume integrations, add IP to `RATE_LIMIT_ALLOW_LIST` |
| `401 Unauthorized` on a valid-looking token | Token JTI is blacklisted, or token was issued before `revoked_all_before` | Issue new token via login; if session was revoked intentionally, re-authenticate |
| `400` on CSP report POST | Content-Type was `application/csp-report` (browser default) instead of `application/json` | `POST /ops/security/csp-report` requires `Content-Type: application/json`; some browsers send the wrong type |
| `400 Bad Request` on request body > 10MB | Non-multipart body exceeds size limit | Split the request; for file uploads, use the multipart endpoint which has its own limit via `@fastify/multipart` |
| `413` from nginx before reaching API | Nginx ingress `body-size` annotation is smaller than the request | See Chapter 24 — Infrastructure for nginx body-size configuration |

---

## 8. Troubleshooting

**Problem:** Legitimate monitoring system was auto-banned.
**Check:** Look in `ip_blocklist` and `abuse_events` for the monitoring IP. Rate-limited health probes hitting the `auth` or `write` tier (wrong URL) will accumulate events faster than expected.
**Fix:** Add the monitoring IP to `RATE_LIMIT_ALLOW_LIST` env var. Unblock immediately via admin API: `DELETE /ops/security/blocklist/{ip}`. Verify the monitoring tool is hitting `/health/live` (health tier, 200/min), not auth endpoints.

---

**Problem:** All users getting `401 Unauthorized` after a `revokeAllForPerson` call.
**Check:** If `revokeAllForPerson` was called with a wrong `personId` (e.g., a system account ID), it may have revoked tokens for a widely-used service account.
**Fix:** The `person_revocations` table stores the timestamp. Check which `person_id` was revoked and when. If incorrect, delete the `person_revocations` row and refresh the service's in-memory `revocationMap` cache (requires API restart or `refreshCache()` call).

---

**Problem:** CORS errors on API responses from the admin portal.
**Check:** The security plugin's `onSend` hook adds CORS headers for origins in `CORS_ORIGIN`. If the env var is not set in production, no CORS headers are added and browser requests from admin portal origins will fail.
**Fix:** Set `CORS_ORIGIN` to the comma-separated list of portal origins (e.g., `https://admin.arc.io,https://marketplace.arc.io`). The `@fastify/cors` plugin is registered in `server.ts`; the `onSend` hook in security.ts is a fallback for error responses.

---

**Problem:** Auto-ban triggered on developer's IP during load testing.
**Check:** Load tests against auth endpoints (10/min tier) or payment endpoints (5/min tier) will rapidly accumulate abuse events. 50 events/hr is a low threshold for a load test hitting at 100 req/s.
**Fix:** Add the test IP to `RATE_LIMIT_ALLOW_LIST` before running load tests. Unblock with `DELETE /ops/security/blocklist/{ip}` after the auto-ban fires.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **JWT** | JSON Web Token; ARC issues 15-minute signed access tokens containing the user's person ID and capabilities |
| **CBAC** | Capability-Based Access Control; 160+ fine-grained `cap:*` strings embedded in JWT claims |
| **JTI** | JWT ID; unique identifier per token used for point-revocation in the `token_blacklist` table |
| **`isRevoked(jti)`** | O(1) in-memory Set check for blacklisted JTIs |
| **Blanket revocation** | `revokeAllForPerson()` — records a timestamp; any token issued before that timestamp is rejected for that person |
| **`person_revocations`** | SQLite table mapping person_id → `revoked_all_before` timestamp |
| **Rate tier** | Named rate limit class applied to a request based on URL and method; determines `max` requests per window |
| **Hybrid rate-limit key** | `{tier}:user:{jwt_sub}` for authenticated, `{tier}:ip:{ip}` for anonymous |
| **PenaltyTracker** | In-memory tracker that multiplies `retry_after` (1×→4×) for IPs that repeatedly exceed rate limits |
| **Auto-ban escalation** | Automatic IP block triggered at 50 abuse events/hour; duration escalates: 24h → 7d → permanent |
| **`ip_blocklist`** | SQLite table of blocked IPs with reason, duration, and hit count |
| **`abuse_events`** | SQLite table recording rate-limit violations and blocked request attempts per IP |
| **CSP** | Content Security Policy; HTTP header restricting which resources the browser may load |
| **`report-uri`** | CSP directive pointing violation reports to `POST /ops/security/csp-report` |
| **HSTS** | HTTP Strict Transport Security; tells browsers to always use HTTPS for this domain for 1 year |
| **`sanitizeString()`** | Input helper that strips `<>`, `javascript:`, `on*=` event handlers, and trims to 10,000 chars |
| **`isValidFilename()`** | Input helper blocking path traversal (`..`), separators, null bytes, and filenames over 255 chars |
| **`RATE_LIMIT_ALLOW_LIST`** | Env var: comma-separated IP addresses that bypass all rate limiting |
