# Global Print Network + Fulfillment Department (Operational Reality)

Date: **2026-02-06**
Status: **Draft (execution plan)**

This document translates `docs/GLOBAL-PRINT-NETWORK-SPEC.md` into an operational plan: how ARC becomes a **real fulfillment department** with KPIs, tooling, and controls (not “a dev project”).

Note on naming:
- `docs/SPINE.md` reserves “Phase 6” for AI automation.
- This work maps to **Workstream I — Global print network** in `docs/BUILD-EVALUATION-AND-PLAN-2026-02-05.md`.

---

## 1) Process Chain (Department Reality)

Order → routing → facility SLA → production → QC → carrier → delivery → exceptions → reprints

Operational rule:
- Every step must be attributable (actor/system), auditable (event), and measurable (KPI).

---

## 2) Deliverables (What “Done” Means)

### A) Facility model
Required to operate a network.

Data model (schema-first):
- Facility/partner identity + status (active/accepting/maintenance)
- Capabilities (paper types, max size, framing, finishes)
- Capacity + workload snapshots
- SLA tiers + timing expectations
- Cost curves + pricing sheets
- Certification status + audit history + quality metrics

Implementation anchor:
- `db/migrations/024_global_print_network.sql`

### B) Routing engine
Chooses facility by SLA + cost + proximity + workload + capability.

Routing invariants:
- Routing decision is reproducible for a given input snapshot.
- Decision is recorded (reasoning + inputs) and linked to an event/audit entry.
- Manual override exists but is also recorded and permissioned.

### C) Carrier integrations
Label creation, tracking webhooks, delivery confirmation.

System responsibilities:
- Create label (or record external label reference) + persist carrier/tracking
- Ingest tracking webhooks idempotently (no double-apply)
- Map carrier status → ARC delivery semantics

Existing anchors:
- `print_shipments` (lab flow)
- Webhooks surface (`/webhooks/*`) for Stripe today; extend safely for carrier events later.

### D) Department tooling
Queue dashboards, exception handling, QC scorecards, reprint authorizations, incident logs.

Tooling requirements:
- A single “Fulfillment Console” view can run daily operations:
  - Work queues by facility/state/SLA breach risk
  - Exceptions: holds, address issues, carrier delays, QC failures
  - Reprint approvals and reason codes
  - Incident logs + RCA notes

---

## 3) Execution Plan (Phased, Shippable)

### Phase I — Facility truth (schema + minimal ops surfaces)
Goal: represent the department in data and expose safe ops read/write surfaces.

Build:
- Schema (done): partners, certifications, capacity logs, pricing, webhook logs, certificates
- Ops endpoints (planned):
  - Partner CRUD + activation toggles
  - Capacity snapshot write + read (append-only log)
  - Pricing sheet CRUD (effective-dated)

Gates:
- RBAC: all ops routes mapped in `ROUTE_MAP` + CAPS updated (fail-closed).
- Determinism: pricing queries support an explicit `as_of` (no hidden “now” behavior).

### Phase II — Routing v0 (manual + recorded)
Goal: routing exists as a real, auditable decision, even before full automation.

Build:
- Route decision storage:
  - `print_orders.partner_id`
  - `print_orders.routing_decision_json` (inputs + score + overrides)
- Ops action:
  - “Assign facility” endpoint (manual) that writes decision + audit event.

Gates:
- Every assignment creates an audit event.
- No print job issuance without an assigned facility (once enabled).

### Phase III — Routing v1 (scored selection)
Goal: automated, policy-driven selection with safe override.

Build:
- Scoring function (capability match, SLA tier, workload, cost curve, proximity heuristic)
- Facility eligibility rules:
  - certified + active + accepting + capability match
  - maintenance mode excludes
- “Explain routing” surface for ops (why chosen).

Gates:
- Given a fixed input snapshot, routing is stable (no nondeterministic reads).

### Phase IV — Partner execution + webhook ingest
Goal: partner nodes become execution endpoints (submission + status + tracking).

Build:
- Partner API submitter (idempotent)
- Incoming partner status webhooks (idempotent)
- Status mapping → internal state updates + immutable event logs

Gates:
- Webhook replay-safe (dedupe keys, append-only logs).
- No silent state changes (every mapped transition emits an event).

### Phase V — Carrier automation
Goal: labels/tracking become a system workflow, not manual entry.

Build:
- Carrier abstraction layer (create label, void label, track)
- Delivery confirmation ingestion (webhook or polling)
- SLA breach detection + escalation (exception queue)

Gates:
- Carrier events never create duplicate shipments or double-advance state.

### Phase VI — Department KPIs + incident management
Goal: “run it as a department with KPIs.”

Build:
- KPI views:
  - on-time ship rate, lead time, QC pass rate, defect + reprint rate, SLA breaches
- Exception taxonomy + incident log table(s)
- Reprint authorization workflow:
  - permissioned approve step
  - new print order references original (no overwrites)

Gates:
- Every reprint has an authorization event + reason code.
- KPI queries are reproducible from append-only events/rows.

---

## 4) Acceptance Criteria (Operational)

- “You can run this as a department with KPIs, not as a dev project.”

Minimum proof points:
- A fulfillment manager can open one dashboard and see:
  - work backlog by facility/state
  - SLA breach risk and late orders
  - QC failures and reprints with reasons
  - carrier delays and delivery confirmations
- Every “why did this happen?” question is answerable via:
  - audit events + routing decision snapshots + append-only logs.

---

## 5) A++ Quality Bars (Gates)

See `docs/A_PLUS_GATES.md`.

