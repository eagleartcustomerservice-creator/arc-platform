---
chapter: 30
title: "Webhooks"
part: "7 — Developer"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 30 — Webhooks

## 1. Overview

ARC webhooks let external systems react to platform events in near-real time. The system has two distinct directions:

- **Outbound webhooks** — ARC pushes event notifications to developer-registered HTTPS endpoints whenever significant events occur (artwork created, order completed, NFT minted, etc.).
- **Inbound webhooks** — External services (Stripe, print fulfillment partners) push event notifications into ARC. ARC verifies each request's HMAC signature before processing.

Both directions use HMAC-SHA256 signatures to authenticate payloads. Outbound delivery is guaranteed via a persistent outbox: every event is written to the database before any HTTP attempt, so no event is silently dropped if a delivery fails or the worker restarts.

---

## 2. Who Uses This

| Audience | How They Interact |
|----------|-------------------|
| **Third-party developers** | Register webhook endpoints in the Developer Portal; receive and verify outbound event payloads |
| **Platform engineers** | Manage the WebhookOutboxWorker, monitor `webhook_deliveries`, investigate delivery failures |
| **Payment/fulfillment integrators** | Send signed events to ARC's inbound webhook routes (Stripe, print partner) |

---

## 3. Architecture

### 3.1 Outbound — Outbox Pattern

Outbound delivery uses a **write-then-deliver** pattern that decouples event creation from HTTP delivery:

```
Event source → WebhookDispatchService.dispatchEvent()
                   ↓
          INSERT INTO webhook_deliveries (status='pending')
                   ↓
          WebhookOutboxWorker (polls every 5 seconds)
                   ↓
          HTTP POST to endpoint (with HMAC signature)
                   ↓
          UPDATE status → 'success' | 'retrying' | 'failed'
```

Key components:

| Component | File | Responsibility |
|-----------|------|----------------|
| `WebhookDispatchService` | `src/services/webhookDispatch.ts` | Creates `webhook_deliveries` rows; signs payload |
| `WebhookOutboxWorker` | `src/jobs/webhookOutboxWorker.ts` | Polls DB, delivers pending/retrying rows in batches of 50 |
| `WebhookDispatcher` | `src/services/developer/webhookDispatcher.ts` | Low-level HTTP delivery; appends request headers |
| `WebhookEventEmitter` | `src/services/developer/webhookEventEmitter.ts` | Pre-built helpers for common event types |

### 3.2 Inbound — Verified Receipt

Inbound webhooks are plain Fastify routes. Each route:
1. Reads the raw request body.
2. Verifies the HMAC-SHA256 signature using `signatureWebhookAuth` middleware (`src/services/signatureWebhookAuth.ts`).
3. Processes the verified payload (updates order status, records payment, etc.).

Inbound routes:

| Route | Source | Auth Method |
|-------|--------|-------------|
| `POST /webhooks/stripe` | Stripe payments | `stripe-signature` header + Stripe SDK |
| `POST /webhooks/stripe/chroma` | Stripe (Chroma store) | Same |
| `POST /webhooks/print-partner/:partner_id` | Print fulfillment partners | `X-ARC-Signature` HMAC-SHA256 |

### 3.3 Database Tables

| Table | Purpose |
|-------|---------|
| `webhook_endpoints` | Developer-registered HTTPS endpoints; stores secret, subscribed event types, timeout, max_retries, failure_count |
| `webhook_deliveries` | Outbox rows; one row per pending/completed delivery attempt |

---

## 4. Interface Walkthrough

### 4.1 Registering an Endpoint (Developer Portal)

Developers manage webhooks under **Developer Portal → Webhooks**:

1. Click **Add Endpoint**.
2. Enter the target HTTPS URL.
3. Select the event types to subscribe to (or choose `*` for all events).
4. Save — ARC generates a signing secret and displays it once.

The signing secret is stored hashed server-side. Developers must store the raw secret securely; it cannot be retrieved after initial display.

### 4.2 Webhook Deliveries Log

The Developer Portal shows delivery history per endpoint: timestamp, event type, HTTP status, attempt number, and next retry time for retrying deliveries.

### 4.3 Manual Retry

Failed deliveries (`status='failed'`, all retries exhausted) cannot be automatically re-queued from the portal. Re-trigger the source event, or contact platform support for a manual replay.

---

## 5. Key Workflows

### 5.1 Outbound Event Flow

**Step 1 — Event emission**

Application code calls an event emitter helper or `dispatchEvent` directly:

```typescript
// Using a pre-built helper (src/services/developer/webhookEventEmitter.ts)
await emitArtworkCreated(db, { artwork_id, creator_id, title, ...rest });

// Payload shape delivered to the endpoint:
{
  artwork_id: "...",
  creator_id: "...",
  title: "...",
  event: "artwork.created",
  timestamp: "2026-04-05T12:00:00.000Z"
}
```

`WebhookDispatchService.dispatchEvent()` wraps this into:

```json
{
  "event_id": "uuid",
  "event_type": "artwork.created",
  "created_at": "2026-04-05T12:00:00.000Z",
  "data": { ... }
}
```

