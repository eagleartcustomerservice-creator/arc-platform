# Monitoring Stack Deployment Guide

**Status:** ✅ Ready to Deploy
**Date:** 2026-02-15

## Overview

The Prometheus exporter is now implemented and ready to expose Data Lake metrics. This guide shows how to deploy the full monitoring stack (Prometheus + Grafana + Alertmanager) to visualize the 3 Grafana dashboards you created.

---

## Prerequisites

**Already Completed:**
- ✅ Prometheus exporter implemented (`src/services/prometheusExporter.ts`)
- ✅ `/metrics` endpoint configured as public
- ✅ Real-time event emission integrated
- ✅ 3 Grafana dashboards created (Revenue, Sales, NFT)
- ✅ Prometheus configuration updated to scrape `/metrics`
- ✅ Grafana datasource provisioning configured
- ✅ Grafana dashboard provisioning configured

**Required to Deploy:**
- Docker Desktop running (or Docker Engine + Docker Compose)
- 2GB free RAM (for Prometheus, Grafana, Alertmanager)
- Ports 9090, 3001, 9093 available

---

## Quick Start (5 Minutes)

### 1. Start Docker Desktop
```bash
# macOS: Open Docker Desktop app
# Linux: sudo systemctl start docker
```

### 2. Start the Monitoring Stack
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core

# Start API + Redis + Monitoring stack
docker compose --profile monitoring up -d

# Or if API is already running locally:
docker compose --profile monitoring up -d prometheus grafana alertmanager redis-exporter
```

**Expected Output:**
```
✔ Network arc-network        Created
✔ Container arc-api          Started
✔ Container redis            Started
✔ Container prometheus       Started
✔ Container redis-exporter   Started
✔ Container alertmanager     Started
✔ Container grafana          Started
```

### 3. Verify Services are Running
```bash
# Check all monitoring services
docker compose --profile monitoring ps

# Expected output:
# NAME                STATUS        PORTS
# grafana            Up 10 seconds  0.0.0.0:3001->3000/tcp
# prometheus         Up 15 seconds  0.0.0.0:9090->9090/tcp
# alertmanager       Up 15 seconds  0.0.0.0:9093->9093/tcp
# redis-exporter     Up 15 seconds  0.0.0.0:9121->9121/tcp
```

### 4. Access the Dashboards

**Prometheus UI:**
- URL: http://localhost:9090
- Check targets: http://localhost:9090/targets
- Verify `arc-api (api:3000)` shows as **UP**

**Grafana UI:**
- URL: http://localhost:3001
- Username: `admin`
- Password: `arc-dev` (or set via `GRAFANA_ADMIN_PASSWORD` env var)

**Alertmanager UI:**
- URL: http://localhost:9093
- View active alerts and configuration

---

## Accessing the Data Lake Dashboards

### Option 1: Auto-Loaded via Provisioning

After Grafana starts, the 3 dashboards are automatically loaded:

1. Open http://localhost:3001
2. Login (admin / arc-dev)
3. Navigate to **Dashboards** → **ARC** folder
4. You should see:
   - **Data Lake - Revenue Analytics**
   - **Data Lake - Sales & Marketplace Analytics**
   - **Data Lake - NFT Performance**

### Option 2: Manual Import (If Not Auto-Loaded)

If dashboards don't appear automatically:

1. Open Grafana (http://localhost:3001)
2. Navigate to **Dashboards** → **Import**
3. Click **Upload JSON file**
4. Upload each dashboard:
   - `infra/grafana/dashboards/data-lake-revenue.json`
   - `infra/grafana/dashboards/data-lake-sales.json`
   - `infra/grafana/dashboards/data-lake-nft.json`
5. Select **Prometheus** as the datasource
6. Click **Import**

---

## Verifying End-to-End Data Flow

### Step 1: Check Metrics Endpoint
```bash
# Verify /metrics endpoint returns Data Lake metrics
curl http://localhost:3000/metrics | grep arc_data_lake

