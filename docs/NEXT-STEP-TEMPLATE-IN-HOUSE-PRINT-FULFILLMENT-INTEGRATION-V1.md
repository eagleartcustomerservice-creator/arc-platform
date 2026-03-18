# Next Step Template: In-House Print Fulfillment Integration v1

## 0) Goal

Stand up a real in-house fulfillment pipeline (not Printful/Printify) that:
- keeps POST /ops/print-orders working as-is for operators,
- creates orders in SQLite,
- submits them to an internal print queue (API or local queue),
- tracks status updates back into print_orders,
- remains safe-by-default: if internal printer integration is down, orders stay pending and nothing breaks.

---

## 1) Deliverables

### A) Internal Print Provider Contract (API spec)

Define an internal service interface (even if stubbed initially).

#### Submit Order
- POST /internal-print/orders

Request (JSON)
```json
{
  "order_id": "local-order-id",
  "master_id": "master-id",
  "items": [
    {"size":"11x14","paper":"fine-art","quantity":2}
  ],
  "recipient": {
    "name":"Customer Name",
    "address1":"...",
    "address2":"...",
    "city":"...",
    "state":"...",
    "postal":"...",
    "country":"US"
  },
  "notes":"optional",
  "idempotency_key":"optional"
}
```

Response (JSON)
```json
{
  "provider":"internal",
  "fulfillment_order_id":"LAB-2026-000123",
  "status":"processing"
}
```

Notes
- order_id must be unique per ARC print order.
- fulfillment_order_id is the internal lab identifier.
- status maps to print_orders.status (pending, processing, printed, shipped, delivered, cancelled).
- If the internal system is unavailable, return 503 and do not change print_orders.

#### Fetch Order Status (pull)
- GET /internal-print/orders/:fulfillment_order_id

Response (JSON)
```json
{
  "provider":"internal",
  "fulfillment_order_id":"LAB-2026-000123",
  "status":"printed",
  "updated_at":"2026-02-01T12:34:56.000Z"
}
```

#### Status Update (push/webhook)
- POST /internal-print/orders/:fulfillment_order_id/status

Request (JSON)
```json
{
  "status":"shipped",
  "updated_at":"2026-02-01T12:34:56.000Z",
  "tracking_number":"optional"
}
```

Response (JSON)
```json
{
  "ok": true
}
```

### B) Print Queue Dispatcher (ARC Core)

- Add a local dispatch queue that reads pending print_orders and submits to the internal provider.
- Idempotent: a given order_id should submit at most once unless explicitly retried.
- If submission fails, keep print_orders.status as pending and re-queue with backoff.
- Record last_submit_at, submit_attempts, and last_error for operator visibility.

### C) Status Sync into print_orders

- Accept status updates via webhook or poll /internal-print/orders/:id.
- Update print_orders.status using a strict allowed transition map.
- Persist status timestamps (printed_at, shipped_at, delivered_at) if available.

### D) Safety-by-Default Behavior

- If the internal print provider is down, no operator flow should break.
- POST /ops/print-orders continues to create orders and returns pending.
- Dispatch worker failures must not prevent new orders from being created.

### E) Observability + Tests

- Add metrics for: queued, dispatched, failed, and status update lag.
- Integration tests for:
  - order created -> queued -> submitted -> status updated
  - provider down -> order remains pending
  - duplicate submit -> idempotency enforced

---

## 2) Acceptance Checklist

- POST /ops/print-orders works unchanged and creates SQLite records.
- Internal print provider submission path exists and is stubbed or live.
- Status updates are reflected in print_orders.status.
- Failures leave orders pending and do not break operator flows.

