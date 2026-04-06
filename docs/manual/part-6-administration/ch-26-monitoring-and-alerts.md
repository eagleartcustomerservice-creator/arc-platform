---
chapter: 26
title: "Monitoring & Alerts"
part: "6 — Administration"
cluster: "Platform-wide"
status: "complete"
last_updated: "2026-04-05"
---

# Chapter 26 — Monitoring & Alerts

**Part:** 6 — Administration | **Cluster:** Platform-wide | **Last updated:** 2026-04-05

---

## 1. Overview

ARC's observability stack is composed of four layers:

1. **Prometheus** — Scrapes metrics from `arc-api` and portal pods; evaluates recording rules and alert rules.
2. **Alertmanager** — Routes fired alerts to Slack (`#arc-alerts-critical` for critical, `#arc-alerts` for warnings) and to the internal API webhook `POST /ops/webhook/alerts`.
3. **Grafana** — Dashboards backed by the Prometheus datasource. Two API dashboards and four data lake dashboards.
4. **In-process observability** — `src/services/observability.ts` provides the `fireAlert()` helper (rate-limited, 1/category/minute) for critical application events, plus health probe endpoints (`GET /health/live`, `GET /health/ready`). `RequestLoggerService` buffers request logs and computes hourly p50/p95/p99 rollups stored in the database.

Alert rules are split across two files: `infra/prometheus/alert-rules.yml` (core API SLO and infrastructure) and `infra/prometheus/admin-portal-alerts.yml` (admin portal service).

---

## 2. Who Uses It

| Role | Activities |
|------|-----------|
| On-call engineer | Responds to PagerDuty/Slack alerts, uses Grafana to diagnose, executes runbooks |
| ARC administrator | Reviews alert history, adjusts thresholds, configures Slack channels |
| Developer | Adds new `fireAlert()` calls, authors Prometheus alert rules for new services |

Grafana and Prometheus UIs are cluster-internal. Access is through `kubectl port-forward` in production, or the local dev stack.

---

## 3. Architecture

```
arc-api pod
  ├── GET /metrics            — Prometheus scrape endpoint (Pino + custom counters)
  ├── GET /health/live        — Liveness: process alive? (always 200 if responding)
  ├── GET /health/ready       — Readiness: DB + storage + queue OK? (200 = healthy)
  └── POST /ops/webhook/alerts — Receives fired alerts from Alertmanager

infra/prometheus/
  ├── alert-rules.yml          — Core API SLO recording rules + 12 alert rules
  └── admin-portal-alerts.yml  — Admin portal service alerts (15 alert rules)

infra/alertmanager/
  └── alertmanager.yml         — Routing: critical→5m repeat / warning→30m repeat

infra/grafana/
  ├── dashboards/
  │     ├── arc-api-overview.json     — Uptime, request rate, error rate, latency
  │     ├── arc-api-errors.json       — Error totals, error rate, per-status breakdown
  │     ├── data-lake-executive.json  — Cross-category data lake KPIs
  │     ├── data-lake-nft.json
  │     ├── data-lake-revenue.json
  │     └── data-lake-sales.json
  └── provisioning/
        ├── dashboards.yml    — Auto-provision dashboards on startup
        └── datasources.yml   — Prometheus datasource definition

src/services/
  ├── observability.ts         — fireAlert(), livenessCheck(), readinessCheck(), alert helpers
  └── requestLogger.ts         — Buffered request log, hourly p50/p95/p99 rollup
```

**Exposed Prometheus metrics:**

| Metric | Type | Description |
|--------|------|-------------|
| `arc_uptime_seconds` | Gauge | Seconds since API process start |
| `arc_requests_total` | Counter | All HTTP requests |
| `arc_requests_errors_total` | Counter | 4xx + 5xx responses |
| `arc_requests_server_errors_total` | Counter | 5xx responses only (used for SLO burn rate) |
| `arc_payout_failures_total` | Counter | Failed artist payout attempts |
| `arc_mint_queue_pending` | Gauge | NFT mint jobs awaiting processing |
| `arc_mint_failures_total` | Counter | Failed NFT mint attempts |
| `arc_payment_duration_seconds` | Histogram | Payment processing latency |
| `arc_db_wal_size_bytes` | Gauge | SQLite WAL file size |
| `arc_backup_age_seconds` | Gauge | Seconds since last successful backup |

---

## 4. Interface Walkthrough

### Prometheus Recording Rules (`infra/prometheus/alert-rules.yml`)

