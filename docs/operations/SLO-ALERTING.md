# ARC SLO and Alerting Baseline

Status: ACTIVE BASELINE  
Effective date: 2026-02-13

## Service Level Objectives

### API Availability
- SLO: 99.9% monthly availability (`/health/live`, `/health/ready`)
- Error budget: 43m 49s/month

### API Latency
- SLO: p95 < 400ms for read endpoints
- SLO: p95 < 900ms for write endpoints

### Settlement Pipeline
- SLO: 99% checkout-to-settlement completion < 5 minutes

### Payout Processing
- SLO: 99% scheduled payout jobs complete in window without manual intervention

### Webhook Delivery
- SLO: 99% outbound webhook deliveries succeed within retry policy window

## Alert Policies

### P1 (page immediately)
- Availability below 99.0% rolling 30m
- Sustained 5xx rate > 2% for 10m
- Settlement queue stalled > 10m
- Reconciliation mismatch above critical threshold

### P2 (urgent, non-page)
- p95 latency breach for 30m
- Webhook retry backlog exceeds threshold
- Payout lag > 1 schedule window

### P3 (business-hours)
- Backup freshness > 24h
- DR test failures
- Elevated 4xx anomaly trends

## Prometheus Implementation

Availability SLO is enforced with multi-window burn-rate alerts using `arc_requests_total` and `arc_requests_server_errors_total`:

- Recording rules:
  - `arc:sli_error_ratio_5m`, `arc:sli_error_ratio_30m`, `arc:sli_error_ratio_1h`, `arc:sli_error_ratio_6h`
  - `arc:slo_burn_rate_5m`, `arc:slo_burn_rate_30m`, `arc:slo_burn_rate_1h`, `arc:slo_burn_rate_6h`
- Alert rules:
  - `SLOAvailabilityErrorBudgetBurnCritical` (14.4x burn in 5m + 1h windows)
  - `SLOAvailabilityErrorBudgetBurnHigh` (6x burn in 30m + 6h windows)
  - `HighServerErrorRate` (5xx > 2% for 10m)

Reference rule file: `infra/prometheus/alert-rules.yml`

## Minimum Dashboards
- API success/error rates and latency percentiles
- Auth failures by reason (`AUTH_REQUIRED`, `INVALID_TOKEN`, `FORBIDDEN`)
- Settlement throughput + lag
- Payout job status + failure reasons
- Webhook queue depth + retry age
- Backup age and last DR drill status

## Runbook Links
- Operator runbook: `docs/OPERATOR-RUNBOOK.md`
- Backup/restore drill: `docs/operations/BACKUP-RESTORE-DRILL-2026-02-11.md`
- Error taxonomy: `docs/operations/ERROR-TAXONOMY.md`
