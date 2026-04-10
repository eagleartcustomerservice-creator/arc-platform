---
chapter: 03
title: "Auth & Permissions"
part: "0 — Overview"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 03 — Auth & Permissions

**Part:** 0 — Overview | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

ARC uses two complementary authorization systems running in parallel: **JWT-based authentication** for identity, and **Capability-Based Access Control (CBAC)** for permissions. Every authenticated request carries a signed JWT that encodes the actor's identity and their full set of capability strings. The backend verifies the token and checks the required capability for each route before the handler runs — no database lookup needed per request.

On top of this, three additional access-control layers protect specific surfaces: **IP blocklisting** blocks known abusive addresses before any auth check, **tiered rate limiting** defends against brute-force and abuse, and **admin session management** enforces timeout and concurrency limits for administrator accounts.

---

## 2. Who Uses It

| Role | Relevant Auth Concern |
|------|----------------------|
| **Administrator** | Managing roles, capabilities, IP whitelist, and session policy |
| **Operator** | Logging in, understanding what actions their capabilities permit |
| **Developer** | Adding capabilities to new routes; wiring ROUTE_MAP entries |
| **Artist / Creator** | Cookie-based session login via the Artist Portal |
| **New Team Member** | Understanding how capabilities are structured and assigned |

---

## 3. Architecture

### Authentication Flow

```
Client                          Fastify Backend
  │                                   │
  │  POST /v1/auth/token              │
  │  { email, password, [mfa_code] }  │
  │ ─────────────────────────────────►│
  │                                   │  1. Argon2-verify password
  │                                   │  2. Check lockout (5 failed → 15 min block)
  │                                   │  3. Verify MFA code if enrolled
  │                                   │  4. Build capability list from role(s)
  │                                   │  5. Sign JWT (HS256, 15-minute expiry)
  │                                   │  6. Mint refresh token → store SHA-256 hash
  │  { token, refresh_token, actor }  │
  │ ◄───────────────────────────────���─│
  │                                   │
  │  GET /v1/any-protected-route      │
  │  Authorization: Bearer <token>    │
  │ ─────────────────────────────────►│
  │                                   │  1. Extract + verify JWT signature
  │                                   │  2. Check JTI against token blacklist
  │                                   │  3. Look up required cap in ROUTE_MAP
  │                                   │  4. Check actor.caps includes required cap
  │  200 OK (or 401/403)              │
  │ ◄─────────────────────────────────│
```

### JWT Structure

The JWT payload contains:

```json
{
  "sub": "person-uuid",
  "jti": "unique-token-id",
  "roles": ["operator"],
  "caps": ["cap:ops.master_assets.read", "cap:ops.master_assets.create", "..."],
  "iat": 1712000000,
  "exp": 1712000900
}
```

The `caps` array is embedded directly in the token — there is no per-request database lookup. The `maxHeaderSize` on the Fastify instance is set to 32 KB specifically to accommodate admin JWTs which can be ~17 KB with all 160+ capabilities encoded.

### CBAC: Capabilities and Roles

Capabilities follow a three-part naming scheme: `cap:<domain>.<resource>.<action>`.

Examples:
- `cap:ops.master_assets.read` — read master asset records
- `cap:eagle.print_jobs.manage` — manage print jobs in Eagle
- `cap:cms.sessions.create` — create Chroma Master Studio sessions
- `cap:arc.trust_gate.admin` — administer the ARC Trust Gate

**Roles** are named bundles of capabilities. An actor is assigned one or more roles; the JWT encodes the union of all capabilities from all assigned roles.

### Roles Reference

| Role | Description | Capability Scope |
|------|-------------|-----------------|
| `admin` | Full platform access | All 160+ capabilities |
| `operator` | Primary daily operator | ~120 capabilities across ops, eagle, chroma, arc, billing, EFOS |
| `auditor` | Read-only audit access | All `*.read` capabilities; no write or admin |
| `user` | Buyer / marketplace user | Auth self-management + marketplace cart/checkout/orders |
| `artist` | Creator | Own asset management, CMA documents, booking, marketplace listing |
| `artist_established` | Established artist tier | Adds print order creation |
| `artist_master` | Master artist tier | Adds `ops:master_assets.admin` |
| `artist_legendary` | Legendary artist tier | Adds `ops:master_assets.admin` |
| `lab_technician` | Print lab staff | Lab queue, Eagle print jobs, EFOS RIP, color management |
| `capture_operator` | Studio capture staff | Chroma intake, capture sessions |
| `fulfillment_admin` | Fulfillment operations | Print orders, provider API |
| `facility_manager` | Print facility manager | EFOS config, transport admin |
| `certification_admin` | Asset certification staff | Certification create/update/revoke |
| `licensing_admin` | Licensing manager | ARC licensing, contracts, signatures |
| `marketplace_admin` | Marketplace operations | Listings admin, marketplace settle |
| `platform_admin` | Platform-wide admin (subset of admin) | Verification network, passport, ETL |

