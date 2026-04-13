---
chapter: 31
title: "Capabilities & RBAC"
part: "7 — Developer"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 31 — Capabilities & RBAC

## 1. Overview

ARC uses Capability-Based Access Control (CBAC). Instead of checking a user's role directly in route handlers, every protected route declares a required *capability* string. The auth layer checks whether the calling actor's token contains that capability. Roles exist as a convenient way to bundle capability sets at token-issuance time — they do not appear in any per-request decision path.

This means:
- **Role changes do not take effect until a new token is issued.** The roles and caps arrays in the JWT are the source of truth at request time.
- **Capabilities can be granted individually.** A person can hold capabilities from multiple roles (e.g., a `user` who also has `artist` capabilities).
- **Additive only.** Capabilities cannot be negated; you either have a capability or you don't.

The two source files:
- `src/auth/capabilities.ts` — master list of every capability string constant
- `src/auth/roleMap.ts` — maps role names to capability arrays

---

## 2. Who Uses This

| Audience | How They Interact |
|----------|-------------------|
| **Route authors** | Declare `preHandler: [requireCapability(CAPABILITIES.X)]` on protected routes |
| **Platform engineers** | Add new capabilities to `capabilities.ts` and wire them into role bundles in `roleMap.ts` |
| **System administrators** | Assign roles to people via the admin panel; tokens regenerated on next login |
| **Developers (API consumers)** | Check `actor.caps` in JWT payload to know what actions their service account can perform |
| **Auditors** | Inspect role-to-capability mappings to verify principle of least privilege |

---

## 3. Architecture

### 3.1 Token Structure

Every access token (JWT, HS256) carries a `caps` array directly in the payload:

```json
{
  "sub": "person_uuid",
  "jti": "uuid",
  "roles": ["operator"],
  "caps": [
    "cap:ops.master_assets.read",
    "cap:ops.master_assets.create",
    "..."
  ],
  "sid": "session_uuid",
  "tier": "standard",
  "iat": 1743840000,
  "exp": 1743840900
}
```

Fields:

| Field | Type | Description |
|-------|------|-------------|
| `sub` | string | `person_id` of the authenticated person |
| `jti` | string | Unique token ID (used for revocation) |
| `roles` | string[] | Role names at issuance time (informational) |
| `caps` | string[] | Capability strings the actor may exercise |
| `sid` | string | Session ID (links to `auth_sessions`) |
| `tier` | string | Rate-limit tier override (optional) |
| `iat` | number | Issued-at timestamp (Unix seconds) |
| `exp` | number | Expiry timestamp (Unix seconds) |

`caps` is normalized through `normalizeCaps()` at issuance: unknown capability strings are stripped, duplicates removed. Tokens with an empty `caps` array after normalization are rejected.

### 3.2 Enforcement Path

```
Incoming request
  → Auth plugin (src/auth/plugin.ts)
      → verifyAccessToken() — validates HS256 signature, expiry, revocation
      → req.actor = { actor_person_id, roles, caps, ... }
  → Route preHandler: requireCapability(CAPABILITIES.X)
      → guard.ts checkCapability() — Set.has() lookup against actor.caps
      → 401 AUTH_REQUIRED if no actor
      → 403 FORBIDDEN (CAPABILITY_REQUIRED) if cap missing
  → Route handler — actor guaranteed to have the capability
```

### 3.3 Guard Functions

`src/auth/guard.ts` exports three enforcement primitives:

| Function | Behavior |
|----------|---------|
| `requireCapability(cap)` | Prehandler factory — requires exactly one capability |
| `requireAny(req, reply, caps[])` | Inline check — actor must have at least one of the listed capabilities |
| `requireAll(req, reply, caps[])` | Inline check — actor must have all listed capabilities |
| `requireActor(req, reply)` | Inline check — authentication only, no capability check |

Usage in route definitions:

```typescript
fastify.post('/v1/master-assets', {
  preHandler: [requireCapability(CAPABILITIES.OPS_MASTER_ASSETS_CREATE)],
  handler: async (req, reply) => { ... }
});
```

---

## 4. Roles

### 4.1 Built-In Roles