It then:
- Queries `webhook_endpoints` for active endpoints subscribed to this event type (or `*`).
- Inserts a `webhook_deliveries` row with `status='pending'` for each endpoint.

**Step 2 — Worker delivery**

`WebhookOutboxWorker` runs on a 5-second interval, processing up to 50 pending/retrying rows per batch:

```typescript
const config: OutboxConfig = {
  batchSize: 50,
  intervalMs: 5000,
};
```

For each delivery row it:
1. Fetches the endpoint record (URL, secret, timeout).
2. POSTs the stored payload with headers:
   - `X-ARC-Signature: sha256=<hmac>`
   - `X-ARC-Event-Type: artwork.created`
   - `X-ARC-Delivery-ID: <delivery_uuid>`
3. On HTTP 2xx: updates `status='success'`, sets `delivered_at`, updates `endpoint.last_success_at`.
4. On failure: increments `attempt_number`. If `attempt_number < max_retries`, sets `status='retrying'` and calculates `next_retry_at`. If retries exhausted: `status='failed'`, increments `endpoint.failure_count`.

**Step 3 — Receiving and verifying (developer side)**

```javascript
const crypto = require('crypto');

function verifyArcSignature(rawBody, signatureHeader, secret) {
  const expected = 'sha256=' +
    crypto.createHmac('sha256', secret)
          .update(rawBody)
          .digest('hex');
  const sig = Buffer.from(signatureHeader);
  const exp = Buffer.from(expected);
  if (sig.length !== exp.length) return false;
  return crypto.timingSafeEqual(sig, exp);
}

app.post('/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const sig = req.headers['x-arc-signature'];
  if (!verifyArcSignature(req.body, sig, process.env.ARC_WEBHOOK_SECRET)) {
    return res.status(401).send('Invalid signature');
  }
  const event = JSON.parse(req.body);
  // Handle event.event_type ...
  res.status(200).send('ok');
});
```

Always use `timingSafeEqual` to prevent timing attacks. Always read the raw body before JSON parsing for signature verification.

### 5.2 Inbound Print Partner Webhook

Print fulfillment partners POST status updates to:

```
POST /webhooks/print-partner/:partner_id
```

ARC maps partner-specific status strings to internal order states via `EVENT_STATUS_MAP`:

| Partner Event | ARC Internal State |
|--------------|-------------------|
| `order.received` | `print_job_issued` |
| `order.accepted` | `claimed` |
| `order.printing` | `printing` |
| `order.qc_pending` | `printed_qc_pending` |
| `order.qc_passed` | `qc_passed` |
| `order.qc_failed` | `qc_failed` |
| `order.packed` | `packed` |
| `order.shipment_created` | `shipment_created` |
| `order.shipped` | `shipped` |
| `order.delivered` | `completed` |

The route verifies the `X-ARC-Signature` header using the partner's stored secret before processing any state transition.

### 5.3 Inbound Stripe Webhook

Stripe sends events (payment succeeded, charge failed, etc.) to:

```
POST /webhooks/stripe
POST /webhooks/stripe/chroma  (Chroma store Stripe account)
```

ARC verifies the `stripe-signature` header using the Stripe SDK (`stripe.webhooks.constructEvent()`). Verified events are processed to update payment records and trigger downstream flows (e.g., order fulfillment on `payment_intent.succeeded`).

---

## 6. Configuration

### 6.1 Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `STRIPE_WEBHOOK_SECRET` | Yes | Stripe endpoint signing secret (main store) |
| `STRIPE_WEBHOOK_SECRET_CHROMA` | Yes | Stripe endpoint signing secret (Chroma store) |
| `PRINT_PARTNER_WEBHOOK_SECRET_<PARTNER_ID>` | Yes | HMAC secret per print partner (keyed by partner_id) |
| `ALERT_WEBHOOK_URL` | No | Internal URL for critical alert notifications |

### 6.2 Endpoint Configuration (per `webhook_endpoints` row)

| Field | Default | Notes |
|-------|---------|-------|
| `timeout_seconds` | 30 | Max seconds to wait for endpoint response |
| `max_retries` | 3 | Attempts before marking as `failed` |
| `events` | `['*']` | Array of subscribed event types, or `['*']` for all |

### 6.3 Worker Configuration

`WebhookOutboxWorker` constants (not env-configurable without code change):

| Constant | Value | Effect |
|----------|-------|--------|
| `batchSize` | 50 | Max deliveries processed per poll cycle |
| `intervalMs` | 5000 | Milliseconds between poll cycles |

---

## 7. Event Type Reference

### Outbound Event Types

| Category | Event Type | Trigger |
|----------|-----------|---------|
| **Artwork** | `artwork.created` | New artwork record created |
| | `artwork.updated` | Artwork metadata updated |
| | `artwork.deleted` | Artwork record deleted |
| **Marketplace** | `order.created` | New order placed |
| | `order.completed` | Order fulfilled and closed |
| | `order.cancelled` | Order cancelled |
| **Licensing** | `license.created` | New license issued |
| | `license.renewed` | Existing license renewed |
| | `license.expired` | License reached expiry date |
| **Blockchain** | `nft.minted` | NFT minted on-chain |
| | `nft.transferred` | NFT ownership transferred |
| **ARC TV** | `device.registered` | New ARC TV device registered |
| | `playlist.played` | Playlist played on device |

