# ARC Platform — Troubleshooting Guide

**Version**: 1.3.0
**Last Updated**: 2026-02-11

---

## Table of Contents

1. [Diagnostic Commands](#diagnostic-commands)
2. [Common Failures](#common-failures)
3. [Health Probe Failures](#health-probe-failures)
4. [Database Issues](#database-issues)
5. [Authentication Issues](#authentication-issues)
6. [Payment/Payout Failures](#paymentpayout-failures)
7. [Queue & Background Jobs](#queue--background-jobs)
8. [Circuit Breaker States](#circuit-breaker-states)
9. [Rate Limiting Issues](#rate-limiting-issues)
10. [Storage Issues](#storage-issues)
11. [Alert Response Playbooks](#alert-response-playbooks)

---

## Diagnostic Commands

### Quick Health Check

```bash
# Liveness (is the process alive?)
curl -s http://localhost:3000/health/live | jq .
# Expected: { "ok": true }

# Readiness (can it accept traffic?)
curl -s http://localhost:3000/health/ready | jq .
# Expected: { "ok": true, "status": "healthy", "checks": { ... } }
```

### Full System Status

```bash
# Platform overview (requires admin token)
curl -s http://localhost:3000/v1/ops/dashboard/overview \
  -H "Authorization: Bearer $TOKEN" | jq .

# Recent errors
curl -s http://localhost:3000/v1/ops/errors/recent \
  -H "Authorization: Bearer $TOKEN" | jq .

# Performance summary
curl -s http://localhost:3000/v1/ops/performance/summary \
  -H "Authorization: Bearer $TOKEN" | jq .

# Payout health
curl -s http://localhost:3000/v1/ops/payouts/health \
  -H "Authorization: Bearer $TOKEN" | jq .
```

### Kubernetes Diagnostics

```bash
# Pod status
kubectl -n arc-platform get pods -o wide

# Recent pod events
kubectl -n arc-platform describe pod <pod-name>

# Application logs (last 100 lines)
kubectl -n arc-platform logs deployment/arc-api --tail=100

# Follow logs in real time
kubectl -n arc-platform logs -f deployment/arc-api

# Resource usage
kubectl -n arc-platform top pods
```

### Database Diagnostics

```bash
# Check database file
ls -la /app/data/arc-core.db*

# Check WAL size (large WAL indicates checkpoint issues)
ls -la /app/data/arc-core.db-wal

# Check migration status
sqlite3 /app/data/arc-core.db "SELECT * FROM arc_migrations ORDER BY applied_at DESC LIMIT 10;"

# Check table row counts
sqlite3 /app/data/arc-core.db "
  SELECT 'persons' AS tbl, COUNT(*) FROM persons
  UNION ALL SELECT 'master_assets', COUNT(*) FROM master_assets
  UNION ALL SELECT 'tokens', COUNT(*) FROM tokens
  UNION ALL SELECT 'orders', COUNT(*) FROM orders
  UNION ALL SELECT 'audit_log', COUNT(*) FROM audit_log;
"
```

---

## Common Failures

### Application Won't Start

| Symptom | Cause | Fix |
|---------|-------|-----|
| `EADDRINUSE` | Port 3000 already in use | Kill existing process or change `PORT` |
| `JWT_SECRET must be set` | Missing env var | Set `JWT_SECRET` (min 32 bytes) |
| `Cannot find module` | Build not run | Run `npm run build` |
| `Database is locked` | Multiple writers | Ensure single write process; check WAL mode |
| `Migration failed` | Schema conflict | Check migration SQL; restore from backup |

### 502 Bad Gateway (K8s)

1. Check pod status: `kubectl -n arc-platform get pods`
2. If `CrashLoopBackOff`: check logs for startup errors
3. If `Pending`: check resource quotas and node capacity
4. If readiness probe failing: check DB connectivity

### API Returns 401 Unauthorized

1. Token expired — refresh using `/v1/auth/refresh`
2. Token malformed — check `Authorization: Bearer <token>` format
3. JWT_SECRET mismatch — verify same secret across all instances
4. Account disabled/locked — check `persons` table `status` column

### API Returns 429 Too Many Requests

The platform uses tiered rate limiting:

| Tier | Max/minute | Routes |
|------|-----------|--------|
| Health | 1000 | `/health/*` |
| Default (Read) | 100 | `GET` endpoints |
| Write | 50 | `POST/PUT/PATCH/DELETE` |
| Auth | 10 | `/auth/login`, `/auth/password/*` |

Progressive penalties apply: repeated violations increase `Retry-After` by 2x, 3x, up to 4x.

**Fix**: Wait for `Retry-After` header duration. Check if a client is accidentally looping.

---

## Health Probe Failures

### Liveness Failure

**Impact**: Kubernetes will restart the pod.

The liveness check (`/health/live`) only verifies the Node.js event loop is responsive. Failure means the process is hanging.

**Common Causes**:
- Event loop blocked by synchronous operation
- Out of memory (check `kubectl top pod`)
- Deadlock in native module

**Fix**: Usually self-healing via pod restart. If recurring, check for CPU-intensive sync operations.

### Readiness Failure

**Impact**: Pod removed from service endpoints (no traffic routed).

The readiness check (`/health/ready`) verifies:
- Database: `SELECT 1` succeeds
- Storage: Uploads directory accessible (filesystem provider)
- Queue: Always OK for local provider
- Circuit breakers: No open circuits

**Status Meanings**:

| Status | Meaning |
|--------|---------|
| `healthy` | All checks pass, no open circuits |
| `degraded` | DB OK but storage down or circuit open |
| `unhealthy` | Database unreachable |

**Diagnosis**:

```bash
READY=$(curl -s http://localhost:3000/health/ready)
echo "$READY" | jq '.checks'
echo "$READY" | jq '.circuit_breakers'
```

---

## Database Issues

### SQLite WAL File Growing

The WAL (Write-Ahead Log) should be periodically checkpointed. A growing WAL indicates checkpoint issues.

```bash
# Check WAL size
ls -la /app/data/arc-core.db-wal

# Force checkpoint
sqlite3 /app/data/arc-core.db "PRAGMA wal_checkpoint(TRUNCATE);"
```

**Cause**: Long-running read transactions preventing checkpoint.

### Database Locked

SQLite supports one writer at a time. If you see `SQLITE_BUSY`:

1. Ensure only one API process writes to the database
2. Check for stuck transactions: `sqlite3 /app/data/arc-core.db "PRAGMA journal_mode;"`
3. Increase busy timeout: database config should set `pragma busy_timeout = 5000`

### Migration Failure

```bash
# Check which migrations are applied
sqlite3 /app/data/arc-core.db "SELECT * FROM arc_migrations ORDER BY id DESC LIMIT 5;"

# Check for partial state
sqlite3 /app/data/arc-core.db ".tables"
```

**Recovery**: Restore database from backup, then re-run migrations.

### Audit Log Immutability Violations

Migration `063` adds triggers that block `DELETE` and non-GDPR `UPDATE` on `audit_log`. If you see:

```
Error: Audit log entries are immutable — DELETE is blocked
```

This is by design. Only GDPR anonymization (setting `actor_id = '[redacted]'`) is allowed.

---

## Authentication Issues

### Token Refresh Loop

If clients repeatedly refresh tokens:

1. Check `JWT_ACCESS_EXPIRY` — if too short, increase from `15m`
2. Check clock skew between server and client
3. Verify refresh token hasn't been revoked

### MFA/TOTP Issues

```bash
# Check if MFA is enabled for user
sqlite3 /app/data/arc-core.db \
  "SELECT mfa_enabled, mfa_secret_set FROM persons WHERE email = 'user@example.com';"
```

**Reset MFA** (emergency, requires admin):
```bash
curl -X POST http://localhost:3000/v1/ops/persons/<person_id>/mfa/reset \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

### Bootstrap Secret

The `AUTH_BOOTSTRAP_SECRET` is for initial admin provisioning only:
1. Set the secret in env
2. Call `/v1/auth/password/bootstrap` with the secret
3. **Unset** the secret immediately after provisioning
4. If leaked, rotate immediately — it grants admin account creation

---

## Payment/Payout Failures

### Stripe Webhook Not Received

1. Verify `STRIPE_WEBHOOK_SECRET` matches Stripe Dashboard
2. Check Stripe Dashboard > Developers > Webhooks for delivery status
3. Verify endpoint URL is reachable from Stripe's IPs

### Payout Stuck in Processing

```bash
# Check payout status
curl -s http://localhost:3000/v1/ops/payouts/health \
  -H "Authorization: Bearer $TOKEN" | jq .

# List pending payouts
curl -s "http://localhost:3000/v1/ops/payouts?status=processing" \
  -H "Authorization: Bearer $TOKEN" | jq .
```

**Common Causes**:
- Stripe Connect account not fully onboarded
- Insufficient platform balance
- Payout below minimum threshold (`PAYOUT_MINIMUM_USD`)

### Revenue Split Mismatch

Check ledger entries for the order:

```bash
sqlite3 /app/data/arc-core.db "
  SELECT * FROM ledger_entries
  WHERE reference_type = 'order'
  AND reference_id = '<order_id>'
  ORDER BY created_at;
"
```

---

## Queue & Background Jobs

### Job Types

| Queue | Worker File | Schedule |
|-------|------------|----------|
| `email-send` | `emailService-impl.ts` | On demand |
| `cdc-export` | `jobs/cdcWorker.ts` | Every 60s |
| `webhook-deliver` | `jobs/webhookOutboxWorker.ts` | On demand |
| `holder-rewards` | `jobs/holderRewardUnlock.ts` | Periodic |
| `nft-mint` | `jobs/nftMintingQueue.ts` | On demand |
| `financial-cron` | `jobs/financialCron.ts` | Scheduled |
| `sla-watchdog` | `jobs/slaWatchdog.ts` | Continuous |

### Queue Provider

- **Local** (`QUEUE_PROVIDER=local`): Jobs run in-process via timers. Simple, no external dependencies. Suitable for single-instance deployments.
- **Redis** (`QUEUE_PROVIDER=redis`): Jobs run via BullMQ. Persistent, distributed, with automatic retries. Required for multi-instance deployments.

### Job Failures

```bash
# Check recent errors (may include job failures)
curl -s http://localhost:3000/v1/ops/errors/recent \
  -H "Authorization: Bearer $TOKEN" | jq '.data.errors[] | select(.route | contains("job"))'
```

For Redis provider:
```bash
# Check Redis queue stats
redis-cli -u $REDIS_URL INFO clients
redis-cli -u $REDIS_URL KEYS "bull:*"
```

---

## Circuit Breaker States

The platform uses circuit breakers for external service calls. States:

| State | Meaning | Action |
|-------|---------|--------|
| `CLOSED` | Normal operation | None |
| `OPEN` | Service down, requests short-circuited | Check external service |
| `HALF_OPEN` | Testing recovery | Wait for probe request |

**Check circuit breaker status**:

```bash
curl -s http://localhost:3000/health/ready | jq '.circuit_breakers'
```

**When a circuit opens**, a `critical` alert fires via `alertCircuitBreakerOpen`. The readiness probe status changes to `degraded`.

**Recovery**: Circuit breakers auto-recover after a configurable timeout. If stuck open, restart the pod to reset the breaker state.

---

## Rate Limiting Issues

### Progressive Penalties

The rate limiter applies escalating penalties to repeat violators:

| Violation # | Multiplier | Effective Cooldown |
|-------------|-----------|-------------------|
| 1st | 1x | 60s |
| 2nd | 2x | 120s |
| 3rd | 3x | 180s |
| 4th+ | 4x (max) | 240s |

Penalties decay after the rate limit window expires.

### Tier-Scoped Keys

Rate limits are scoped by `tier:ip`, so health probes don't consume API rate limit budget:

```
health:10.0.0.1  → 1000 req/min
default:10.0.0.1 →  100 req/min
write:10.0.0.1   →   50 req/min
auth:10.0.0.1    →   10 req/min
```

### Exempt IPs

Add trusted IPs to `RATE_LIMIT_ALLOW_LIST` (comma-separated):

```
RATE_LIMIT_ALLOW_LIST=10.0.0.1,192.168.1.100
```

---

## Storage Issues

### Filesystem Provider

```bash
# Verify upload directory exists and is writable
ls -la $MEDIA_STORAGE_PATH
touch $MEDIA_STORAGE_PATH/.write-test && rm $MEDIA_STORAGE_PATH/.write-test
```

### S3/R2 Provider

```bash
# Test S3 connectivity
aws s3 ls s3://$S3_BUCKET/ --region $S3_REGION

# Check for permission issues
aws s3api head-bucket --bucket $S3_BUCKET --region $S3_REGION
```

---

## Alert Response Playbooks

### `payout.failure` (Critical)

**Trigger**: Payout failed for an artist.

1. Check Stripe Dashboard for error details
2. Verify artist's Stripe Connect status
3. Check platform balance
4. Retry payout manually via admin portal or API

### `circuit_breaker.open.*` (Critical)

**Trigger**: External service circuit breaker opened.

1. Identify which circuit: check readiness probe
2. Verify external service status (Stripe, S3, AI provider)
3. Circuit will auto-recover; monitor half-open transitions
4. If persistent, check network/firewall configuration

### `webhook.failure` (Warning)

**Trigger**: Outbound webhook delivery failed.

1. Check target URL is reachable
2. Verify webhook signature configuration
3. Webhooks auto-retry with exponential backoff
4. Check outbox table for stuck entries

### `sla.miss` (Warning)

**Trigger**: API response exceeded SLA threshold.

1. Check performance summary for latency trends
2. Look for slow queries in recent errors
3. Check database WAL size (large WAL = slow checkpoints)
4. Consider connection pool exhaustion

### `db.slow_query` (Info)

**Trigger**: Query exceeded slow-query threshold.

1. Identify the query from alert context
2. Run `EXPLAIN QUERY PLAN` on the query
3. Check for missing indexes
4. Consider query optimization or pagination

### `mint.backlog` (Warning)

**Trigger**: NFT minting queue depth exceeded threshold.

1. Check blockchain provider status (Polygon RPC)
2. Verify platform wallet has sufficient MATIC for gas
3. Check for failed mint transactions
4. Consider temporarily pausing new mints

### `ai.slow.*` (Warning)

**Trigger**: AI service response exceeded threshold (default 10s).

1. Check OpenAI API status page
2. Verify API key is valid and has quota
3. Consider reducing batch size or model complexity
4. Check `AI_MONTHLY_BUDGET` — may be throttled