Multiple roles can be assigned to one actor. The JWT embeds the union of all their capabilities.

### Capability Domains

| Domain prefix | Area covered |
|--------------|-------------|
| `cap:ops.*` | Master assets, capture, certifications, tokens, listings, print orders, financials, blockchain, metrics |
| `cap:eagle.*` | Print jobs, presets, print agent |
| `cap:efos.*` | RIP engine, color governance, ICC profiles, derivative resize, channelset registry |
| `cap:chroma.*` | Booking, availability |
| `cap:cms.*` | Chroma Master Studio sessions, renders, graphs, exports, scorecards, incidents, recipes |
| `cap:cma.*` | Chroma Master Artist documents, versions, exports |
| `cap:arc.*` | Trust gate, rights ledger, passport, utility schedule, licensing deals, contracts |
| `cap:marketplace.*` | Cart, checkout, orders, wishlist, collector dashboard |
| `cap:auth.*` | Self-read, wallet, password, sessions, MFA |
| `cap:payments.*` / `cap:payouts.*` | Payment processing, payouts, refunds, ledger, disputes |
| `cap:enterprise.*` | Enterprise licenses, clients, usage, subscriptions, reports |
| `cap:developer.*` | API keys, webhooks, usage, rate limits, tickets |
| `cap:analytics.*` | Data lake queries, dashboards |
| `cap:compliance.*` | GDPR export/erasure, user data |
| `cap:ml.*` | ML model reads, retraining, defect detection, recommendations |
| `cap:ai_metadata.*` | Vision analysis, quality scoring |
| `cap:billing.*` | Invoices, credit notes, estimates, reconciliation, dunning |
| `cap:passport.*` | Asset passport issuance and admin |
| `cap:evidence.*` | Evidence bundles, fingerprints |
| `cap:partner_keys.*` | ATP partner SDK keys |
| `cap:etl.*` | ETL control plane admin |

### Rate Limiting

Every request is classified into a rate tier before auth runs. The tier determines the request limit per 60-second window:

| Tier | Limit | Applies to |
|------|-------|-----------|
| `health` | 200/min | `/health`, `/metrics` — Kubernetes probes |
| `auth` | 10/min | Login, token refresh, logout, password, MFA endpoints |
| `payment` | 5/min | Checkout, payment mutations |
| `blockchain` | 5/min | NFT mint and retry |
| `upload` | 10/min | Media file uploads |
| `compliance` | 5/min | GDPR erasure, compliance exports |
| `write` | 30/min | All other POST/PUT/PATCH/DELETE |
| `default` | 100/min | All GET requests and unclassified routes |

**Rate-limit keys** are hybrid: per-user (`tier:user:<sub>`) when a Bearer JWT is present, per-IP (`tier:ip:<address>`) otherwise. The JWT `sub` is decoded without signature verification for keying only — worst case for a forged token is an isolated rate-limit bucket, no security impact.

**Progressive penalties:** Each time a client is rate-limited, a penalty multiplier applies to the retry-after window: 1× → 2× → 3× → 4× (capped). Repeat offenders wait progressively longer before retrying.

**Auto-block escalation:** Rate-limit violations are fed to the IP blocklist service. The blocklist service can automatically block an IP after a configurable number of abuse events.

Rate-limit headers on all responses:
- `x-ratelimit-limit` — Maximum requests allowed in the window
- `x-ratelimit-remaining` — Requests remaining
- `x-ratelimit-reset` — Unix timestamp when the window resets

### Security Headers (Helmet)

Every response includes:
- `Content-Security-Policy` — `default-src 'self'`; inline styles/scripts allowed; no frame embedding
- `Strict-Transport-Security` — 1-year HSTS with `includeSubDomains` and `preload`
- `X-Frame-Options` — DENY (via frameSrc: none in CSP)
- `X-Content-Type-Options` — nosniff
- CSP violations reported to `/ops/security/csp-report`