| Role | Description |
|------|-------------|
| `admin` | All capabilities — full platform access |
| `operator` | Production operations: assets, capture, print, billing, CMS, EFOS, CBAC check |
| `auditor` | Read-only access across all operational surfaces |
| `user` | Standard authenticated user: auth management, marketplace shopping, hub feed |
| `artist` | Asset creation/management, CMA documents, token creation, billing (own invoices) |
| `artist_established` | Additive to `artist`: print order creation |
| `artist_master` | Additive to `artist`: master asset admin |
| `artist_legendary` | Same as `artist_master` |
| `lab_technician` | Asset read/create, lab queue, Eagle print, EFOS RIP + color management, Cortex control |
| `curator` | Asset read + admin; hub access |
| `institutional` | Same as `curator` |
| `collector` | Asset read, print orders, quality/KYC/blockchain/AI valuation read, fractional ownership, secondary market, hub |
| `guest` | No capabilities — unauthenticated placeholder |

### 4.2 Artist Tier Progression

The `artist_*` roles are additive specializations. A person at artist tier holds `artist` plus one of:

```
artist → base artist capabilities
artist_established → +OPS_PRINT_ORDERS_CREATE, OPS_PRINT_ORDERS_READ
artist_master       → +OPS_MASTER_ASSETS_ADMIN
artist_legendary    → +OPS_MASTER_ASSETS_ADMIN
```

All tier roles are issued alongside the base `artist` role in the `roles` array.

---

## 5. Capability Reference

Capabilities follow a namespace pattern: `cap:<domain>.<resource>.<action>`.

Common action suffixes:

| Suffix | Meaning |
|--------|---------|
| `.read` | Read / list access |
| `.create` | Create new records |
| `.update` | Modify existing records |
| `.delete` | Hard-delete records |
| `.admin` | Full administrative control over the resource |
| `.write` | Generic write (used when create/update are not separately gated) |
| `.operate` | Operational actions (start/stop/trigger jobs) |
| `.approve` | Approval workflows |
| `.certify` | Certification sign-off |

### 5.1 Domain Summary

| Domain Prefix | Capabilities | Notes |
|---------------|-------------|-------|
| `cap:ops.*` | ~85 | Core platform operations (assets, capture, metadata, certifications, tokens, listings, print, KYC, security, etc.) |
| `cap:auth.*` | 7 | Authentication management (me, wallet, password, sessions, MFA) |
| `cap:marketplace.*` | 7 | Consumer marketplace (cart, checkout, orders, wishlist, dashboard) |
| `cap:provider.*` | 8 | Print provider API (capabilities, quotes, orders, assets, packages) |
| `cap:admin.*` | 2 | Admin dashboard access |
| `cap:analytics.*` | 1 | Analytics read |
| `cap:payments.*` | ~11 | Payments, payouts, refunds, ledger, reconciliation, disputes, freezes |
| `cap:payouts.*` | 6 | Payout connect, earnings, history, dashboard, requests |
| `cap:ml.*` | 10 | ML modules (preflight, defect, turnaround, recommendations, weights, retrain) |
| `cap:compliance.*` | 3 | Compliance exports, user data management |
| `cap:enterprise.*` | 11 | Enterprise licensing, clients, usage, subscriptions, reports |
| `cap:developer.*` | 18 | Developer portal (keys, webhooks, plans, subscriptions, tickets, rate limits) |
| `cap:ai_metadata.*` | 3 | AI metadata read/create/certify |
| `cap:cms.*` | 21 | Chroma Master Studio (sessions, graphs, renders, exports, incidents, recipes, proofs) |
| `cap:cma.*` | 9 | Chroma Master Artist (documents, versions, exports) |
| `cap:chroma.*` | 7 | Chroma booking + availability |
| `cap:efos.*` | ~28 | EFOS RIP, advisory, anchor, color governance, calibration, admin actions |
| `cap:eagle.*` | 4 | Eagle print orchestrator (jobs, presets, agent) |
| `cap:print.*` | 5 | Print derivatives, QA approval, pricing |
| `cap:tile.*` | 2 | Deep zoom tile render + manifest |
| `cap:arc.*` | 12 | ARC trust, recipes, rights, passport, utility, licensing, contracts |
| `cap:lab.*` | 2 | Lab queue read/update |
| `cap:billing.*` | ~20 | Billing — customer invoices + full admin suite (create, issue, void, reconcile, dunning, credit limits) |
| `cap:estimate.*` | 6 | Estimates (create, read, send, convert, followup, analytics) |
| `cap:credit_note.*` | 5 | Credit notes |
| `cap:vendor.*` | 8 | Vendor management (CRUD, contacts, performance, compliance) |
| `cap:product.*` | ~10 | Products, categories, inventory, lifecycle, cost |
| `cap:purchase_order.*` | 6 | Purchase orders + 3-way match |
| `cap:customer.*` | ~10 | Customer management (CRUD, notes, health, merge, archive, bulk) |
| `cap:tax_rate.*` | 3 | Tax rate management |
| `cap:recurring.*` | ~8 | Recurring invoices (create, update, activate, cancel, generate, prorate, failures) |
| `cap:expense.*` | ~8 | Expense management (CRUD, approve, pay, category, batch, budget) |
| `cap:reports.*` | 3 | Financial reports + report scheduling |
| `cap:etl.*` | 3 | ETL admin (standard + bulk + performance read) |
| `cap:passport.*` | 3 | Verification network passport (issue, admin, read) |
| `cap:rights.*` | 1 | Rights policy publish |
| `cap:dispute.*` | 2 | Open / resolve disputes |
| `cap:signer_keys.*` | 1 | Signer key administration |
| `cap:evidence.*` | 2 | Evidence bundles read/write |
| `cap:fingerprint.*` | 3 | Fingerprint admin + stack admin |
| `cap:partner_keys.*` | 1 | Partner SDK key administration |
| `cap:atp.*` | 1 | ARC Trust Protocol admin |
| `cap:artist.*` | 3 | Artist earnings + identity (read, admin, verify) |
| `cap:wallet.*` | 3 | Ownership wallet (read, create, admin) |
| `cap:dataset.*` | 7 | Dataset packaging (read/create/update/publish/access grant/revoke/admin) |
| `cap:hub.*` | 2 | ARC Hub feed + atlas read |
| `cap:cortex.*` | 2 | Cortex EFOS (read, write) |
| `cap:derivative.*` | ~7 | Derivatives (quotas, DLQ, replan, config history) |
| `cap:print_pricing.*` | 2 | Print pricing read/create |
| `cap:pricing.*` | 2 | General pricing read/create |
| `cap:secondary_market.*` (ops) | 3 | Secondary market read/create/delete |

