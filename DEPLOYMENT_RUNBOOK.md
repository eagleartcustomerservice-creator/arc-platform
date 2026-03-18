# ARC Admin Portal - Deployment Runbook

**Version**: 1.0.0
**Last Updated**: February 15, 2026
**Status**: Production Ready ✅

---

## Table of Contents

1. [Pre-Deployment Checklist](#pre-deployment-checklist)
2. [Deployment Steps](#deployment-steps)
3. [Post-Deployment Verification](#post-deployment-verification)
4. [Rollback Procedures](#rollback-procedures)
5. [Monitoring & Alerts](#monitoring--alerts)
6. [Troubleshooting](#troubleshooting)

---

## Pre-Deployment Checklist

### ✅ Code Quality Gates

- [ ] **All tests passing** (23/23 backend, 29 frontend, 30 E2E)
  ```bash
  npm run build:app
  NODE_ENV=test node --experimental-strip-types --test tests/**/*.test.ts
  ```

- [ ] **TypeScript compilation** (zero errors)
  ```bash
  npm run typecheck
  cd web && npm run typecheck
  ```

- [ ] **ESLint validation** (zero errors/warnings)
  ```bash
  npm run lint
  cd web && npm run lint
  ```

- [ ] **Bundle budgets** (all portals under limits)
  ```bash
  cd web && npm run gate:bundle-budgets
  ```

### ✅ Security Review

- [ ] **No hardcoded secrets** in environment files
- [ ] **Admin capability enforcement** (`cap:ops.admin` on all endpoints)
- [ ] **SQL injection prevention** (prepared statements used)
- [ ] **Input validation** (all endpoints have schema validation)
- [ ] **Rate limiting** configured for admin endpoints
- [ ] **CORS** properly configured for admin portal

### ✅ Database Readiness

- [ ] **Migrations applied** to staging environment
  ```bash
  npm run db:migrate:staging
  ```

- [ ] **Database indexes** verified for admin queries
  ```sql
  -- Verify indexes exist
  PRAGMA index_list('financial_transactions');
  PRAGMA index_list('people');
  PRAGMA index_list('domain_event');
  ```

- [ ] **Backup created** before deployment
  ```bash
  ./scripts/db-backup.sh
  ```

### ✅ Infrastructure

- [ ] **K8s cluster** health verified
  ```bash
  kubectl get nodes
  kubectl get pods -n arc-staging
  ```

- [ ] **ConfigMaps & Secrets** updated
  ```bash
  kubectl get configmap -n arc-staging
  kubectl get secrets -n arc-staging
  ```

- [ ] **Resource quotas** sufficient for admin portal
  ```bash
  kubectl describe quota -n arc-staging
  ```

- [ ] **Ingress rules** configured for admin subdomain
  ```bash
  kubectl get ingress -n arc-staging
  ```

### ✅ Monitoring

- [ ] **Prometheus** scraping admin API metrics
- [ ] **Grafana dashboards** created for admin portal
- [ ] **Alertmanager** rules configured for admin endpoints
- [ ] **Slack integration** tested for critical alerts

---

## Deployment Steps

### Stage 1: Staging Deployment

#### 1.1 Build & Push Docker Images

```bash
# Build all images
docker build -t arc-api:v1.9.0-staging -f Dockerfile.api .
docker build -t arc-admin:v1.9.0-staging -f web/admin/Dockerfile .

# Tag for registry
docker tag arc-api:v1.9.0-staging gcr.io/arc-platform/api:v1.9.0-staging
docker tag arc-admin:v1.9.0-staging gcr.io/arc-platform/admin:v1.9.0-staging

# Push to registry
docker push gcr.io/arc-platform/api:v1.9.0-staging
docker push gcr.io/arc-platform/admin:v1.9.0-staging
```

#### 1.2 Apply Database Migrations

```bash
# Run migrations in staging
kubectl exec -it deployment/arc-api-staging -n arc-staging -- \
  npm run db:migrate

# Verify migration applied
kubectl exec -it deployment/arc-api-staging -n arc-staging -- \
  npm run db:migrate:status
```

#### 1.3 Deploy to Staging

```bash
# Apply Kubernetes manifests
kubectl apply -k infra/k8s/overlays/staging

# Watch rollout
kubectl rollout status deployment/arc-api-staging -n arc-staging
kubectl rollout status deployment/arc-admin-staging -n arc-staging

# Verify pods running
kubectl get pods -n arc-staging -l app=arc-api
kubectl get pods -n arc-staging -l app=arc-admin
```

#### 1.4 Verify Staging Deployment

```bash
# Check pod logs
kubectl logs -f deployment/arc-api-staging -n arc-staging --tail=100
kubectl logs -f deployment/arc-admin-staging -n arc-staging --tail=100

# Test admin API endpoint
curl -H "Authorization: Bearer $STAGING_TOKEN" \
  https://api-staging.arc.io/v1/ops/health/services

# Test admin portal
curl https://admin-staging.arc.io/
```

#### 1.5 Run Smoke Tests

```bash
# Backend smoke tests
npm run test:smoke:staging

# E2E smoke tests
cd web && npm run e2e:staging -- e2e/admin.spec.ts

# Manual verification checklist:
# ✓ Login to admin portal
# ✓ Navigate to Users page
# ✓ Navigate to Analytics page
# ✓ Navigate to Transactions page
# ✓ Test filters and search
# ✓ Verify Settings page loads
# ✓ Verify WorkflowBuilder opens
# ✓ Verify WebhookDebugger works
```

#### 1.6 Staging Soak Test

**Wait 4-8 hours** while monitoring:
- Response times (<200ms p95)
- Error rates (<0.1%)
- Memory usage (stable, no leaks)
- CPU usage (<50% average)

```bash
# Monitor metrics
kubectl top pods -n arc-staging

# Check logs for errors
kubectl logs -f deployment/arc-api-staging -n arc-staging | grep -i error

# Prometheus queries
http_request_duration_seconds{namespace="arc-staging",path=~"/ops/.*"}
http_requests_total{namespace="arc-staging",status=~"5.."}
```

### Stage 2: Production Deployment

**Approval Required**: Get sign-off from stakeholders before proceeding

#### 2.1 Pre-Production Final Checks

```bash
# Verify staging still healthy
curl https://api-staging.arc.io/v1/ops/health/services

# Re-run full test suite
npm run test:all

# Verify no uncommitted changes
git status

# Tag release
git tag -a v1.9.0 -m "Admin Portal v1.9.0 - Production Ready"
git push origin v1.9.0
```

#### 2.2 Build Production Images

```bash
# Build with production optimizations
docker build -t arc-api:v1.9.0 -f Dockerfile.api .
docker build -t arc-admin:v1.9.0 -f web/admin/Dockerfile .

# Tag for production
docker tag arc-api:v1.9.0 gcr.io/arc-platform/api:v1.9.0
docker tag arc-admin:v1.9.0 gcr.io/arc-platform/admin:v1.9.0
docker tag arc-api:v1.9.0 gcr.io/arc-platform/api:latest
docker tag arc-admin:v1.9.0 gcr.io/arc-platform/admin:latest

# Push to registry
docker push gcr.io/arc-platform/api:v1.9.0
docker push gcr.io/arc-platform/admin:v1.9.0
docker push gcr.io/arc-platform/api:latest
docker push gcr.io/arc-platform/admin:latest
```

#### 2.3 Database Backup

```bash
# Create full backup
./scripts/db-backup.sh production

# Verify backup integrity
sqlite3 backups/arc-production-$(date +%Y%m%d).db "PRAGMA integrity_check;"

# Test restore procedure (on separate test database)
./scripts/db-restore-test.sh
```

#### 2.4 Apply Production Migrations

```bash
# Dry-run migrations
kubectl exec -it deployment/arc-api-production -n arc-production -- \
  npm run db:migrate:dry-run

# Apply migrations
kubectl exec -it deployment/arc-api-production -n arc-production -- \
  npm run db:migrate

# Verify
kubectl exec -it deployment/arc-api-production -n arc-production -- \
  npm run db:migrate:status
```

#### 2.5 Canary Deployment

```bash
# Deploy canary (10% traffic)
kubectl apply -f infra/k8s/overlays/production/canary.yaml

# Monitor canary metrics for 30 minutes
kubectl logs -f deployment/arc-api-canary -n arc-production

# Compare error rates
# Canary vs Production baseline:
# - Error rate delta < 0.5%
# - P95 latency delta < 50ms
# - No new error types
```

#### 2.6 Full Production Rollout

```bash
# If canary successful, promote to full deployment
kubectl apply -k infra/k8s/overlays/production

# Watch rollout (rolling update strategy)
kubectl rollout status deployment/arc-api-production -n arc-production
kubectl rollout status deployment/arc-admin-production -n arc-production

# Verify all pods healthy
kubectl get pods -n arc-production -l app=arc-api
kubectl get pods -n arc-production -l app=arc-admin
```

#### 2.7 Production Verification

```bash
# Health check
curl -H "Authorization: Bearer $PROD_TOKEN" \
  https://api.arc.io/v1/ops/health/services

# Verify admin portal accessible
curl https://admin.arc.io/

# Test critical endpoints
curl -H "Authorization: Bearer $PROD_TOKEN" \
  https://api.arc.io/v1/ops/users?limit=10

curl -H "Authorization: Bearer $PROD_TOKEN" \
  https://api.arc.io/v1/ops/analytics/financial?period=7d
```

---

## Post-Deployment Verification

### Immediate Verification (0-15 minutes)

✅ **Health Checks**
```bash
# All services healthy
kubectl get pods -n arc-production
# All pods should be Running (1/1)

# API responding
curl https://api.arc.io/v1/health
# Should return: {"status":"healthy"}

# Admin portal loading
curl -I https://admin.arc.io/
# Should return: HTTP/2 200
```

✅ **Admin API Endpoints**
```bash
# Test each endpoint category
# Users
curl -H "Authorization: Bearer $TOKEN" https://api.arc.io/v1/ops/users

# Transactions
curl -H "Authorization: Bearer $TOKEN" https://api.arc.io/v1/ops/transactions

# Analytics
curl -H "Authorization: Bearer $TOKEN" https://api.arc.io/v1/ops/analytics/revenue?period=7d

# Monitoring
curl -H "Authorization: Bearer $TOKEN" https://api.arc.io/v1/ops/health/services
```

✅ **Manual UI Verification**
1. Login to https://admin.arc.io/
2. Navigate to Users page - verify data loads
3. Navigate to Analytics page - verify charts render
4. Navigate to Transactions page - verify table loads
5. Test filters and search functionality
6. Open Settings page - verify controls work
7. Test WorkflowBuilder modal
8. Test WebhookDebugger panel

### Monitoring Verification (15-60 minutes)

✅ **Metrics Collection**
```bash
# Prometheus metrics
curl https://metrics.arc.io/metrics | grep ops_requests_total

# Grafana dashboards
# - Check "Admin Portal Overview" dashboard
# - Check "API Performance" dashboard
# - Verify data flowing for all admin endpoints
```

✅ **Logging**
```bash
# Check logs aggregation
kubectl logs -n arc-production deployment/arc-api | tail -100

# Verify log structure
# Should see: timestamp, level, msg, path, method, status, duration
```

✅ **Alerting**
```bash
# Trigger test alert
curl -X POST https://api.arc.io/v1/ops/test/alert

# Verify received in Slack #arc-alerts channel
```

### Extended Monitoring (1-24 hours)

✅ **Performance Baselines**
- P50 latency: <50ms
- P95 latency: <200ms
- P99 latency: <500ms
- Error rate: <0.1%
- Availability: >99.9%

✅ **Resource Usage**
- CPU: <50% average, <80% peak
- Memory: <2GB per pod, no leaks
- Disk: <10% growth per day
- Network: <100Mbps sustained

✅ **Database Performance**
- Query time: <10ms p95
- Connection pool: <50% utilization
- No long-running queries (>1s)

---

## Rollback Procedures

### Scenario 1: Failed Health Checks

**Symptoms**: Pods failing liveness/readiness probes

**Immediate Action**:
```bash
# Rollback deployment
kubectl rollout undo deployment/arc-api-production -n arc-production
kubectl rollout undo deployment/arc-admin-production -n arc-production

# Verify rollback successful
kubectl rollout status deployment/arc-api-production -n arc-production
```

### Scenario 2: High Error Rate

**Symptoms**: Error rate >1% for 5 minutes

**Immediate Action**:
```bash
# Check recent logs
kubectl logs deployment/arc-api-production -n arc-production --tail=100

# If admin API errors, rollback API deployment
kubectl rollout undo deployment/arc-api-production -n arc-production

# Monitor error rate decline
watch 'kubectl logs deployment/arc-api-production -n arc-production | grep -c ERROR'
```

### Scenario 3: Database Migration Failure

**Symptoms**: Migration script fails, database inconsistent state

**Immediate Action**:
```bash
# DO NOT rollback deployment yet
# First, check migration status
kubectl exec -it deployment/arc-api-production -n arc-production -- \
  npm run db:migrate:status

# Restore from backup
./scripts/db-restore.sh backups/arc-production-20260215.db

# Verify restore
sqlite3 data/arc.db "PRAGMA integrity_check;"

# Re-run migrations if needed
kubectl exec -it deployment/arc-api-production -n arc-production -- \
  npm run db:migrate

# If migration still fails, rollback deployment
kubectl rollout undo deployment/arc-api-production -n arc-production
```

### Scenario 4: Admin Portal Unavailable

**Symptoms**: 502/503 errors on admin.arc.io

**Immediate Action**:
```bash
# Check admin pod status
kubectl get pods -n arc-production -l app=arc-admin

# Check logs
kubectl logs deployment/arc-admin-production -n arc-production --tail=100

# Rollback admin deployment
kubectl rollout undo deployment/arc-admin-production -n arc-production

# Verify admin portal accessible
curl -I https://admin.arc.io/
```

### Post-Rollback Actions

1. **Notify team** in #arc-incidents Slack channel
2. **Preserve logs** for post-mortem
   ```bash
   kubectl logs deployment/arc-api-production -n arc-production > incident-logs.txt
   ```
3. **Document incident** in incident tracker
4. **Schedule post-mortem** within 24 hours
5. **Update runbook** with lessons learned

---

## Monitoring & Alerts

### Prometheus Metrics

**Admin API Metrics** (auto-collected):
- `http_requests_total{path=~"/ops/.*"}` - Request count
- `http_request_duration_seconds{path=~"/ops/.*"}` - Response time
- `http_request_size_bytes{path=~"/ops/.*"}` - Request size
- `http_response_size_bytes{path=~"/ops/.*"}` - Response size

**Custom Metrics**:
```typescript
// Add to src/routes/adminApi.ts if needed
fastify.decorate('metrics', {
  opsRequestsTotal: new Counter({
    name: 'ops_requests_total',
    help: 'Total admin operations requests',
    labelNames: ['endpoint', 'method', 'status']
  }),
  opsRequestDuration: new Histogram({
    name: 'ops_request_duration_seconds',
    help: 'Admin operations request duration',
    labelNames: ['endpoint', 'method']
  })
});
```

### Alertmanager Rules

**Critical Alerts** (PagerDuty + Slack):
```yaml
# High admin API error rate
- alert: AdminAPIHighErrorRate
  expr: |
    rate(http_requests_total{path=~"/ops/.*",status=~"5.."}[5m]) > 0.01
  for: 5m
  labels:
    severity: critical
  annotations:
    summary: "Admin API error rate above 1%"

# Admin API slow responses
- alert: AdminAPISlowResponses
  expr: |
    histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{path=~"/ops/.*"}[5m])) > 1
  for: 10m
  labels:
    severity: critical
  annotations:
    summary: "Admin API P95 latency above 1s"

# Admin portal unavailable
- alert: AdminPortalDown
  expr: |
    up{job="arc-admin"} == 0
  for: 2m
  labels:
    severity: critical
  annotations:
    summary: "Admin portal is down"
```

**Warning Alerts** (Slack only):
```yaml
# Admin API elevated latency
- alert: AdminAPIElevatedLatency
  expr: |
    histogram_quantile(0.95, rate(http_request_duration_seconds_bucket{path=~"/ops/.*"}[5m])) > 0.5
  for: 15m
  labels:
    severity: warning
  annotations:
    summary: "Admin API P95 latency above 500ms"

# High admin activity
- alert: AdminHighActivity
  expr: |
    rate(http_requests_total{path=~"/ops/.*"}[5m]) > 100
  for: 30m
  labels:
    severity: warning
  annotations:
    summary: "Unusually high admin activity (>100 req/s)"
```

### Grafana Dashboards

**Admin Portal Overview Dashboard**:
- Request rate (by endpoint)
- Error rate (by endpoint)
- P50/P95/P99 latency (by endpoint)
- Active admin sessions
- Top users by activity
- Recent admin actions

**Admin API Performance Dashboard**:
- Response time distribution
- Request/response payload sizes
- Database query performance
- Cache hit rates
- Resource utilization (CPU, memory)

**Import dashboards**:
```bash
# Upload JSON to Grafana
curl -X POST http://grafana:3000/api/dashboards/db \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $GRAFANA_TOKEN" \
  -d @infra/grafana/admin-portal-overview.json
```

---

## Troubleshooting

### Issue: Admin API Returns 403 Forbidden

**Diagnosis**:
```bash
# Check actor capabilities
kubectl logs deployment/arc-api-production -n arc-production | grep "cap:ops.admin"

# Verify JWT token
echo $TOKEN | base64 -d | jq .

# Check capability assignment
curl -H "Authorization: Bearer $TOKEN" https://api.arc.io/v1/auth/whoami
```

**Solution**:
- Ensure user has `cap:ops.admin` capability
- Verify JWT token includes capability in claims
- Check role mapping in `src/auth/roleMap.ts`

### Issue: Admin Portal Shows "No Data"

**Diagnosis**:
```bash
# Check API connectivity
curl -H "Authorization: Bearer $TOKEN" https://api.arc.io/v1/ops/users

# Check browser console for errors
# F12 → Console tab

# Verify CORS headers
curl -I -H "Origin: https://admin.arc.io" https://api.arc.io/v1/ops/users
```

**Solution**:
- Verify API base URL in `web/admin/lib/adminApi.ts`
- Check CORS configuration allows admin.arc.io origin
- Verify authentication token stored in browser

### Issue: Slow Analytics Queries

**Diagnosis**:
```bash
# Check query execution time
sqlite3 data/arc.db "EXPLAIN QUERY PLAN SELECT ..."

# Monitor database performance
kubectl exec -it deployment/arc-api-production -n arc-production -- \
  sqlite3 /data/arc.db "PRAGMA stats;"
```

**Solution**:
- Add missing indexes
- Implement query result caching
- Reduce query period (use 7d instead of 365d)
- Add pagination for large result sets

### Issue: WorkflowBuilder Not Saving

**Diagnosis**:
```bash
# Check API endpoint
curl -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"test","trigger":{...}}' \
  https://api.arc.io/v1/ops/workflows

# Check browser network tab
# F12 → Network tab → look for failed requests
```

**Solution**:
- Implement POST /ops/workflows endpoint (currently mock)
- Add workflow persistence to database
- Verify request payload matches expected schema

---

## Emergency Contacts

- **On-Call Engineer**: `oncall@arc.io`
- **Platform Team**: `#arc-platform` (Slack)
- **Security Team**: `#arc-security` (Slack)
- **Incident Commander**: `incidents@arc.io`

## Escalation Path

1. **Level 1** (0-15min): On-call engineer investigates
2. **Level 2** (15-30min): Platform team lead engaged
3. **Level 3** (30-60min): Engineering manager + CTO notified
4. **Level 4** (>60min): Executive team + customer communications

---

## Post-Deployment Checklist

- [ ] All pods running and healthy
- [ ] All endpoints responding correctly
- [ ] Monitoring/alerting confirmed working
- [ ] Error rates within acceptable limits
- [ ] Performance metrics within baselines
- [ ] Admin users notified of deployment
- [ ] Documentation updated
- [ ] Incident runbook updated (if needed)
- [ ] Deployment tagged in git
- [ ] Deployment logged in change management system
- [ ] Team notified in #arc-releases

---

**Document Version**: 1.0.0
**Owner**: Platform Team
**Last Tested**: February 15, 2026
**Next Review**: March 15, 2026