The `arc-api-slo-recording` group pre-computes SLI error ratios and burn rates at four time windows. The error budget baseline is 99.9% availability (0.1% error rate target).

| Recording rule | Expression |
|---------------|-----------|
| `arc:sli_error_ratio_5m` | 5xx rate / total rate (5m window) |
| `arc:sli_error_ratio_30m` | 5xx rate / total rate (30m window) |
| `arc:sli_error_ratio_1h` | 5xx rate / total rate (1h window) |
| `arc:sli_error_ratio_6h` | 5xx rate / total rate (6h window) |
| `arc:slo_burn_rate_{5m,30m,1h,6h}` | SLI ratio ÷ 0.001 (error budget consumption rate) |

### Alert Rules — Core API (`infra/prometheus/alert-rules.yml`)

**Group: `arc-api-alerts`** (12 rules):

| Alert | Severity | Condition | `for` | Description |
|-------|----------|-----------|-------|-------------|
| `SLOAvailabilityErrorBudgetBurnCritical` | critical | burn_5m > 14.4 AND burn_1h > 14.4 | 2m | Budget exhausted in ~2 days if sustained |
| `SLOAvailabilityErrorBudgetBurnHigh` | warning | burn_30m > 6 AND burn_6h > 6 | 15m | Budget exhausted in ~7 days if sustained |
| `HighServerErrorRate` | critical | 5xx rate > 2% over 10m | 10m | Hard threshold guardrail |
| `APIDown` | critical | `up{job="arc-api"} == 0` | 1m | Prometheus cannot scrape API |
| `RecentRestart` | warning | `arc_uptime_seconds < 60` | 0m | API restarted less than 60s ago |
| `NoTraffic` | warning | zero requests in 10m | 10m | No traffic reaching the API |
| `PayoutFailureRate` | critical | >3 payout failures in 15m | 0m | Payment processing issue |
| `MintQueueBacklog` | warning | pending mints > 50 | 5m | NFT mint queue growing |
| `MintFailureRate` | critical | >5 mint failures in 30m | 0m | Blockchain connectivity issue |
| `HighPaymentLatency` | warning | P95 payment duration > 10s | 5m | Payment service slow |
| `DatabaseWALSize` | warning | WAL file > 100 MB | 5m | WAL checkpoint may be stuck |
| `BackupStale` | critical | `arc_backup_age_seconds > 90000` (25h) | 5m | Daily backup CronJob missed |

### Alert Rules — Admin Portal (`infra/prometheus/admin-portal-alerts.yml`)

**5 groups, 15 rules** covering the admin API (`/ops/*` paths) and portal pod:

| Group | Key Alerts |
|-------|-----------|
| `admin_api_critical` | `AdminAPIHighErrorRate` (>1% errors, 5m), `AdminAPIDown`, `AdminAPISlowResponses` (P95>1s, 10m), `AdminPortalDown` |
| `admin_api_warnings` | `AdminAPIElevatedLatency` (P95>500ms, 15m), `AdminHighActivity` (>100 req/s, 30m), `AdminAPIElevatedErrors` (>0.5%, 10m), `AdminAPIHighMemory` (>85% mem, 10m) |
| `admin_api_endpoints` | `AdminAnalyticsSlow` (P95>2s on `/ops/analytics/*`), `AdminTransactionDetailSlow` (P95>1s), `AdminUserManagementErrors` |
| `admin_portal_frontend` | `AdminPortalAssetsUnavailable` (404/503 on `/static/*`), `AdminPortalHighCPU` (>80%, 10m) |
| `admin_business_logic` | `AdminHighSuspensionRate` (>10 suspensions/min), `AdminWorkflowStorm` (>100 workflow executions/min) |

### Alertmanager (`infra/alertmanager/alertmanager.yml`)

Routes alerts to receivers based on severity:

```
All alerts → group by [alertname, service]
               ├── severity=critical → critical-alerts
               │     ├── Webhook: POST http://api:3000/ops/webhook/alerts
               │     ├── Slack: #arc-alerts-critical
               │     └── repeat_interval: 5m
               └── severity=warning  → warning-alerts
                     ├── Webhook: POST http://api:3000/ops/webhook/alerts
                     ├── Slack: #arc-alerts
                     └── repeat_interval: 30m
```

**Inhibit rules:** When a critical alert fires for a `(alertname, service)` pair, Alertmanager suppresses warning-level alerts for the same pair. This prevents Slack noise when the root cause is already being escalated.