**Total: ~185 capabilities** across 50+ domain prefixes.

### 5.2 Selected Capability Strings

```typescript
// Operations
'cap:ops.master_assets.read'
'cap:ops.master_assets.create'
'cap:ops.master_assets.update'
'cap:ops.master_assets.delete'
'cap:ops.master_assets.admin'
'cap:ops.certifications.revoke'
'cap:ops.kyc.admin'
'cap:ops.security.admin'
'cap:ops.observability.read'
'cap:ops.fraud_detection.read'

// Auth
'cap:auth.me.read'
'cap:auth.sessions.revoke'
'cap:auth.mfa.write'

// Marketplace
'cap:marketplace.cart.create'
'cap:marketplace.checkout.create'
'cap:marketplace.orders.read'

// Developer Portal
'cap:developer.keys.create'
'cap:developer.webhooks.create'
'cap:developer.rate_limit.read'

// CMS Studio
'cap:cms.render.create'
'cap:cms.approver'
'cap:cms.proof_render.create'

// CMA Artist
'cap:cma.documents.create'
'cap:cma.export.create'
'cap:cma.admin'

// EFOS
'cap:efos.rip.operate'
'cap:efos.color.icc.profile.approve'
'cap:efos.admin.action.commit'

// Billing
'cap:billing.admin.issue'
'cap:billing.dunning.escalate'
'cap:billing.credit_limit.create'
```

---

## 6. Interface Walkthrough

### 6.1 Adding a New Capability

1. Add an entry to `CAPABILITIES` in `src/auth/capabilities.ts`:

```typescript
// ── My Feature ──
MY_FEATURE_READ: 'cap:my_feature.read',
MY_FEATURE_WRITE: 'cap:my_feature.write',
```

2. Add to the relevant role bundles in `src/auth/roleMap.ts`:

```typescript
operator: [
  // ...existing caps...
  CAPABILITIES.MY_FEATURE_READ,
  CAPABILITIES.MY_FEATURE_WRITE,
],
```

3. Wire to the route:

```typescript
fastify.get('/v1/my-feature', {
  preHandler: [requireCapability(CAPABILITIES.MY_FEATURE_READ)],
  handler: async (req, reply) => { ... }
});
```

### 6.2 Checking Capabilities via API

A person can introspect their own capabilities via:

```
GET /v1/auth/me
Authorization: Bearer <token>
```

The `caps` field in the response lists all capabilities granted to the current token.

Operators can verify specific capabilities via:

```
POST /v1/authz/check
Authorization: Bearer <operator_token>

{ "person_id": "uuid", "capability": "cap:ops.master_assets.create" }
```

Requires `OPS_AUTHZ_CHECK` capability.

---

## 7. Configuration

### 7.1 Token Expiry

