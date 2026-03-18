# Data Lake Analytics Dashboards

This directory contains Grafana dashboard definitions for visualizing Data Lake events.

## Available Dashboards

### 1. Revenue Analytics (`data-lake-revenue.json`)
**UID:** `data-lake-revenue`

**Panels:**
- **Daily Revenue Trend** - Total revenue from completed transactions over time
- **Transaction Success Rate** - Gauge showing % of successful vs failed transactions (target: >95%)
- **Avg Transaction Value** - Current average transaction amount
- **24h Transaction Volume** - Total transactions processed in last 24 hours
- **Transaction Failures** - Failed transaction trend over time
- **Processing Time Percentiles** - p50, p95, p99 processing times

**Use Cases:**
- Monitor daily revenue trends
- Detect payment processing issues
- Track transaction success rates
- Optimize checkout flow based on failure patterns

**Metrics Used:**
- `arc_data_lake_events_total{event_type="transaction.completed"}`
- `arc_data_lake_events_total{event_type="transaction.failed"}`
- `arc_transaction_processing_time_bucket`

---

### 2. Sales & Marketplace Analytics (`data-lake-sales.json`)
**UID:** `data-lake-sales`

**Panels:**
- **Artworks Sold per Hour** - Sales volume trend
- **Listing Activity** - Created vs cancelled listings
- **Artwork Lifecycle** - Created vs published artworks
- **Certification Activity** - Certification approvals over time

**Use Cases:**
- Track marketplace health
- Monitor seller behavior (listing cancellations)
- Measure content creation velocity
- Track certification pipeline throughput

**Metrics Used:**
- `arc_data_lake_events_total{event_type="artwork.purchased"}`
- `arc_data_lake_events_total{event_type="listing.created"}`
- `arc_data_lake_events_total{event_type="listing.cancelled"}`
- `arc_data_lake_events_total{event_type="artwork.created"}`
- `arc_data_lake_events_total{event_type="artwork.published"}`
- `arc_data_lake_events_total{event_type="certification.approved"}`

---

### 3. NFT Performance (`data-lake-nft.json`)
**UID:** `data-lake-nft`

**Panels:**
- **Mint Success Rate** - Gauge showing % successful mints (target: >95%)
- **24h Mint Requests** - Total mint requests in last 24h
- **24h Mints Completed** - Total successful mints in last 24h
- **24h Mint Failures** - Total failed mints (alert if >10)
- **Request → Complete Rate** - Conversion rate from request to completion
- **NFT Minting Funnel** - Requested vs Completed vs Failed over time
- **Failure Rate Trend** - Mint failure rate over time (threshold at 10%)

**Use Cases:**
- Monitor blockchain integration health
- Detect minting bottlenecks
- Track NFT demand trends
- Alert on high failure rates

**Metrics Used:**
- `arc_data_lake_events_total{event_type="nft.mint_requested"}`
- `arc_data_lake_events_total{event_type="nft.mint_completed"}`
- `arc_data_lake_events_total{event_type="nft.mint_failed"}`

---

## Installation

### Option 1: Manual Import (Development)

