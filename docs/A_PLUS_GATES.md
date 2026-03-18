# A++ Quality Gates (Quality Bars)

Date: **2026-02-06**
Status: **Draft (gate map)**

Goal: define “A++” as concrete gates — checks that keep ARC aligned with its contracts as we scale.

Process chain:
Security → Reliability → Performance → Integrity → UX → Scalability → Governance

---

## 1) Security (RBAC everywhere, least privilege, no secret leakage)

**A++ means:**
- No unmapped routes (fail-closed).
- No role-based shortcuts (caps only).
- No public ops read surface.
- No accidental identity injection via headers.

**Implemented gates (today):**
- Route map discipline: `node scripts/gate-routemap-drift.mjs`
- Runtime fail-closed guard: `node scripts/gate-runtime.mjs`
- Capability correctness: `node scripts/gate-capabilities.mjs`
- Cap literal hygiene: `node scripts/gate-cap-literals.mjs`
- AuthZ normalization/sweep: `node scripts/gate-authz-normalization.mjs`, `node scripts/gate-authz-sweep.mjs`
- Scope discipline: `node scripts/gate-scopes.mjs`
- “No identity headers”: `node scripts/gate-no-identity-headers.mjs`
- “No role auth”: `node scripts/gate-no-role-auth.mjs`

**Planned gates (Phase 0 hardening):**
- Secret scanning (gitleaks) + CI enforcement
- Rate limiting enabled on public routes + test proving limits
- Environment validation (fail-fast when prod flags set)

---

## 2) Reliability (idempotent jobs, retries, DLQ, graceful degradation)

**A++ means:**
- Every side effect is idempotent or deduped.
- External integrations are retry-safe and do not corrupt state.
- Long-running work is async with replay-safe processing.

**Implemented gates (today):**
- Economic engine determinism + ledger immutability: `node scripts/gate-economic-engine-ledger.mjs`
- Holder rewards idempotency: `node scripts/gate-holder-rewards-idempotency.mjs`
- Capture prerequisites enforced: `node scripts/gate-capture-cert-prereq.mjs`

**Planned gates:**
- Dead-letter queue semantics for partner/carrier webhooks (once introduced)
- Worker retry policies + max attempts + backoff validation

---

## 3) Performance (cached reads, async heavy work)

**A++ means:**
- Read surfaces are cacheable and fast.
- Heavy work (derivatives, AI enrichment, minting) is async and bounded.

**Implemented gates (today):**
- None as hard performance SLO gates yet.

**Planned gates:**
- Load test budgets (p95/p99) for browse/search/checkout
- Query plan checks for key endpoints (post-Postgres migration)

---

## 4) Integrity (append-only event spine, deterministic ledger, reproducible metadata)

**A++ means:**
- Events are immutable and attributable.
- Ledger is append-only and ties back to the event spine.
- Metadata exports are deterministic and verifiable (tamper-evident).

**Implemented gates (today):**
- ARC‑META canonicalization + verifier compatibility: `node scripts/gate-arc-meta.mjs`
- Ledger correctness + immutability (see Reliability): `node scripts/gate-economic-engine-ledger.mjs`
- Blockchain enabled-state single source of truth: `node scripts/gate-blockchain-source-of-truth.mjs`

**Planned gates:**
- Domain event spine coverage (emit domain events for all major transitions)
- Reconciliation reports must be reproducible from events + ledgers

---

## 5) UX (role-based portals mirror operations)

**A++ means:**
- Artist/admin/lab/customer experiences exist and map to the real ops model.
- No “hidden ops knowledge” required to use the product.

**Implemented gates (today):**
- Not applicable (frontends not present yet).

**Planned gates:**
- E2E flows (Playwright) for role-based portals once the UI exists

---

## 6) Scalability (Postgres + object storage + queues; horizontal API)

**A++ means:**
- OLTP is Postgres (with migrations + constraints).
- Files live in object storage (S3/R2) with checksums + immutability policies.
- Queue/workers exist for heavy asynchronous tasks.

**Implemented gates (today):**
- Not yet (current system is SQLite + local file posture).

**Planned gates:**
- Postgres smoke migrations + invariants parity checks (SQLite → Postgres)
- Object-store checksum verification gates

---

## 7) Governance (certification enforcement, auditability, provenance)

**A++ means:**
- Certification policies are enforced by code + schema (not culture).
- Every mutation is attributable and audit-backed.
- Provenance is append-only and exportable.

**Implemented gates (today):**
- Capture/certification prereqs: `node scripts/gate-capture-cert-prereq.mjs`
- Caps + route discipline (see Security)
- ARC‑META export determinism (see Integrity)

**Planned gates:**
- Operator approval workflows for high-risk actions (reprints, refunds, overrides)
- Separation-of-duties + MFA (when authN evolves beyond dev tokens)