**Slack URL:** The default config uses `http://127.0.0.1:65535/slack-webhook-not-configured` as a safe fallback (no-op) so the monitoring stack boots without secrets. Override `slack_configs[].api_url` with the actual Slack webhook URL in the production secret.

### Grafana Dashboards

Two API dashboards auto-provisioned from `infra/grafana/dashboards/`:

**`arc-api-overview.json`** — Operational overview:
- Uptime (stat panel) — `arc_uptime_seconds`
- Total Requests (stat) — `arc_requests_total`
- Likely also: request rate time-series, error rate, latency

**`arc-api-errors.json`** — Error analysis:
- Total Errors (stat, red threshold at 1) — `arc_requests_errors_total`
- Error Rate (stat, yellow at 1%, red at 5%) — `arc_requests_errors_total / arc_requests_total`
- Per-status breakdown time-series

Four data lake dashboards: `data-lake-executive.json`, `data-lake-nft.json`, `data-lake-revenue.json`, `data-lake-sales.json`.

### Health Probes (`src/services/observability.ts`)

| Endpoint | Purpose | Response |
|---------|---------|---------|
| `GET /health/live` | Kubernetes liveness probe | `{ ok: true }` always (if process responds) |
| `GET /health/ready` | Kubernetes readiness probe | `{ ok, status, checks, uptime_seconds, version, circuit_breakers }` |

Readiness checks: database (`SELECT 1`), storage (filesystem access), queue (always OK for local queue). Status is `healthy` / `degraded` (storage/circuits) / `unhealthy` (database down).

### In-Process Alert System (`src/services/observability.ts`)

`fireAlert(severity, category, message, context, logger)` — fires an alert programmatically from application code:

- **Rate-limited:** One alert per category per minute (rolling window). Duplicate alerts within the window are dropped silently.
- **Critical only** dispatches to `ALERT_WEBHOOK_URL` via HTTP POST.
- All severities are logged via Pino at the appropriate level (`fatal` for critical, `warn` for warning, `info` for info).

**Pre-built alert helpers:**

| Helper | Severity | Category | When called |
|--------|----------|----------|------------|
| `alertPayoutFailure(artistId, error)` | critical | `payout.failure` | Payment to artist fails in `payments.ts` |
| `alertMintBacklog(depth)` | warning | `mint.backlog` | NFT mint queue depth in `nftMintingQueue.ts` |
| `alertPayoutFreeze(personId, reason, amountCents)` | critical | `payout.freeze` | Payout frozen by compliance check |
| `alertReconciliationVariance(id, variance, severity)` | variable | `reconciliation.variance` | Financial reconciliation gap |
| `alertSLAMiss(operation, expected, actual)` | warning | `sla.miss` | Operation exceeds SLA threshold |
| `alertDatabaseSlow(query, duration)` | info | `db.slow_query` | Slow SQLite query detected |
| `alertAIServiceSlow(service, model, duration)` | warning | `ai.slow.*` | AI API latency above threshold |
| `alertCircuitBreakerOpen(name, failures)` | critical | `circuit_breaker.open.*` | External service circuit trips |
| `alertWebhookFailure(endpoint, error)` | warning | `webhook.failure` | Outbound webhook delivery failure |

---

## 5. Key Workflows

### Workflow 1 — Responding to a Critical Slack Alert

1. Read the alert message in `#arc-alerts-critical`. It includes `summary` and `description` from the annotation, plus a `runbook_url` if defined.
2. Open Grafana → `arc-api-errors.json` dashboard for error rate context, or `arc-api-overview.json` for uptime/traffic.
3. Query Prometheus directly for the alert expression to confirm it is still firing:
   ```promql
   arc:slo_burn_rate_5m
   arc:slo_burn_rate_1h
   ```
4. Check recent API logs: `kubectl logs statefulset/arc-api -n arc-platform --since=10m`
5. If the issue is database-related, check `arc_db_wal_size_bytes` and WAL checkpoint logs.
6. Resolve the root cause. Alertmanager will auto-resolve when the condition clears and send a Slack "resolved" notification.

### Workflow 2 — Adding a New Alert Rule

1. Identify the metric to alert on — confirm it exists in `GET /metrics` output.
2. Add the rule to the appropriate group in `infra/prometheus/alert-rules.yml` or `admin-portal-alerts.yml`.
3. For new application-level alerts (from code), add a helper in `src/services/observability.ts` and call it from the appropriate service.
4. Test the PromQL expression in Prometheus UI before committing.
5. Commit and apply: `kubectl apply -k infra/k8s/overlays/production`