1. Open Grafana UI (http://localhost:3000)
2. Navigate to Dashboards → Import
3. Upload the JSON file or paste contents
4. Select Prometheus datasource
5. Click "Import"

### Option 2: Provisioning (Production)

Add to Grafana provisioning config:

```yaml
# grafana/provisioning/dashboards/dashboard.yml
apiVersion: 1

providers:
  - name: 'Data Lake Dashboards'
    orgId: 1
    folder: 'Data Lake'
    type: file
    disableDeletion: false
    updateIntervalSeconds: 30
    allowUiUpdates: true
    options:
      path: /etc/grafana/provisioning/dashboards/data-lake
```

Then mount these JSON files to `/etc/grafana/provisioning/dashboards/data-lake/`

---

## Required Prometheus Metrics

These dashboards expect the following metrics to be available:

### Event Counters
```prometheus
arc_data_lake_events_total{event_type="transaction.completed"}
arc_data_lake_events_total{event_type="transaction.failed"}
arc_data_lake_events_total{event_type="artwork.purchased"}
arc_data_lake_events_total{event_type="artwork.created"}
arc_data_lake_events_total{event_type="artwork.published"}
arc_data_lake_events_total{event_type="listing.created"}
arc_data_lake_events_total{event_type="listing.cancelled"}
arc_data_lake_events_total{event_type="nft.mint_requested"}
arc_data_lake_events_total{event_type="nft.mint_completed"}
arc_data_lake_events_total{event_type="nft.mint_failed"}
arc_data_lake_events_total{event_type="certification.approved"}
```

### Histogram Metrics
```prometheus
arc_transaction_processing_time_bucket{le="..."}
arc_transaction_processing_time_sum
arc_transaction_processing_time_count
```

**Note:** These metrics are currently placeholders. You need to implement metric exporters that read from the Data Lake JSONL files and expose them to Prometheus.

---

## Implementing Prometheus Exporters

To make these dashboards functional, you need to create a Prometheus exporter that:

1. **Reads Data Lake JSONL files** from `data-lake/events/`
2. **Counts events by type** and exposes as `arc_data_lake_events_total` counter
3. **Calculates histograms** for processing times
4. **Exposes /metrics endpoint** for Prometheus to scrape

### Quick Implementation (Node.js)

```javascript
// src/services/prometheusExporter.ts
import { register, Counter, Histogram } from 'prom-client';
import { createDataLakeQuery } from './dataLakeQuery.js';

export function setupPrometheusMetrics() {
  const eventCounter = new Counter({
    name: 'arc_data_lake_events_total',
    help: 'Total events written to data lake',
    labelNames: ['event_type', 'event_category'],
  });

  const processingTime = new Histogram({
    name: 'arc_transaction_processing_time',
    help: 'Transaction processing time in milliseconds',
    buckets: [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000],
  });

  // Update metrics from Data Lake every minute
  setInterval(async () => {
    const query = await createDataLakeQuery();
    const stats = await query.getStats();

    // Update counters based on stats
    for (const [eventType, count] of Object.entries(stats.eventsByType)) {
      eventCounter.inc({ event_type: eventType, event_category: 'transaction' }, count);
    }
  }, 60000);

  return { register };
}
```

Add to server.ts:
```javascript
import { setupPrometheusMetrics } from './services/prometheusExporter.js';

const { register } = setupPrometheusMetrics();

fastify.get('/metrics', async (request, reply) => {
  reply.type('text/plain');
  return register.metrics();
});
```

---

## Alert Rules

Recommended Prometheus alert rules for these dashboards:

```yaml
# prometheus/alerts/data-lake.yml
groups:
  - name: data_lake_alerts
    interval: 1m
    rules:
      - alert: HighTransactionFailureRate
        expr: |
          100 * rate(arc_data_lake_events_total{event_type="transaction.failed"}[5m])
          / (rate(arc_data_lake_events_total{event_type="transaction.completed"}[5m])
          + rate(arc_data_lake_events_total{event_type="transaction.failed"}[5m])) > 10
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High transaction failure rate ({{ $value }}%)"
          description: "More than 10% of transactions are failing"

      - alert: HighNFTMintFailureRate
        expr: |
          100 * rate(arc_data_lake_events_total{event_type="nft.mint_failed"}[5m])
          / (rate(arc_data_lake_events_total{event_type="nft.mint_completed"}[5m])
          + rate(arc_data_lake_events_total{event_type="nft.mint_failed"}[5m])) > 10
        for: 10m
        labels:
          severity: critical
        annotations:
          summary: "High NFT mint failure rate ({{ $value }}%)"
          description: "More than 10% of NFT mints are failing"

      - alert: NoRevenueIn24Hours
        expr: |
          sum(increase(arc_data_lake_events_total{event_type="transaction.completed"}[24h])) == 0
        for: 1h
        labels:
          severity: critical
        annotations:
          summary: "No revenue in last 24 hours"
          description: "Zero completed transactions detected"
```

---

## Dashboard Refresh Rates

All dashboards auto-refresh every **30 seconds** by default.

To change:
1. Open dashboard
2. Click time picker (top right)
3. Select "Auto-refresh"
4. Choose interval (5s, 10s, 30s, 1m, etc.)

---

## Customization

### Add New Panel

1. Open dashboard in Grafana
2. Click "Add" → "Visualization"
3. Select Prometheus datasource
4. Write PromQL query (e.g., `rate(arc_data_lake_events_total{event_type="artwork.created"}[1h])`)
5. Configure visualization type (graph, gauge, stat, etc.)
6. Save dashboard
7. Export JSON and commit to this directory

### Modify Time Range

Default: Last 24 hours (`now-24h to now`)

To change:
1. Click time picker (top right)
2. Select preset (Last 7 days, Last 30 days, etc.)
3. Or use "Absolute time range" for custom dates

---

## Troubleshooting

### Dashboard shows "No data"

**Possible causes:**
1. Prometheus not scraping metrics endpoint
2. Data Lake has no events yet
3. Metric exporter not implemented
4. Time range too narrow

**Solutions:**
- Check Prometheus targets: http://localhost:9090/targets
- Verify metrics endpoint: http://localhost:3000/metrics
- Trigger some events (create transaction, list artwork, etc.)
- Expand time range to last 7 days

### Metrics show incorrect values

**Possible causes:**
1. Event counter not reset between queries
2. Rate calculation window too small
3. Time synchronization issues

**Solutions:**
- Use `increase()` for total counts, `rate()` for per-second rates
- Increase time window (e.g., `[5m]` → `[1h]`)
- Verify server time is correct: `date`

### Gauge shows NaN or Inf

**Possible causes:**
1. Division by zero (no failed + no completed = 0)
2. Missing data for time range

**Solutions:**
- Add default value: `... or 100` (assumes 100% if no data)
- Check that events are being emitted
- Verify time range has data

---

## Next Steps

1. **Implement Prometheus exporter** - Create metrics endpoint that reads Data Lake JSONL files
2. **Set up Alertmanager** - Configure alerts for high failure rates
3. **Add more panels** - Top artists, top buyers, revenue by artist, etc.
4. **Create unified dashboard** - Single overview dashboard with key metrics from all 3

---

**Last Updated:** 2026-02-15
**Version:** 1.0.0
**Dashboards:** 3 (Revenue, Sales, NFT)