| Token Type | Default Expiry | Env Override |
|-----------|---------------|-------------|
| Access token | **15 minutes (900 s)** | None (hardcoded in login handler) |
| Refresh token | 30 days | None |

Access tokens are intentionally short-lived. All portals must handle `TOKEN_EXPIRED` gracefully by calling `POST /auth/refresh` with the stored refresh token, then retrying the original request. Do not cache access tokens past their expiry.

### 7.2 JWT Secret

| Variable | Required | Minimum |
|----------|----------|---------|
| `JWT_SECRET` | Yes (in production) | 32 characters |

If `JWT_SECRET` is unset in production, the server calls `process.exit(1)` on startup.

### 7.3 Role Assignment

Roles are stored in the `people` table (or associated role tables). They are read at login time when the token is generated. There is no in-flight role refresh — existing tokens are unaffected by role changes until expiry or explicit revocation.

---

## 8. Error Reference

### Capability Enforcement Errors

| HTTP Status | Error Code | Reason | Meaning |
|-------------|-----------|--------|---------|
| `401` | `AUTH_REQUIRED` | `AUTH_REQUIRED` | No valid JWT in request |
| `403` | `FORBIDDEN` | `CAPABILITY_REQUIRED` | Token valid but missing required capability |
| `500` | `ACTION_UNMAPPED` | `<action_name>` | Route uses `requireAction()` but action has no capability mapping |

**403 response body:**

```json
{
  "ok": false,
  "error": "FORBIDDEN",
  "reason": "CAPABILITY_REQUIRED",
  "required": ["cap:ops.master_assets.create"],
  "present": ["cap:auth.me.read", "cap:marketplace.cart.read", "..."]
}
```

The `present` array shows all capabilities in the current token — useful for debugging permission issues.

---

## 9. Troubleshooting

**403 on a route you expect to have access to**

1. Decode the JWT (e.g., `jwt.io` or `atob(token.split('.')[1])`) and inspect the `caps` array.
2. Check which capability the route requires — `grep -r 'requireCapability' src/routes/` and look for the route.
3. Verify the role-to-capability mapping in `src/auth/roleMap.ts` — is the capability in the role bundle?
4. Verify the person has the correct role assigned.
5. Token may have been issued before the role was added — force a new token (re-login or refresh).

**New capability not taking effect**

Capabilities in a JWT are baked in at issuance. Changes to `roleMap.ts` only affect newly issued tokens. Users must re-authenticate (or the token must be refreshed via `/v1/auth/refresh`) to receive updated capabilities.

**`ACTION_UNMAPPED` 500 error**

A route calls `requireAction(action)` but the `action` constant is not in `ACTION_CAPABILITIES` in `src/auth/actions.ts`. Add the mapping:

```typescript
// src/auth/actions.ts
export const ACTION_CAPABILITIES: Record<Action, Capability> = {
  MY_ACTION: CAPABILITIES.MY_FEATURE_WRITE,
  // ...
};
```

**Production server exits on startup**

`JWT_SECRET` is not set, or is shorter than 32 characters. Set it in the environment:

```bash
JWT_SECRET=$(openssl rand -hex 32)
```

---

## 10. Glossary

| Term | Definition |
|------|-----------|
| **Capability** | A fine-grained permission string in the format `cap:<domain>.<resource>.<action>`; granted to an actor via their JWT |
| **CBAC** | Capability-Based Access Control — route enforcement checks for a specific capability string, not a role name |
| **Actor** | The decoded JWT payload attached to a request as `req.actor`; contains `caps[]`, `roles[]`, `actor_person_id`, and session metadata |
| **`requireCapability(cap)`** | Fastify preHandler factory that returns 401/403 if the actor lacks the capability |
| **`requireAny(caps[])`** | Inline guard — passes if actor has at least one of the listed capabilities |
| **`requireAll(caps[])`** | Inline guard — passes only if actor has every listed capability |
| **Role** | A named bundle of capabilities granted at token-issuance time (e.g., `operator`, `artist`); not evaluated at request time |
| **`ROLE_CAPABILITIES`** | The role-to-capability map in `src/auth/roleMap.ts`; defines what each role grants |
| **`normalizeCaps()`** | Deduplicates and strips unknown capability strings before they are embedded in a token |
| **Additive** | Capabilities cannot be negated — a person either has a capability (present in `caps[]`) or does not |
| **`present` array** | The list of capabilities in the current token, returned in 403 FORBIDDEN responses for debugging |
| **`OPS_AUTHZ_CHECK`** | Capability required to call `POST /v1/authz/check` and verify another person's capabilities |
