# Shop-Floor Print Workflow (Hardened)

Objective: run-all-day, auditable, failure-resistant fulfillment where **every physical action is bracketed by DB state transitions**.

## 0) Non-Negotiable Operating Principle

- **No state → no action.** Technicians do not touch a job unless the system is in the required pre-state.
- **No action → no state change.** Every action creates an append-only event record.
- **No skipping / jumping.** Transitions are guarded in the DB (SQLite triggers) and in route preconditions.
- **No rollbacks without trace.** Reprints and retries are explicit operations that emit events.

## 1) Canonical Chain (End-to-End)

This is the canonical shop-floor chain. Each arrow is a single DB transaction with preconditions + guards.

`print_intent_created`
→ `print_job_issued`
→ `claimed`
→ `printing`
→ `printed_qc_pending`
→ `qc_passed` / `qc_failed`
→ `packed`
→ `shipment_created`
→ `shipped`
→ `completed` (**immutable**)

## 2) Data Model (SQLite)

Core tables:
- `print_orders` (intent + current overall status)
  - `status` is the canonical shop-floor state (see above)
  - `active_queue_id` points to the current active job (when present)
- `print_queue` (job / attempt)
  - `state` follows the job chain and is guarded (no skipping)
- `print_status_events` (append-only)
  - Includes `actor_person_id`, `queue_id`, `reason_code`, and `payload_json`

Supporting tables:
- `print_qc_reports` (one QC decision per job)
- `print_shipments` (one shipment record per job)

Immutability:
- Once a job/order reaches `completed`, the DB rejects updates/deletes.
- `print_status_events` is append-only (DB rejects updates/deletes).

## 3) Shop-Floor API (Lab)

All lab mutations require `lab:write` (or `admin`).

- `POST /lab/queue/:queue_id/claim`
  - `print_job_issued → claimed`
- `POST /lab/queue/:queue_id/start-printing`
  - `claimed → printing` (only assigned technician)
- `POST /lab/queue/:queue_id/mark-printed`
  - `printing → printed_qc_pending` (only assigned technician)
- `POST /lab/queue/:queue_id/qc-pass`
  - `printed_qc_pending → qc_passed` (writes `print_qc_reports` first)
- `POST /lab/queue/:queue_id/qc-fail`
  - `printed_qc_pending → qc_failed` (writes `print_qc_reports` first)
- `POST /lab/queue/:queue_id/pack`
  - `qc_passed → packed`
- `POST /lab/queue/:queue_id/create-shipment`
  - `packed → shipment_created` (writes `print_shipments` first)
  - body: `{ "carrier": "...", "tracking_number": "..." }`
- `POST /lab/queue/:queue_id/mark-shipped`
  - `shipment_created → shipped` (sets `print_shipments.shipped_at` first)
- `POST /lab/queue/:queue_id/complete`
  - `shipped → completed` (**immutable**)
- `POST /lab/queue/:queue_id/reprint`
  - Creates a new `print_queue` job and transitions the order back to `print_job_issued`
  - Allowed only from `qc_failed` / `failed`
- `POST /lab/queue/:queue_id/fail`
  - Transitions job + order to `failed` (no skipping; guarded)

Back-compat:
- `POST /lab/queue/:queue_id/mark-delivered` is an alias of `/complete`.
- `GET /lab/queue?state=queued` maps to `state=print_job_issued`.

### Preconditions + Guards (Per Arrow)

Each transition endpoint:
- Performs a **single DB transaction** that updates `print_queue` + `print_orders` and appends a `print_status_events` row.
- Uses a **conditional update** (`WHERE queue_id = ? AND state = '<expected>' ...`) so stale/racing operators can’t overwrite each other.
- Is additionally protected by **SQLite triggers** that reject skipping/jumping ahead.

Concrete preconditions:
- `claim`: `state=print_job_issued` and `assigned_to IS NULL`
- `start-printing`: `state=claimed` and `assigned_to=<current tech>`
- `mark-printed`: `state=printing` and `assigned_to=<current tech>`
- `qc-pass`/`qc-fail`: `state=printed_qc_pending` and a matching `print_qc_reports` row is written **first**
- `pack`: `state=qc_passed`
- `create-shipment`: `state=packed` and a `print_shipments` row is written **first**
- `mark-shipped`: `state=shipment_created` and `print_shipments.shipped_at` is set **first**
- `complete`: `state=shipped` (terminal; DB enforces immutability)

## 4) Ops API (Recovery)

- `POST /ops/print-orders/:order_id/issue-job`
  - Issues/re-issues a new job into the local queue (used when external submission is down, or for controlled retries).
- `GET /ops/print-orders/:order_id/events`
  - Reads append-only `print_status_events` for audit trails.

## 5) How This Prevents Real Lab Failures

- Lost prints: every job attempt is a row + event chain; reprints become explicit jobs.
- Double prints: DB enforces **one active job per order** (partial unique index).
- Untraceable reprints: `reprint`/`issue-job` emit events with actor + reason + linkage.
- Finger-pointing: `print_status_events` and `audit_events` show who did what, when, and with what payload.
