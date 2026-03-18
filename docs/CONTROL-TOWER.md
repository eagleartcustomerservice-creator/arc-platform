# ARC Control Tower (CT-01)
Status: LOCKED (CT-01)
Applies to: ARC Core Server (ops surface), Capability Guards, Event Spine Projections

## 1. Purpose

ARC Control Tower is the unified operations command center for monitoring the EFA-ARC ecosystem in real time.

CT is **read-only by default**:
- It exposes operational metrics derived from the database truth (events, instruments, settlement, fulfillment, ledgers).
- It does **not** mutate state.
- Any future "automated action" must be a **proposal** that goes through the normal mutation gate + audit trail.

## 2. Security Contract

- All Control Tower endpoints are protected by capability:
  - `cap:ops.control_tower.read`
- No endpoint may derive identity from headers. Identity comes only from verified Bearer tokens.

## 3. Panel Model (6 panels)

CT-01 defines a single "summary" payload that groups KPIs into six panels:

1) Ecosystem Health
- New people created today
- Masters pending certification
- Orders created today
- Print queue load (active states)

2) Marketplace Operations
- Active listings count
- Orders by status
- Checkout sessions created today

3) Print Fulfillment Network
- Print queue counts by state
- Print orders by status

4) ARC TV Analytics Center
- CT-01 placeholder (not implemented in schema yet)

5) Licensing & Enterprise Accounts
- Licenses by status

6) ARC Coin & Blockchain Oversight
- Financial transactions created today (count + USD sum)
- Blockchain events created today (count)

Panels may include `available: false` when the underlying subsystem is not implemented yet. This is preferable to inventing data.

## 4. API Surface (CT-01)

All endpoints are **GET** and read-only.

- `GET /ops/control-tower/summary`
  - Capability: `cap:ops.control_tower.read`
  - Returns: `{ ok: true, as_of: ISO8601, panels: { ... } }`

## 5. Determinism Rules

- CT responses must be reproducible from stored facts.
- Time windows must be explicit:
  - CT-01 uses "today" as `YYYY-MM-DD` derived from server time (`new Date().toISOString().slice(0, 10)`).

## 6. Change Control

- Adding KPIs is additive and non-breaking.
- Renaming fields or changing KPI semantics is breaking and requires versioning (CT-02 / doc update).