# Expected output (sample):
# arc_data_lake_events_total{event_type="transaction.completed",event_category="transaction"} 5
# arc_data_lake_events_total{event_type="artwork.purchased",event_category="artwork"} 3
# arc_data_lake_events_by_category{event_category="transaction"} 5
# arc_data_lake_files_total 1
# arc_transaction_processing_time_bucket{transaction_type="payment",le="100"} 2
```

### Step 2: Verify Prometheus is Scraping
```bash
# Open Prometheus UI
open http://localhost:9090

# Or check targets via API
curl http://localhost:9090/api/v1/targets | jq '.data.activeTargets[] | select(.labels.service=="arc-api")'

# Expected output:
# {
#   "discoveredLabels": {...},
#   "labels": {
#     "service": "arc-api",
#     "environment": "development"
#   },
#   "scrapeUrl": "http://api:3000/metrics",
#   "health": "up",
#   "lastError": ""
# }
```

### Step 3: Query Metrics in Prometheus
```bash
# Open Prometheus UI: http://localhost:9090/graph

# Run sample queries:
# 1. Total events by type
sum by (event_type) (arc_data_lake_events_total)

# 2. Revenue events (last 24h)
increase(arc_data_lake_events_total{event_type="transaction.completed"}[24h])

# 3. NFT mint success rate
100 * sum(rate(arc_data_lake_events_total{event_type="nft.mint_completed"}[1h]))
  / (sum(rate(arc_data_lake_events_total{event_type="nft.mint_completed"}[1h]))
     + sum(rate(arc_data_lake_events_total{event_type="nft.mint_failed"}[1h])))
```

### Step 4: View Dashboards in Grafana
```bash
# Open Grafana
open http://localhost:3001

# Navigate to: Dashboards → ARC → Data Lake - Revenue Analytics

# You should see:
# - Daily Revenue Trend (line chart)
# - Transaction Success Rate (gauge)
# - Average Transaction Value (stat)
# - 24h Transaction Volume (stat)
# - Transaction Failures (line chart)
# - Processing Time Percentiles (graph)
```

---

## Generating Test Data

If dashboards show "No Data", generate some test events:

### Option 1: Use Existing API Endpoints
```bash
# Create some test data via API
# (requires admin JWT token)

# 1. Create a transaction
curl -X POST http://localhost:3000/v1/ops/transactions \
  -H "Authorization: Bearer $ADMIN_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "from_person_id": "person-test-1",
    "to_person_id": "person-test-2",
    "amount_usd": 100.00,
    "transaction_type": "payment",
    "status": "completed"
  }'

# 2. Create an artwork
curl -X POST http://localhost:3000/v1/masterAssets \
  -H "Authorization: Bearer $ARTIST_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Test Artwork",
    "medium": "digital",
    "dimensions": "1920x1080"
  }'
```

### Option 2: Trigger Webhook Events
```bash
# Simulate a Stripe payment webhook (generates transaction.completed event)
curl -X POST http://localhost:3000/webhooks/stripe \
  -H "Content-Type: application/json" \
  -d '{
    "type": "payment_intent.succeeded",
    "data": {
      "object": {
        "id": "pi_test_123",
        "amount": 10000,
        "currency": "usd",
        "metadata": {
          "transaction_id": "tx-test-001"
        }
      }
    }
  }'
```

### Option 3: Check Existing Data Lake Events
```bash
# View existing events in Data Lake
ls -lh data-lake/events/

# Count events by category
find data-lake/events -name "*.jsonl" -exec wc -l {} + | tail -1

