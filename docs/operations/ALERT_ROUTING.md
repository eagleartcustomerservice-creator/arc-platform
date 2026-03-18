# ARC Platform — Alert Routing & Escalation

**Version**: 1.3.0
**Last Updated**: 2026-02-11

---

## Table of Contents

1. [Alert System Architecture](#alert-system-architecture)
2. [Configuration](#configuration)
3. [Alert Categories](#alert-categories)
4. [Severity Levels](#severity-levels)
5. [Webhook Integration Patterns](#webhook-integration-patterns)
6. [Thresholds & Tuning](#thresholds--tuning)
7. [Escalation Matrix](#escalation-matrix)
8. [Rate Limiting](#rate-limiting)
9. [Testing Alerts](#testing-alerts)

---

## Alert System Architecture

The ARC alert system is built into `src/services/observability.ts` and provides:

- **Structured alerts** with UUID, severity, category, message, context, and timestamp
- **Rate-limited dispatch** to prevent alert storms (1 alert per category per window)
- **Webhook delivery** for critical alerts to external systems
- **Pre-built alert helpers** for common failure scenarios
- **Pino logger integration** for structured log output

```
 ┌──────────────────┐
 │  Application Code │
 │  (services, jobs) │
 └────────┬─────────┘
          │ fireAlert() / alertPayoutFailure() / etc.
          ▼
 ┌──────────────────┐
 │  Rate Limiter     │
 │  (1/category/min) │
 └────────┬─────────┘
          │
    ┌─────┴─────┐
    ▼           ▼
 ┌───────┐  ┌──────────────┐
 │ Pino  │  │ Webhook POST │ (critical only)
 │ Logger│  │ → Slack       │
 │       │  │ → PagerDuty   │
 └───────┘  └──────────────┘
```

---

## Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `ALERT_WEBHOOK_URL` | (none) | Webhook endpoint for critical alerts |
| `ALERT_RATE_LIMIT_WINDOW_MS` | `60000` | Dedup window per category (ms) |
| `ALERT_WEBHOOK_TIMEOUT_MS` | `5000` | HTTP timeout for webhook delivery |
| `ALERT_THRESHOLD_CRITICAL` | `5` | Critical errors/min before alert |
| `ALERT_THRESHOLD_PAYOUT` | `3` | Consecutive payout failures before alert |

### Minimal Setup

```bash
# .env — add webhook URL to enable alert dispatch
ALERT_WEBHOOK_URL=https://hooks.slack.com/services/T00/B00/xxx
```

That's it. Once `ALERT_WEBHOOK_URL` is set, all `critical` severity alerts will POST to the webhook.

---

## Alert Categories

### Pre-Built Helpers

| Helper Function | Category | Default Severity | Trigger |
|----------------|----------|-----------------|---------|
| `alertPayoutFailure` | `payout.failure` | critical | Payout failed for artist |
| `alertCircuitBreakerOpen` | `circuit_breaker.open.*` | critical | Circuit breaker opened |
| `alertSLAMiss` | `sla.miss` | warning | Response exceeded SLA |
| `alertMintBacklog` | `mint.backlog` | warning | NFT mint queue depth high |
| `alertWebhookFailure` | `webhook.failure` | warning | Outbound webhook failed |
| `alertDatabaseSlow` | `db.slow_query` | info | Query exceeded threshold |
| `alertAIServiceSlow` | `ai.slow.*` | warning | AI call exceeded threshold |

### Custom Alerts

Use `fireAlert()` directly for custom scenarios:

```typescript
import { fireAlert } from '../services/observability.js';

await fireAlert(
  'critical',           // severity
  'custom.category',    // category (used for rate-limit dedup)
  'Human-readable message',
  { orderId, userId },  // context (included in webhook payload)
  logger                // optional Pino logger
);
```

---

## Severity Levels

| Severity | Webhook | Log Level | Response Time | Description |
|----------|---------|-----------|---------------|-------------|
| `critical` | Yes (POST to `ALERT_WEBHOOK_URL`) | `fatal` | Immediate (< 15 min) | Service-impacting, data at risk |
| `warning` | No (log only) | `warn` | 1 hour | Degraded but functional |
| `info` | No (log only) | `info` | Next business day | Notable but non-urgent |

**Only `critical` alerts dispatch to the webhook.** Warning and info alerts are logged via Pino and visible in the monitoring dashboard at `/health/monitoring`.

---

## Webhook Integration Patterns

### Slack Incoming Webhook

```bash
ALERT_WEBHOOK_URL=https://hooks.slack.com/services/T00000000/B00000000/xxxxxxxxxxxx
```

**Payload format** sent to webhook:

```json
{
  "text": "[CRITICAL] payout.failure: Payout failed for artist artist-123",
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "severity": "critical",
  "category": "payout.failure",
  "message": "Payout failed for artist artist-123",
  "context": {
    "artistId": "artist-123",
    "error": "Stripe error"
  },
  "timestamp": "2026-02-11T10:30:00.000Z"
}

```

Slack will render the `text` field as the message. The `context` fields are included for programmatic consumers.

### PagerDuty Events API v2

For PagerDuty, use their Events API v2 endpoint. You can set `ALERT_WEBHOOK_URL` directly to PagerDuty's events endpoint, or use a middleware (like a Lambda or Cloudflare Worker) to transform the payload:

```bash
# Direct (PagerDuty accepts arbitrary JSON on their events endpoint)
ALERT_WEBHOOK_URL=https://events.pagerduty.com/v2/enqueue

# Or via a transformer proxy
ALERT_WEBHOOK_URL=https://your-proxy.workers.dev/arc-to-pagerduty
```

**Transformer example** (Cloudflare Worker):

```javascript
// Transform ARC alert → PagerDuty Events v2
export default {
  async fetch(request) {
    const alert = await request.json();
    const pdPayload = {
      routing_key: "YOUR_INTEGRATION_KEY",
      event_action: "trigger",
      dedup_key: `arc-${alert.category}-${alert.id}`,
      payload: {
        summary: alert.text,
        severity: alert.severity === "critical" ? "critical" : "warning",
        source: "arc-platform",
        custom_details: alert.context,
      },
    };
    return fetch("https://events.pagerduty.com/v2/enqueue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pdPayload),
    });
  },
};
```

### Microsoft Teams

```bash
ALERT_WEBHOOK_URL=https://outlook.office.com/webhook/xxx/IncomingWebhook/yyy/zzz
```

Teams renders the `text` field as a message card.

### Discord

```bash
ALERT_WEBHOOK_URL=https://discord.com/api/webhooks/000/xxx
```

Discord renders the `text` field as a message. For rich embeds, use a transformer proxy.

### Generic Webhook Consumer

Any HTTP endpoint that accepts a `POST` with `Content-Type: application/json` will work. The payload always includes `text`, `id`, `severity`, `category`, `message`, `context`, and `timestamp`.

---

## Thresholds & Tuning

### Default Thresholds

| Metric | Default | Env Var | Recommended Production |
|--------|---------|---------|----------------------|
| Critical errors before alert | 5/min | `ALERT_THRESHOLD_CRITICAL` | 3-5 |
| Consecutive payout failures | 3 | `ALERT_THRESHOLD_PAYOUT` | 2-3 |
| SLA miss (read endpoints) | 400ms p95 | In-code | 200-500ms |
| SLA miss (write endpoints) | 900ms p95 | In-code | 500-1000ms |
| AI service slow threshold | 10,000ms | In-code | 5000-15000ms |
| Backup stale warning | 25 hours | `BACKUP_STALE_WARNING_HOURS` | 25 |
| Backup stale critical | 50 hours | `BACKUP_STALE_CRITICAL_HOURS` | 50 |

### Tuning Recommendations

**High-traffic environments**: Increase rate limit window to reduce alert volume:
```
ALERT_RATE_LIMIT_WINDOW_MS=120000  # 2 minutes
```

**Low-traffic environments**: Decrease thresholds for earlier detection:
```
ALERT_THRESHOLD_CRITICAL=2
ALERT_THRESHOLD_PAYOUT=1
```

**Noisy alerts**: If specific categories fire too often, the rate limiter deduplicates automatically (1 per category per window). If still noisy, increase the window or adjust the triggering threshold in code.

---

## Escalation Matrix

### Priority 1 — Page Immediately

| Alert Category | First Responder | Escalation (30 min) | Escalation (2 hr) |
|---------------|----------------|---------------------|-------------------|
| `payout.failure` | Platform Ops | Engineering Lead | CTO |
| `circuit_breaker.open.*` | Platform Ops | Engineering Lead | CTO |
| Readiness `unhealthy` | Platform Ops | Engineering Lead | CTO |
| Availability < 99% (30m) | Platform Ops | Engineering Lead | CTO |

### Priority 2 — Urgent, Non-Page

| Alert Category | First Responder | Escalation (4 hr) |
|---------------|----------------|-------------------|
| `sla.miss` | Engineering On-Call | Engineering Lead |
| `mint.backlog` | Engineering On-Call | Platform Ops |
| `webhook.failure` | Engineering On-Call | Engineering Lead |
| `ai.slow.*` | Engineering On-Call | Engineering Lead |

### Priority 3 — Business Hours

| Alert Category | First Responder |
|---------------|----------------|
| `db.slow_query` | Engineering Team |
| Backup stale > 24h | Platform Ops |
| Elevated 4xx trends | Engineering Team |

---

## Rate Limiting

### How It Works

The alert system maintains a rolling window of recent alerts. Before dispatching:

1. **Prune**: Remove alerts older than `ALERT_RATE_LIMIT_WINDOW_MS` from window
2. **Deduplicate**: Check if same `category` + `severity` exists in window
3. **Skip if duplicate**: Return early without logging or dispatching
4. **Fire if new**: Log via Pino, dispatch webhook (if critical), add to window

### Implications

- First alert of a category always fires immediately
- Subsequent alerts of same category are silenced for the window duration
- Different categories are independent (a `payout.failure` doesn't block `sla.miss`)
- Different severities of same category are independent (`critical` + `warning` both fire)

### Resetting

The alert window is in-memory and resets on process restart. There is no persistent alert state.

---

## Testing Alerts

### Verify Webhook Configuration

```bash
# 1. Set webhook URL to a test endpoint
export ALERT_WEBHOOK_URL=https://webhook.site/your-test-id

# 2. Start the server
npm start

# 3. Trigger a test alert via API
curl -X POST http://localhost:3000/v1/ops/alerts/test \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"severity": "critical", "category": "test.webhook", "message": "Test alert from deployment verification"}'

# 4. Check webhook.site for the received payload
```

### Unit Test

The existing test suite at `tests/services/observability.test.ts` covers:

- Liveness probe returns `{ ok: true }`
- Readiness probe returns healthy/unhealthy based on DB state
- `fireAlert` logs via provided logger
- Rate limiting deduplicates same category+severity within window
- All pre-built helpers fire at correct severity levels
- Request logger enriches with `request_id` and `actor_id`
- `ALERT_RATE_LIMIT_WINDOW_MS` is configurable via env var

```bash
# Run observability tests
NODE_ENV=test node --test tests/services/observability.test.ts
```

### Monitoring Dashboard

The admin monitoring dashboard at `/health/monitoring` displays:

- KPI cards (Total Assets, Active Tokens, Payout Status, Avg Response)
- Recent errors (from `/ops/errors/recent`)
- Payout health metrics (from `/ops/payouts/health`)
- Performance summary grid (from `/ops/performance/summary`)
- Platform overview (from `/ops/dashboard/overview`)

The dashboard auto-refreshes every 30 seconds.

---

## Related Documents

- [Deployment Runbook](./DEPLOYMENT_RUNBOOK.md)
- [Troubleshooting Guide](./TROUBLESHOOTING.md)
- [SLO & Alerting Baseline](./SLO-ALERTING.md)
- [Operator Runbook](../OPERATOR-RUNBOOK.md)
- [Error Taxonomy](./ERROR-TAXONOMY.md)
- [Backup & Restore Drill](./BACKUP-RESTORE-DRILL-2026-02-11.md)
