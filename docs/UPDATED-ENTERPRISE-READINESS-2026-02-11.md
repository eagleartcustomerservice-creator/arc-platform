# ARC Core Enterprise Readiness Report (2026-02-11)

## Executive Summary
ARC Core has strong architectural depth (broad domain map, 63 migrations, 324 API routes, 175 test files), but it is not yet enterprise/production ready for customer-facing launch.

Current verified posture:
- Gate suite: 17/18 passing (single failing gate: `gate-authz-sweep`)
- Control-plane design: strong
- Operational readiness: incomplete
- Customer-facing reliability consistency: not yet at launch bar

## Evidence Baseline
- Gate status file: `/tmp/gates-summary.txt`
- Migrations: `db/migrations` (63 files)
- API route count: `src/routes` (`fastify.get/post/put/patch/delete` occurrences = 324)
- Test file count: `tests` (175 files)
- CI pipeline includes all gates: `.github/workflows/ci.yml:61`

## Critical Findings (Ordered)

### P0-1: Authz sweep still fails due 5xx behavior on business-miss paths
- Evidence: `scripts/gate-authz-sweep.mjs` requires no 5xx for valid tokens and flags endpoint-level failures.
- Last verified failure target: `POST /api/enterprise/licenses/:agreementId/activate` with non-existent ID returning 500.
- Impact: release gate failure; runtime reliability and error contract inconsistency for customer/API clients.
- References:
  - `scripts/gate-authz-sweep.mjs:27`
  - `scripts/gate-authz-sweep.mjs:37`
  - `src/routes/enterpriseLicensing.ts:286`
  - `src/services/enterpriseLicensing.ts:480`

### P0-2: Domain error taxonomy was inconsistent across high-volume routes
- Historically, several business-miss cases leaked as 500 (instead of 404/409/400), which breaks enterprise API contracts and incident signal quality.
- Impact: false-positive pager noise, poor customer DX, unstable contract for partner integrations.
- References:
  - `src/routes/ai-metadata.ts:606`
  - `src/routes/enterpriseLicensing.ts:25`

### P0-3: Build artifact dependence (`dist-app`) can mask source fixes in gate runs
- Gates execute compiled output (`dist-app`) instead of source directly.
- Risk: source fixes appear complete locally but gates still fail until rebuild is complete.
- Impact: delayed remediation, non-deterministic operator confidence during release prep.
- Reference:
  - `scripts/gate-authz-sweep.mjs:1`

### P1-1: Readiness docs and status docs are stale vs current system scope
- `docs/PRODUCTION-READINESS.md` and `docs/ENGINEERING-STATUS-A++++.md` are date-stamped older snapshots with outdated claims/metrics.
- Impact: governance drift, incorrect stakeholder reporting, weak audit trail.
- References:
  - `docs/PRODUCTION-READINESS.md:4`
  - `docs/ENGINEERING-STATUS-A++++.md:4`
  - `docs/ENGINEERING-STATUS-A++++.md:5`

### P1-2: ML roadmap acknowledges no mechanical production build yet
- ML schematic explicitly states design-only status.
- Impact: customer-facing claims around ML-assisted quality/discovery must remain bounded until operational modules are fully wired and monitored.
- Reference:
  - `docs/ML-INTEGRATION-SCHEMATIC.md:3`

### P1-3: Production config policy still leaves key controls as warnings in some branches
- Environment validator enforces some hard errors in production, but several critical operational controls are warning-level in non-production pathways and rely on process discipline.
- Impact: drift risk between staging and production hardening.
- References:
  - `src/config/validate.ts:25`
  - `src/config/validate.ts:51`
  - `src/config/validate.ts:76`
  - `src/config/validate.ts:187`

## Corrections Implemented In This Assessment Cycle

1. AI metadata certify endpoint now maps domain failures to non-500 responses.
- Change: missing revision -> 404, already certified -> 409.
- Reference: `src/routes/ai-metadata.ts:624`