# View sample events
cat data-lake/events/category=transaction/date=$(date +%Y-%m-%d)/*.jsonl | head -5 | jq
```

---

## Dashboard Descriptions

### 1. Revenue Analytics Dashboard
**UID:** `data-lake-revenue`
**Panels:** 6

- **Daily Revenue Trend** - Total revenue from completed transactions over time
- **Transaction Success Rate** - Gauge showing % successful vs failed (target >95%)
- **Average Transaction Value** - Current average transaction amount
- **24h Transaction Volume** - Total transactions in last 24 hours
- **Transaction Failures** - Failed transaction trend
- **Processing Time Percentiles** - p50, p95, p99 processing times

**Business Value:**
- Real-time revenue monitoring
- Payment processing health tracking
- Transaction success rate visibility
- Performance optimization insights

---

### 2. Sales & Marketplace Analytics Dashboard
**UID:** `data-lake-sales`
**Panels:** 4

- **Artworks Sold per Hour** - Sales volume trend
- **Listing Activity** - Created vs cancelled listings
- **Artwork Lifecycle** - Created vs published artworks
- **Certification Activity** - Certification approvals over time

**Business Value:**
- Marketplace health monitoring
- Seller behavior insights (listing cancellations)
- Content creation velocity tracking
- Certification throughput visibility

---

### 3. NFT Performance Dashboard
**UID:** `data-lake-nft`
**Panels:** 7

- **Mint Success Rate** - Gauge showing % successful mints (target >95%)
- **24h Mint Requests** - Total mint requests in last 24h
- **24h Mints Completed** - Successful mints in last 24h
- **24h Mint Failures** - Failed mints (alert if >10)
- **Request → Complete Rate** - Conversion rate from request to completion
- **NFT Minting Funnel** - Requested vs Completed vs Failed over time
- **Failure Rate Trend** - Mint failure rate over time (threshold at 10%)

**Business Value:**
- Blockchain integration health monitoring
- Minting bottleneck detection
- NFT demand trend tracking
- Proactive failure alerts

---

## Metrics Reference

### Event Counters
```prometheus
# Total events by type and category
arc_data_lake_events_total{event_type="transaction.completed",event_category="transaction"}
arc_data_lake_events_total{event_type="transaction.failed",event_category="transaction"}
arc_data_lake_events_total{event_type="artwork.purchased",event_category="artwork"}
arc_data_lake_events_total{event_type="artwork.created",event_category="artwork"}
arc_data_lake_events_total{event_type="artwork.published",event_category="artwork"}
arc_data_lake_events_total{event_type="listing.created",event_category="marketplace"}
arc_data_lake_events_total{event_type="listing.cancelled",event_category="marketplace"}
arc_data_lake_events_total{event_type="nft.mint_requested",event_category="nft"}
arc_data_lake_events_total{event_type="nft.mint_completed",event_category="nft"}
arc_data_lake_events_total{event_type="nft.mint_failed",event_category="nft"}
arc_data_lake_events_total{event_type="certification.approved",event_category="compliance"}

# Events by category (gauge for easier aggregation)
arc_data_lake_events_by_category{event_category="user"}
arc_data_lake_events_by_category{event_category="transaction"}
arc_data_lake_events_by_category{event_category="artwork"}
arc_data_lake_events_by_category{event_category="nft"}
arc_data_lake_events_by_category{event_category="marketplace"}
arc_data_lake_events_by_category{event_category="compliance"}
arc_data_lake_events_by_category{event_category="admin"}

# File count
arc_data_lake_files_total
```

### Transaction Processing Time Histogram
```prometheus
# Histogram with 9 buckets: [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000]ms
arc_transaction_processing_time_bucket{transaction_type="payment",le="100"}
arc_transaction_processing_time_bucket{transaction_type="payment",le="500"}
arc_transaction_processing_time_sum{transaction_type="payment"}
arc_transaction_processing_time_count{transaction_type="payment"}
```

### Sample PromQL Queries

**Transaction Success Rate (%):**
```promql
100 * sum(rate(arc_data_lake_events_total{event_type="transaction.completed"}[1h]))
  / (sum(rate(arc_data_lake_events_total{event_type="transaction.completed"}[1h]))
     + sum(rate(arc_data_lake_events_total{event_type="transaction.failed"}[1h])))
```

**Daily Revenue (24h window):**
```promql
sum(increase(arc_data_lake_events_total{event_type="transaction.completed"}[24h]))
```

**NFT Mint Success Rate (%):**
```promql
100 * sum(rate(arc_data_lake_events_total{event_type="nft.mint_completed"}[1h]))
  / (sum(rate(arc_data_lake_events_total{event_type="nft.mint_completed"}[1h]))
     + sum(rate(arc_data_lake_events_total{event_type="nft.mint_failed"}[1h])))
```

**Artworks Sold (per hour rate):**
```promql
sum(rate(arc_data_lake_events_total{event_type="artwork.purchased"}[1h])) * 3600
```

**Processing Time p95 (95th percentile):**
```promql
histogram_quantile(0.95, sum(rate(arc_transaction_processing_time_bucket[5m])) by (le))
```

---

## Troubleshooting

### Dashboards Show "No Data"

**Check 1: Verify Prometheus is scraping**
```bash
curl http://localhost:9090/api/v1/targets | jq '.data.activeTargets[] | select(.labels.service=="arc-api")'

# Should show: "health": "up"
```

**Check 2: Verify metrics endpoint returns data**
```bash
curl http://localhost:3000/metrics | grep arc_data_lake | head -5

# Should show metric lines like:
# arc_data_lake_events_total{...} 5
```

**Check 3: Verify events are in Data Lake**
```bash
ls -lh data-lake/events/
cat data-lake/events/category=transaction/date=*/page-000.jsonl | wc -l