### Creator Session Auth (Cookie-Based)

The Artist Portal uses an alternative auth flow: cookie-based sessions managed by `creatorSessionManager`. Artists log in via `POST /v1/creator-auth/login`, which sets an HTTP-only signed cookie instead of returning a JWT. The `creatorSessionPlugin` validates this cookie on each request to artist-facing routes.

This session type does not use CBAC — the creator session carries a fixed set of artist permissions. It is separate from the JWT flow and cannot be used for operator or admin access.

### Admin Session Management

Admin actors (roles `admin`, `operator`, `auditor`) are subject to additional session controls:

- **Session timeout:** Configurable idle timeout — the session is invalidated if no request is made within the window
- **Concurrency limit:** An admin account can have at most N active sessions simultaneously; new logins beyond the limit invalidate the oldest session
- **Session revocation:** Admin can revoke all sessions for an actor via `POST /v1/auth/revoke-all-sessions`

---

## 4. Interface Walkthrough

### Admin Console — Role Management

Administrators assign roles to actors via the Admin Console. The roles panel shows:
- All actors with their current roles
- A role editor: add/remove roles from an actor's profile
- The resulting capability list (auto-computed, read-only)
- Last login time and active session count

### IP Whitelist (Admin Console → Security)

The IP whitelist restricts admin API access to specific IP ranges. Any request to admin routes from an IP not in the whitelist is rejected before auth. Entries can be added, removed, and assigned a reason and expiry.

### Auth Endpoints Summary

| Method | Path | Capability required | Description |
|--------|------|--------------------|-|
| `POST` | `/v1/auth/token` | None (public) | Log in with email + password |
| `POST` | `/v1/auth/refresh` | None (public) | Exchange refresh token for new JWT |
| `POST` | `/v1/auth/logout` | None (public) | Invalidate current JWT (JTI blacklist) |
| `GET` | `/v1/auth/me` | `cap:auth.me.read` | Get current actor profile |
| `POST` | `/v1/auth/password/rotate` | `cap:auth.password.write` | Change own password |
| `POST` | `/v1/auth/password/request-reset` | None (public) | Request password reset email |
| `POST` | `/v1/auth/password/reset` | None (public) | Complete password reset with token |
| `POST` | `/v1/auth/mfa/setup` | `cap:auth.mfa.write` | Enroll in TOTP MFA |
| `POST` | `/v1/auth/mfa/verify-setup` | `cap:auth.mfa.write` | Confirm MFA enrollment |
| `POST` | `/v1/auth/mfa/verify` | None (mid-login) | Submit TOTP code during login |
| `DELETE` | `/v1/auth/mfa` | `cap:auth.mfa.write` | Disable MFA |
| `GET` | `/v1/auth/sessions` | `cap:auth.sessions.read` | List active sessions |
| `POST` | `/v1/auth/revoke-all-sessions` | `cap:auth.sessions.revoke` | Revoke all sessions for current actor |
| `PATCH` | `/v1/auth/wallet` | `cap:auth.wallet.write` | Bind an Ethereum wallet address |

---

## 5. Key Workflows

### Workflow 1 — Actor Logs In

1. Client sends `POST /v1/auth/token` with `{ email, password }`
2. Backend verifies the Argon2 password hash
3. If the actor has exceeded 5 failed attempts in the past 15 minutes → `423 Locked` response
4. If MFA is enrolled → `202 Accepted` with `{ mfa_required: true, session_token }`; client submits TOTP code via `POST /v1/auth/mfa/verify`
5. Backend builds the capability list from the actor's roles (union of all role capability arrays)
6. JWT is signed with 1-hour expiry; refresh token is minted and its SHA-256 hash stored
7. Response: `{ token, refresh_token, actor: { id, full_name, roles, caps } }`
8. Portal redirects to the appropriate URL based on roles:
   - `capture_operator` / `qc_inspector` → Chroma
   - `lab_technician` / `fulfillment_admin` / `facility_manager` → Eagle
   - `platform_admin` / `certification_admin` / `licensing_admin` / `marketplace_admin` → ARC (arc-portal)
   - `artist` → Artist Portal
   - Default → Marketplace

### Workflow 2 — Token Refresh