### Workflow 3 — Configuring Slack Integration

1. Create a Slack Incoming Webhook URL for `#arc-alerts-critical` and `#arc-alerts`.
2. Edit `infra/alertmanager/alertmanager.yml`, updating both `slack_configs[].api_url` entries.
3. Redeploy Alertmanager. The fallback URL `http://127.0.0.1:65535/slack-webhook-not-configured` is safe to use in development — it fails silently.
4. Alternatively, configure through Kubernetes secrets and reference via env var substitution.

### Workflow 4 — Accessing Dashboards Locally

Grafana and Prometheus are cluster-internal (no public ingress). To access:

```bash
# Grafana
kubectl port-forward svc/grafana 3000:3000 -n arc-platform
# Open: http://localhost:3000

# Prometheus
kubectl port-forward svc/prometheus 9090:9090 -n arc-platform
# Open: http://localhost:9090
```

For local development, run the full stack via Docker Compose (if defined) to get Prometheus + Grafana automatically.

### Workflow 5 — Checking Request Log Metrics

The `RequestLoggerService` stores request data in `request_log` and hourly rollups in `request_metrics`:

```sql
-- Most recent hourly rollup
SELECT path_pattern, request_count, error_count, p50_ms, p95_ms, p99_ms
FROM request_metrics
ORDER BY period_start DESC LIMIT 20;

-- Slow requests in last hour
SELECT path, status_code, response_time_ms, timestamp
FROM request_log
WHERE response_time_ms > 1000
ORDER BY timestamp DESC LIMIT 20;
```

---

## 6. Configuration

| Setting | Location | Default | Description |
|---------|----------|---------|-------------|
| `ALERT_WEBHOOK_URL` | Env var | (empty) | Webhook URL for critical alert dispatch (Slack, PagerDuty) |
| `ALERT_RATE_LIMIT_WINDOW_MS` | Env var | `60000` (1 min) | Rate limit window for `fireAlert()` per category |
| `ALERT_WEBHOOK_TIMEOUT_MS` | Env var | `5000` (5s) | HTTP timeout for alert webhook POST |
| `ALERT_THRESHOLD_CRITICAL` | Env var | `5` | Max critical errors/min before alert fires |
| `ALERT_THRESHOLD_PAYOUT` | Env var | `3` | Max consecutive payout failures before alert |
| Alertmanager critical repeat | `alertmanager.yml` | `5m` | How often to re-fire unresolved critical alerts |
| Alertmanager warning repeat | `alertmanager.yml` | `30m` | How often to re-fire unresolved warning alerts |
| Alertmanager group_wait | `alertmanager.yml` | `30s` | Wait before sending first alert in a group |
| Alertmanager group_interval | `alertmanager.yml` | `5m` | Delay between batched alert notifications |
| Alertmanager resolve_timeout | `alertmanager.yml` | `5m` | Time after condition clears before marking resolved |
| Slack critical channel | `alertmanager.yml` | `#arc-alerts-critical` | Slack channel for critical alerts |
| Slack warning channel | `alertmanager.yml` | `#arc-alerts` | Slack channel for warning alerts |
| Slack webhook URL | `alertmanager.yml` | `127.0.0.1:65535` (no-op) | Replace with real Slack incoming webhook URL |

---

## 7. Error Reference

| Error / Message | Cause | Resolution |
|----------------|-------|------------|
| Slack channel shows no alerts despite known issue | Slack webhook URL not configured (`127.0.0.1:65535` placeholder) | Update `alertmanager.yml` `api_url` with real Slack webhook URL |
| Alertmanager shows alert `PENDING` but not `FIRING` | Alert has `for:` duration that hasn't elapsed yet | Wait for the pending duration; if urgent, check the metric directly in Prometheus |
| `SLOAvailabilityErrorBudgetBurnCritical` fires briefly then resolves | Brief traffic spike caused 5m burn rate spike; 1h window didn't sustain | Normal behavior; investigate only if it fires repeatedly |
| `APIDown` fires but API is running | Prometheus scrape failing — wrong target port or network policy blocking scrape | Check Prometheus targets UI; verify NetworkPolicy allows Prometheus → arc-api port 3000 |
| `BackupStale` fires | Daily backup CronJob missed or `arc_backup_age_seconds` metric not updated | Check `arc-db-backup` CronJob status; see Chapter 25 for backup troubleshooting |
| `DatabaseWALSize` fires | WAL file grew beyond 100MB; hourly checkpoint may be stuck | Run `PRAGMA wal_checkpoint(FULL)` from a sqlite3 shell; check `DBMaintenanceWorker` logs |
| `fireAlert()` calls are silent (no Slack) | `ALERT_WEBHOOK_URL` not set, or alert was rate-limited | Set the env var; for rate limit: same category fired within the last minute — intended behavior |
| Grafana dashboard shows "No data" | Prometheus datasource misconfigured or Prometheus not running | Check provisioning/datasources.yml; confirm `prometheus:9090` is reachable from Grafana pod |