# Should show event count > 0
```

**Check 4: Check Grafana datasource**
```bash
# Open: http://localhost:3001/datasources
# Click "Prometheus"
# Click "Test" button
# Should show: "Data source is working"
```

### Prometheus Target Shows "Down"

**Check API is running:**
```bash
curl http://localhost:3000/health
# Should return: {"ok":true,"status":"healthy"}
```

**Check /metrics endpoint:**
```bash
curl http://localhost:3000/metrics
# Should return Prometheus metrics (text format)
```

**Check docker network:**
```bash
docker compose --profile monitoring exec prometheus wget -O- http://api:3000/metrics
# Should return metrics from inside Prometheus container
```

**Restart Prometheus:**
```bash
docker compose --profile monitoring restart prometheus
```

### Metrics Show Incorrect Values

**Issue:** Counters show very large values or NaN

**Solution:** Prometheus scraped before exporter initialized

```bash
# Restart Prometheus to clear cached values
docker compose --profile monitoring restart prometheus

# Wait 30 seconds for new scrape
sleep 30

# Refresh Grafana dashboard
```

**Issue:** Histogram buckets are empty

**Solution:** No transaction events processed yet

```bash
# Check for transaction events
cat data-lake/events/category=transaction/date=*/page-000.jsonl | grep transaction.completed

# If empty, generate test transaction
# (see "Generating Test Data" section above)
```

### Grafana Dashboards Not Loading

**Check 1: Verify dashboard files exist**
```bash
ls -lh infra/grafana/dashboards/data-lake-*.json

# Should show 3 files:
# data-lake-revenue.json
# data-lake-sales.json
# data-lake-nft.json
```

**Check 2: Verify docker volume mount**
```bash
docker compose --profile monitoring exec grafana ls /var/lib/grafana/dashboards/

# Should show dashboard JSON files
```

**Check 3: Check Grafana logs**
```bash
docker compose --profile monitoring logs grafana | grep -i error
```

**Check 4: Manually import dashboards**
- See "Option 2: Manual Import" section above

---

## Production Deployment

### Environment Variables

For production deployment, set these environment variables:

```bash
# Grafana admin credentials
export GRAFANA_ADMIN_PASSWORD="<strong-random-password>"

