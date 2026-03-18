# ARC Platform — Load Test Baseline

**Version**: 1.3.0
**Last Updated**: 2026-02-13

---

## Overview

This document establishes the performance baseline for the ARC platform under load. Load tests verify that the platform can handle expected production traffic patterns without degradation.

## Test Environment

| Parameter | Value |
|-----------|-------|
| Runtime | Node.js 22.x |
| Database | SQLite 3.45+ (WAL mode, better-sqlite3) |
| Queue | Local (in-process) |
| Test Duration | 10-30s per scenario |
| Hardware | Single process (no horizontal scaling) |

## Test Suites

### Phase 1: Database Performance Benchmarks

Internal benchmarks that test raw query and operation performance without HTTP overhead.

| File | Scenarios | Description |
|------|-----------|-------------|
| `performance.bench.ts` | 9 | Marketplace search, token queries, cache performance, order queries, payment splits |
| `concurrency.bench.ts` | 7 | Webhook dispatch, auth crypto, print queue state machine, ledger writes, migration startup |

### Phase 2: HTTP Load Tests

End-to-end load tests against a running server using concurrent HTTP connections.

| File | Scenarios | Description |
|------|-----------|-------------|
| `load-health.ts` | 2 | Liveness/readiness probes under high concurrency |
| `load-read-heavy.ts` | 3 | Marketplace browsing traffic pattern |
| `load-auth.ts` | 2 | Auth endpoint flood + rate limiter verification |
| `load-mixed.ts` | 1 | Realistic mixed workload (60% read / 30% search / 10% health) |

## Running Tests

```bash
# All benchmarks + load tests (requires running server)
bash scripts/run-load-test.sh

# Custom target URL
bash scripts/run-load-test.sh https://staging-api.arc.art

# Longer duration
LOAD_TEST_DURATION=30 bash scripts/run-load-test.sh

# DB benchmarks only (no server needed)
NODE_ENV=test node --test tests/benchmarks/performance.bench.ts
NODE_ENV=test node --test tests/benchmarks/concurrency.bench.ts

# Individual HTTP load test
LOAD_TEST_URL=http://localhost:3000 node --test tests/benchmarks/load-health.ts

# CI/Release load SLO gate (blocking)
bash scripts/gate-load-slo.sh http://localhost:3000
```

## Performance Thresholds

### Database Operations

| Operation | Avg | p95 | p99 | Throughput |
|-----------|-----|-----|-----|------------|
| Active Listings Query | < 10ms | < 15ms | — | > 100 ops/s |
| Filtered Search | < 12ms | < 18ms | — | — |
| Single Token Lookup | < 5ms | < 8ms | — | — |
| Tokens by Master | < 8ms | < 12ms | — | — |
| Tokens by Owner | < 8ms | — | — | — |
| Master Asset (Cached) | < 0.1ms | < 0.2ms | — | — |
| Master Asset (No Cache) | < 5ms | — | — | — |
| Payment Split Calc | < 0.5ms | — | — | > 2000 ops/s |
| User Order History | < 5ms | < 8ms | — | — |
| Webhook Dispatch (10 ep) | < 5ms | < 10ms | — | > 100 ops/s |
| Webhook Dispatch (1 ep) | < 2ms | — | — | > 500 ops/s |
| hashToken (SHA-256) | < 0.1ms | — | — | > 10000 ops/s |
| mintRefreshToken | < 0.5ms | — | — | > 2000 ops/s |
| HMAC-SHA256 Signing | < 0.05ms | — | — | > 20000 ops/s |
| Ledger Double-Entry | < 2ms | — | — | > 500 ops/s |
| Ledger Transactional | < 3ms | — | — | > 300 ops/s |
| Print Queue Lifecycle | < 20ms | < 30ms | — | — |
| Migration (63 files) | < 5000ms | — | — | — |

### HTTP Endpoints

| Scenario | Throughput | p99 Latency | Error Rate |
|----------|-----------|-------------|------------|
| Health Probes (liveness) | > 100 req/s | < 100ms | 0% |
| Health Probes (readiness) | > 50 req/s | < 200ms | 0% |
| Marketplace Featured | > 20 req/s | < 500ms | 0% |
| Marketplace Listings | > 20 req/s | < 500ms | 0% |
| Master Assets List | > 20 req/s | < 500ms | 0% |
| Auth Login (flood) | — | < 2000ms | 0% (conn) |
| Auth Refresh (flood) | — | < 2000ms | 0% (conn) |
| Mixed Workload | > 20 req/s | < 1000ms | 0% |

### Rate Limiting Verification

Auth endpoints enforce a 10 req/min tier. Under flood conditions:
- Expect mix of 401 (invalid credentials) and 429 (rate limited) responses
- Progressive penalty multiplier: 1x → 2x → 3x → 4x on repeated violations
- Connection errors must remain 0 (rate limiting returns 429, doesn't drop connections)

## Capacity Estimates

Based on single-instance SQLite performance:

| Metric | Single Instance | With Redis Queue |
|--------|-----------------|-----------------|
| Max sustained read RPS | ~500 | ~500 |
| Max sustained write RPS | ~100 | ~200 (queue offload) |
| Max concurrent connections | ~200 | ~200 |
| Recommended max RPS (mixed) | ~300 | ~400 |
| SQLite write throughput | ~500 tx/s | ~500 tx/s |

### Scaling Recommendations

1. **Vertical**: Increase CPU/memory for single-instance gains. SQLite benefits most from faster disks (SSD/NVMe) and more memory for page cache.

2. **Horizontal (read replicas)**: For read-heavy workloads, use Litestream to replicate to read-only SQLite instances. Each replica can serve ~500 read RPS.

3. **Queue offload**: Switch `QUEUE_PROVIDER=redis` to offload background work (emails, CDC, webhooks) to separate workers, freeing the API process for request handling.

4. **K8s HPA**: The production overlay configures HPA with min 2 / max 8 replicas at 70% CPU target. Note: SQLite does not support multiple writers, so only one replica should handle writes (use sticky sessions or leader election).

## Memory Stability

Load tests verify memory stability over the test duration:
- No memory leaks detected during 30s sustained load
- SQLite WAL mode prevents unbounded memory growth
- Query cache (LRU) bounded at configured max entries

## Related Documents

- [Deployment Runbook](./DEPLOYMENT_RUNBOOK.md)
- [SLO & Alerting Baseline](./SLO-ALERTING.md)
- [Troubleshooting Guide](./TROUBLESHOOTING.md)