2. Enterprise licensing routes now use centralized service error normalization.
- Change: added `handleServiceError` and wrapped critical handlers.
- Added missing-client guard in verify endpoint.
- References:
  - `src/routes/enterpriseLicensing.ts:28`
  - `src/routes/enterpriseLicensing.ts:147`
  - `src/routes/enterpriseLicensing.ts:286`
  - `src/routes/enterpriseLicensing.ts:306`
  - `src/routes/enterpriseLicensing.ts:398`

## Comprehensive To-Do List (Enterprise, Production, Customer-Facing)

### Phase 0 (Release-Blocking: next 24-72 hours)
- [ ] Rebuild and run `gate-authz-sweep` until green; patch every remaining 5xx business-miss path to 404/409/400.
- [ ] Run full gate sweep (`scripts/gate-*.mjs`) and commit a signed gate artifact report.
- [ ] Execute full backend test run and summarize pass/fail by suite.
- [ ] Ensure CI reproduces local gate/test results on a clean runner.

Exit criteria:
- 18/18 gates passing
- No valid-token business-miss path returns 5xx
- CI green on `main` with same commit SHA

### Phase 1 (Security and Reliability Hardening: week 1)
- [ ] Finalize production env policy: hard-fail missing secrets for all enabled critical modules.
- [ ] Add strict structured error envelopes for all route families (no ad hoc 500 strings).
- [ ] Add explicit 413 handler path for large payloads with stable error code.
- [ ] Enforce secret management path (Vault/SSM) and key rotation runbook.
- [ ] Complete branch protection/security controls confirmation against roadmap.

Exit criteria:
- Security review sign-off
- Error taxonomy doc + contract tests merged
- Secret rotation drill completed

### Phase 2 (Operational Excellence: week 1-2)
- [ ] Backup automation + restore drill + RPO/RTO validation.
- [ ] Production SLOs and alerting: API availability, p95 latency, queue lag, settlement lag, payout lag.
- [ ] Observability completion: traces, dashboards, alert routing, incident runbook links.
- [ ] Load/perf tests with capacity targets and degradation policy.

Exit criteria:
- On-call can detect and resolve top 10 incident classes with runbooks
- Backups and restore validated in rehearsal

### Phase 3 (Customer-Facing Readiness: week 2)
- [ ] Public API docs readiness package (OpenAPI stability, error catalog, version policy).
- [ ] Customer support and escalation paths (status page, SLA policy, incident comms templates).
- [ ] Onboarding flows and role-based docs (artist, operator, enterprise client).
- [ ] Billing/reconciliation customer-visible controls and dispute workflows.

Exit criteria:
- Pilot customers can self-serve integration with <24h support turnaround
- External-facing docs match current production behavior

### Phase 4 (Platform Depth and Trust Moat: week 2-4)
- [ ] Contract-level security review + test vectors for mint/royalty/freeze invariants.
- [ ] ML modules transition from design note to controlled production rollout (advisory only + auditability).
- [ ] Data governance completion: lineage, retention, PII handling, GDPR workflows.
- [ ] Chaos/resilience tests for queue, webhook, payment-provider degradation.

Exit criteria:
- Independent audit + internal threat-model review closed
- ML recommendation pathways measurable and reversible

## Enterprise Definition of Done (A++++ Target)
A++++ is reached only when all are true:
1. Mechanical correctness: all gates and tests green with reproducible CI parity.
2. Contract consistency: no business-miss 5xx, stable error taxonomy, versioned API guarantees.
3. Operational maturity: backup/restore proven, SLOs enforced, on-call runbooks validated.
4. Security maturity: secrets lifecycle, branch protections, continuous scanning, auditable controls.
5. Customer readiness: reliable docs, support pathways, predictable integration and incident communications.

## Immediate Next Runbook
1. `npm run build:app`
2. `NODE_ENV=test node scripts/gate-authz-sweep.mjs`
3. `for f in scripts/gate-*.mjs; do NODE_ENV=test node "$f"; done`
4. `NODE_ENV=test npm test`
5. Publish updated readiness snapshot with exact SHA and gate/test artifacts.