# Slack webhook for alerts (optional)
export SLACK_WEBHOOK_URL="https://hooks.slack.com/services/YOUR/WEBHOOK/URL"

# Metrics scrape token (if you enable auth on /metrics)
# Currently /metrics is public, so not needed
# export METRICS_SCRAPE_TOKEN="<random-token>"
```

### Alert Rules

Alert rules are defined in `infra/prometheus/` directory. Current alerts include:

1. **HighTransactionFailureRate** - >10% failures for 5 minutes
2. **HighNFTMintFailureRate** - >10% failures for 10 minutes
3. **NoRevenueIn24Hours** - Zero completed transactions
4. **APIHighErrorRate** - >5% error rate
5. **NFTMintBacklog** - >20 stuck jobs

See `infra/grafana/dashboards/README.md` for full alert configuration.

### Scaling Considerations

**Prometheus Retention:**
```yaml
# Default: 30 days
# Increase for longer history:
command:
  - '--storage.tsdb.retention.time=90d'
```

**Prometheus Storage:**
- 30 days @ 15s scrape interval: ~500MB - 1GB
- 90 days: ~1.5GB - 3GB

**Grafana Storage:**
- Minimal (dashboard configs only)
- ~100MB for provisioned dashboards

---

## Next Steps

### Immediate (Now)

1. ✅ Start Docker Desktop
2. ✅ Run `docker compose --profile monitoring up -d`
3. ✅ Open Grafana (http://localhost:3001)
4. ✅ Verify dashboards loaded automatically
5. ✅ Generate test data if needed
6. ✅ Check metrics are flowing end-to-end

### Short Term (Next Session)

1. **Set Up Alertmanager**
   - Configure Slack webhook
   - Test critical alerts
   - Add PagerDuty integration (optional)

2. **Create Unified Dashboard**
   - Single overview with key metrics from all 3 dashboards
   - Executive-friendly layout
   - 4-6 most important panels

3. **Add More Events** (Reach 56% Coverage)
   - User events (when endpoints exist)
   - Compliance events (certification requested/rejected)
   - Admin events (login/logout)

### Long Term (Future Sprints)

1. **Performance Testing**
   - Load test with 1000 events/sec
   - Verify Prometheus can keep up
   - Test Data Lake JSONL write performance

2. **Anomaly Detection**
   - Alert on unusual spikes/drops
   - Pattern recognition for fraud
   - ML-based forecasting

3. **Multi-Environment Setup**
   - Separate Prometheus per environment
   - Federated Prometheus for global view
   - Cross-environment alerting

---

## Summary

**Status:** ✅ Ready to Deploy

**What's Working:**
- ✅ Prometheus exporter implemented and tested
- ✅ `/metrics` endpoint returns Data Lake metrics
- ✅ 3 Grafana dashboards created (Revenue, Sales, NFT)
- ✅ Prometheus config updated to scrape without auth
- ✅ Grafana datasource provisioning configured
- ✅ Dashboard auto-loading configured

**What's Next:**
1. Start Docker Desktop
2. Run `docker compose --profile monitoring up -d`
3. Open http://localhost:3001 and view dashboards
4. Generate test data if needed
5. Verify end-to-end metrics flow

**Time Required:**
- Initial setup: 5 minutes
- Testing and verification: 10 minutes
- Total: **15 minutes**

---

**Documentation References:**
- Prometheus exporter: `src/services/prometheusExporter.ts`
- Dashboard README: `infra/grafana/dashboards/README.md`
- Data Lake completion: `DATA_LAKE_COMPLETE.md`
- Prometheus config: `infra/prometheus.yml`
- Grafana provisioning: `infra/grafana/provisioning/`

---

**Last Updated:** 2026-02-15
**Branch:** `v1.2-auth-boundary`
**Commits:**
- 2871346 - Implement Prometheus exporter
- 1e8a90f - Make /metrics endpoint public
- 110a7eb - Fix admin services dependency
- 7999c3f - Update documentation