Pre-built emitter helpers exist for: `artwork.created`, `artwork.updated`, `order.completed`, `order.created`, `license.created`, `license.expired`, `nft.minted`. All others use `dispatchEvent()` directly.

---

## 8. Error Reference

### Outbound Delivery Failures

| Status | Meaning | Resolution |
|--------|---------|-----------|
| `retrying` | Delivery failed, retry scheduled | Automatic — check endpoint availability |
| `failed` | All retries exhausted | Investigate endpoint; re-trigger event if needed |
| High `failure_count` on endpoint | Endpoint consistently unavailable | Disable endpoint in Developer Portal; fix target service |

### Inbound Signature Failures

| HTTP Status | Cause | Resolution |
|-------------|-------|-----------|
| `401 Unauthorized` | HMAC signature mismatch | Verify the partner is using the correct secret and signing the raw body |
| `400 Bad Request` | Missing signature header or malformed payload | Confirm the partner is including `X-ARC-Signature` or `stripe-signature` header |
| `404 Not Found` | Unknown `partner_id` in URL | Confirm the partner is registered in the platform |

### Timestamp / Replay Protection

The `signatureWebhookAuth` middleware enforces a timestamp window to block replay attacks. Requests with a timestamp outside the allowed window (±5 minutes by default) are rejected with `401`. Ensure partner systems have accurate clocks (NTP synchronized).

---

## 9. Troubleshooting

**Deliveries stuck in `retrying`**

Check the target endpoint:
1. Is it reachable from the ARC cluster? (`curl -I <endpoint_url>` from a pod)
2. Is it returning 2xx? Non-2xx responses are treated as failures.
3. Is it responding within `timeout_seconds`? Slow endpoints time out and retry.

Inspect recent delivery attempts:

```sql
SELECT d.delivery_id, d.status, d.attempt_number, d.next_retry_at,
       d.last_attempt_at, e.url
FROM webhook_deliveries d
JOIN webhook_endpoints e ON d.endpoint_id = e.endpoint_id
WHERE d.status IN ('retrying', 'failed')
ORDER BY d.last_attempt_at DESC
LIMIT 20;
```

**Outbox worker not processing**

Verify the worker is registered in `src/server.ts` and started on boot. Check application logs for `WebhookOutboxWorker` log lines. If the worker crashed, restart the API pod — the worker will resume and pick up any pending rows.

**Inbound Stripe events not processing**

1. Confirm `STRIPE_WEBHOOK_SECRET` matches the secret configured in the Stripe Dashboard for the registered endpoint URL.
2. Check that Stripe is hitting the correct URL (`/webhooks/stripe`, not a subdirectory).
3. In the Stripe Dashboard, use **Webhooks → Resend** to replay a specific failed event.

**Inbound print partner signature failures**

1. Confirm the partner is HMAC-signing the raw JSON body (not a re-serialized form).
2. Confirm the partner is using the correct `partner_id` in the URL — the secret lookup is keyed on this.
3. Confirm the partner's system clock is within ±5 minutes of UTC (replay protection window).

**No events received despite subscriptions**

1. Confirm the endpoint `status` is `active` in `webhook_endpoints`.
2. Confirm the subscribed `events` array includes the event type (or `*`).
3. Confirm the source code is calling the emitter helper or `dispatchEvent()` for the relevant event.

---

## 10. Glossary

| Term | Definition |
|------|-----------|
| **Outbox pattern** | Write-before-send: events are persisted to `webhook_deliveries` (status=pending) before any HTTP attempt, ensuring no event is lost if delivery fails |
| **Outbound webhook** | ARC-initiated HTTP POST to a developer-registered endpoint when a platform event occurs |
| **Inbound webhook** | External service (Stripe, print partner) HTTP POST to an ARC route; ARC verifies before processing |
| **HMAC-SHA256** | Hash-based message authentication code using SHA-256; used to sign webhook payloads with a shared secret |
| **`X-ARC-Signature`** | Request header containing the HMAC-SHA256 signature in the format `sha256=<hex>` |
| **`X-ARC-Event-Type`** | Request header identifying the event type (e.g., `artwork.created`) |
| **`X-ARC-Delivery-ID`** | Request header containing the UUID of the `webhook_deliveries` row for idempotency checks |
| **Delivery status** | `pending` → delivery not yet attempted; `retrying` → failed, retry scheduled; `success` → delivered; `failed` → all retries exhausted |
| **`failure_count`** | Counter on `webhook_endpoints`; incremented each time a delivery is permanently failed; high values indicate a persistently unavailable endpoint |
| **Replay protection** | Timestamp window check (±5 min) that rejects inbound webhook requests outside the window, preventing replay attacks |
| **EVENT_STATUS_MAP** | Server-side mapping table that translates print partner status strings (e.g., `order.shipped`) to ARC internal order states (e.g., `shipped`) |