1. When the JWT expires, the client sends `POST /v1/auth/refresh` with `{ refresh_token }`
2. Backend hashes the token and looks up the matching record (checking expiry and revocation flag)
3. If valid: issues a new JWT with a fresh 15-minute window
4. Old refresh token is marked used (single-use); a new refresh token is minted

### Workflow 3 — Assign a Role to an Actor

1. Log in with an `admin` account
2. In the Admin Console, navigate to Users → select the actor
3. Click "Edit Roles" and add the desired role(s)
4. The capability list preview updates automatically
5. Save — the change takes effect on the actor's next login (existing tokens are not invalidated)
6. To force immediate effect, revoke all sessions for the actor: `POST /v1/auth/revoke-all-sessions`

### Workflow 4 — Add a New Capability to a Route

1. Add the capability string to `src/auth/capabilities.ts`:
   ```typescript
   MY_DOMAIN_READ: 'cap:my_domain.items.read',
   ```
2. Add it to the appropriate role's array in `src/auth/roleMap.ts`:
   ```typescript
   operator: [
     // ... existing caps ...
     CAPABILITIES.MY_DOMAIN_READ,
   ],
   ```
3. Add the ROUTE_MAP entry in `src/auth/plugin.ts`:
   ```typescript
   'GET /v1/my-domain/items': CAPABILITIES.MY_DOMAIN_READ,
   ```
4. Existing JWTs for actors with the relevant role will NOT automatically get the new cap — actors must log in again to receive updated tokens

### Workflow 5 — Block an IP Address

1. In Admin Console → Security → IP Blocklist, click "Add Entry"
2. Enter the IP address or CIDR range (e.g., `192.168.1.0/24`)
3. Add a reason and optional expiry date
4. Save — the block takes effect immediately on the next request from that IP
5. Alternatively, via API: `POST /v1/ops/security/ip-blocklist` with `cap:ops.security.admin`

### Workflow 6 — Reset an Actor's Password

1. Actor sends `POST /v1/auth/password/request-reset` with `{ email }`
2. Backend always returns `200 OK` regardless of whether the email exists (prevents email enumeration)
3. If the email is found: a `randomBytes(32).toString('base64url')` token is generated; its SHA-256 hash is stored with a 1-hour TTL
4. Email is sent with the raw token as a link parameter
5. Actor clicks the link → client sends `POST /v1/auth/password/reset` with `{ token, new_password }`
6. Token is validated (hash check, expiry check, single-use); new password is hashed and stored

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `JWT_SECRET` | `.env` / K8s Secret | — | HMAC secret for signing JWTs (required) |
| `COOKIE_SECRET` | `.env` / K8s Secret | Falls back to `JWT_SECRET` | Cookie signing secret for creator sessions |
| `RATE_LIMIT_MAX` | `.env` | `100` | Override for the `default` rate tier max |
| `RATE_LIMIT_WINDOW` | `.env` | `60000` | Override for all tier windows (ms) |
| `RATE_LIMIT_ALLOW_LIST` | `.env` | — | Comma-separated IPs exempt from rate limiting |
| `CORS_ORIGIN` | `.env` | `*` in dev | Allowed origins; `*` allows all, comma-separate for allow-list |
| `AUDIT_LOG_S3_ENABLED` | `.env` | `false` | Enable S3 WORM audit log export (SOC2) |
| `MAX_FAILED_ATTEMPTS` | Code constant | `5` | Failed login attempts before lockout (`src/routes/auth.ts`) |
| `LOCKOUT_MS` | Code constant | `900000` (15 min) | Lockout duration in milliseconds |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| `401 Unauthorized` — `MISSING_TOKEN` | No `Authorization: Bearer` header | Include a valid JWT in the `Authorization` header |
| `401 Unauthorized` — `TOKEN_EXPIRED` | JWT has passed its `exp` timestamp | Refresh via `POST /v1/auth/refresh` |
| `401 Unauthorized` — `TOKEN_REVOKED` | JTI is in the token blacklist | Actor must log in again to get a new token |
| `403 Forbidden` — `INSUFFICIENT_CAPABILITIES` | Actor's caps don't include the required cap | Assign the actor a role that includes the required capability |
| `423 Locked` | 5+ failed login attempts within 15 minutes | Wait 15 minutes or admin-reset the lockout counter |
| `429 Too Many Requests` | Rate tier limit exceeded | Wait for `x-ratelimit-reset`; check for runaway client loops |
| `403 Forbidden` — `IP_BLOCKED` | Requesting IP is in the blocklist | Review the blocklist in Admin Console; remove if erroneous |
| `202 Accepted` — `mfa_required: true` | MFA is enrolled; TOTP code needed | Submit code via `POST /v1/auth/mfa/verify` |
| `400 Bad Request` — `INVALID_TOKEN` | Password reset token is expired or already used | Request a new password reset |
| `400 Bad Request` — `WEAK_PASSWORD` | Password doesn't meet strength requirements | Use ≥8 characters with mixed case, numbers, or symbols |