---

## 8. Troubleshooting

**Problem:** Critical alert fires, resolves, fires again in a 5-minute cycle.
**Check:** The `repeat_interval` for critical alerts is 5 minutes. If the condition is genuinely oscillating (e.g., payment service flapping), each recurrence is a true re-fire, not a repeat.
**Fix:** Investigate the root service instability. If it's noise (e.g., a transient metric blip), raise the `for:` duration in the alert rule.

---

**Problem:** Admin portal alerts fire but the admin portal seems fine.
**Check:** `admin-portal-alerts.yml` uses `http_requests_total` with pod label selectors (`pod=~"arc-api.*"`). Confirm the metric labels match the actual pod names.
**Fix:** Adjust the label matchers in the alert rule to match actual pod naming. Use `kubectl get pods -n arc-platform` and compare with the Prometheus labels.

---

**Problem:** `MintQueueBacklog` fires but NFT mints are completing.
**Check:** `arc_mint_queue_pending` is a gauge. If the NFT minting service drains the queue but the gauge isn't decremented, the metric is stale.
**Fix:** Check `src/jobs/nftMintingQueue.ts` — confirm `alertMintBacklog()` is called with the current queue depth, not a cached value. The alert has `for: 5m` to avoid transient spikes.

---

**Problem:** `RequestLoggerService` hourly rollup shows no data.
**Check:** The service writes to `request_metrics` via a periodic aggregation job. If the API restarted, the rollup timer resets.
**Fix:** Check that `RequestLoggerService.start()` is called on server initialization. The hourly rollup runs in-process — if the process is killed before the hour mark, that period's rollup is not written.

---

## 9. Glossary

| Term | Definition |
|------|-----------|
| **SLO** | Service Level Objective; ARC targets 99.9% availability (0.1% error budget) |
| **SLI error ratio** | Ratio of 5xx responses to total responses over a time window; tracked as `arc:sli_error_ratio_*` |
| **Burn rate** | How quickly the error budget is being consumed; `arc:slo_burn_rate_*` = SLI ratio ÷ 0.001 |
| **Multi-window burn** | Alert strategy using two time windows (e.g., 5m + 1h) to catch both fast and sustained outages |
| **Recording rule** | Pre-computed Prometheus metric derived from a PromQL expression; faster to query than the raw expression |
| **Alertmanager** | Prometheus component that receives fired alerts, deduplicates, groups, routes, and dispatches to receivers |
| **Inhibit rule** | Alertmanager rule suppressing lower-priority alerts when a higher-priority one is already firing for the same service |
| **`#arc-alerts-critical`** | Slack channel for critical-severity alerts; repeat interval 5m |
| **`#arc-alerts`** | Slack channel for warning-severity alerts; repeat interval 30m |
| **`POST /ops/webhook/alerts`** | Internal ARC API endpoint that receives Alertmanager webhook payloads |
| **`fireAlert()`** | In-process alert function in `src/services/observability.ts`; rate-limited (1/category/minute), dispatches critical alerts to `ALERT_WEBHOOK_URL` |
| **Liveness probe** | `GET /health/live` — confirms the Node.js process is alive; always 200 if responding |
| **Readiness probe** | `GET /health/ready` — confirms the API can serve traffic (checks database, storage, queue, circuit breakers) |
| **`RequestLoggerService`** | Buffered request logging service; flushes to `request_log` every 5s and produces hourly `request_metrics` rollups |
| **Grafana provisioning** | Automatic dashboard and datasource setup on Grafana startup via `infra/grafana/provisioning/` YAML files |
| **`arc_backup_age_seconds`** | Gauge tracking time since last successful backup; triggers `BackupStale` alert at 25 hours (90000s) |