---

## 8. Troubleshooting

**Problem:** Actor logs in successfully but sees no data — every data request returns `403`
**Check:** Does the actor's role include the required capability for those routes? Log the JWT and decode the `caps` array at [jwt.io](https://jwt.io) or `atob(token.split('.')[1])`
**Fix:** Assign the correct role in Admin Console. Existing tokens won't update — ask the actor to log out and log back in.

---

**Problem:** Admin account can't log in after changing the JWT secret
**Check:** Did the `JWT_SECRET` environment variable change? Old tokens were signed with the previous secret and will fail verification.
**Fix:** All actors must log in again after a key rotation. Notify users before rotating keys in production.

---

**Problem:** MFA codes are rejected even when typed correctly
**Check:** Is the server clock synchronized? TOTP codes are time-based — a clock drift of more than ±30 seconds will cause code mismatches.
**Fix:** Synchronize the server clock with NTP. Most container environments handle this automatically.

---

**Problem:** Rate-limit errors on a legitimate high-volume service account
**Check:** Is the service account's IP in `RATE_LIMIT_ALLOW_LIST`? Is the service using a valid Bearer token so it gets per-user rate limiting instead of per-IP?
**Fix:** Add the service IP to `RATE_LIMIT_ALLOW_LIST` in `.env`, or ensure the service sends a valid JWT on every request.

---

**Problem:** A new route is accessible without auth (returns 200 without a token)
**Check:** Is the route listed in the auth plugin's public allow-list? Was it accidentally omitted from ROUTE_MAP?
**Fix:** Add the route to ROUTE_MAP in `src/auth/plugin.ts` with the required capability. Never leave production routes unprotected.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **JWT** | JSON Web Token — a signed, base64-encoded token containing the actor's identity and capabilities. Verified on every request by the auth plugin. |
| **CBAC** | Capability-Based Access Control — ARC's permission model. Every API action requires a specific named capability string. Roles are collections of capabilities. |
| **Capability** | A named permission string following the pattern `cap:<domain>.<resource>.<action>`. Example: `cap:ops.master_assets.create`. |
| **Role** | A named collection of capabilities. Actors are assigned roles; the JWT embeds the union of all capabilities from all assigned roles. |
| **ROUTE_MAP** | A static map in `src/auth/plugin.ts` from `HTTP_METHOD /path` to a required capability string. The auth plugin consults this on every non-public request. |
| **JTI** | JWT ID — a unique identifier embedded in each token. Used for token revocation: the JTI is added to the token blacklist when the token is explicitly logged out. |
| **Refresh Token** | A long-lived credential (stored as a SHA-256 hash in the database) used to obtain new JWTs after the 15-minute expiry without re-entering a password. Single-use. |
| **TOTP** | Time-based One-Time Password — the MFA algorithm (RFC 6238). Compatible with Google Authenticator, Authy, and similar apps. |
| **Argon2** | The password hashing algorithm used for all password storage. Memory-hard — resists GPU brute-force attacks. |
| **IP Blocklist** | A service that maintains a set of blocked IP addresses and CIDR ranges. Applied before auth on every request. Can auto-block IPs that repeatedly exceed rate limits. |
| **Progressive Penalty** | The rate-limit backoff behavior: each time a client is rate-limited, their retry-after window multiplies (1× → 2× → 3× → 4×). |
| **Creator Session** | The cookie-based auth mechanism used by the Artist Portal. Distinct from JWT auth; managed by `creatorSessionManager`. |
| **Admin Session** | An admin actor's authenticated session tracked by `adminSessionManager`. Subject to timeout and concurrency limits beyond what JWT provides. |
| **Token Blacklist** | An in-process store of revoked JWT JTIs. Checked on every authenticated request before the capability check. |
| **lockout** | A temporary block on login attempts triggered after 5 consecutive failures. Lasts 15 minutes. Applied per-actor, not per-IP. |
