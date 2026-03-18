# Monitoring Stack - Quick Start Guide

**Ready to deploy in 5 minutes!** ⚡

---

## Prerequisites ✅

- Docker Desktop installed and running
- Project cloned: `/Users/marshallnorriscott/Desktop/EFA-ARC/arc-core`
- Branch: `v1.2-auth-boundary` (latest commits pulled)

---

## Step 1: Start Docker Desktop (1 minute)

```bash
# macOS
open -a Docker

# Wait for Docker whale icon in menu bar to stabilize
```

---

## Step 2: Start Monitoring Stack (2 minutes)

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core

# Start ALL services with monitoring
docker compose --profile monitoring up -d

# Wait 60 seconds for services to initialize
sleep 60
```

**Services Started:**
- ✅ Redis (port 6379)
- ✅ ARC API (port 3000) - with Data Lake & Prometheus exporter
- ✅ Prometheus (port 9090)
- ✅ Grafana (port 3001)
- ✅ Alertmanager (port 9093)
- ✅ Redis Exporter (port 9121)

---

## Step 3: Verify Services (1 minute)

```bash
# Check all services are running
docker compose --profile monitoring ps

# Expected: All services show "Up" status

# Test API health
curl http://localhost:3000/health

# Expected: {"ok":true,"status":"healthy"}

# Test metrics endpoint
curl http://localhost:3000/metrics | head -10

# Expected: Prometheus text format metrics
```

---

## Step 4: Access Dashboards (1 minute)

### Grafana (Primary Interface)

```bash
open http://localhost:3001
```

**Login:**
- Username: `admin`
- Password: `arc-dev`

**Navigate to Dashboards:**
1. Click **Dashboards** (left sidebar)
2. Click **Browse** or **Manage**
3. Look for **ARC** folder
4. You should see **4 dashboards:**
   - ✅ Data Lake - Revenue Analytics
   - ✅ Data Lake - Sales & Marketplace Analytics
   - ✅ Data Lake - NFT Performance
   - ✅ **Data Lake - Executive Overview** (NEW!)

### Prometheus (Metrics & Alerts)

```bash
open http://localhost:9090
```

**Check Targets:**
1. Click **Status** → **Targets**
2. Verify `arc-api` target shows **UP** (green)
3. Last scrape should be <30 seconds ago

**Run Sample Query:**
1. Click **Graph** tab
2. Enter: `arc_data_lake_events_total`
3. Click **Execute**
4. You should see metrics (or "No data" if no events yet)

### Alertmanager (Alerts)

```bash
open http://localhost:9093
```

**Verify:**
- UI loads successfully
- No active alerts (unless you've triggered test alerts)

---

## Step 5: Generate Test Data (Optional - 5 minutes)

If dashboards show "No data", generate sample events:

### Option A: Quick Test (Manual)

```bash
# Create admin user (first time only)
curl -X POST http://localhost:3000/auth/password/bootstrap \
  -H "Content-Type: application/json" \
  -d '{
    "secret": "docker-bootstrap-secret",
    "person_id": "admin-test",
    "password": "Admin123!@#"
  }'

# Login to get JWT
ADMIN_JWT=$(curl -s -X POST http://localhost:3000/auth/token \
  -H "Content-Type: application/json" \
  -d '{
    "person_id": "admin-test",
    "password": "Admin123!@#"
  }' | jq -r '.access_token')

echo "JWT: $ADMIN_JWT"

# Simulate 5 transactions via Stripe webhook
for i in {1..5}; do
  curl -X POST http://localhost:3000/webhooks/stripe \
    -H "Content-Type: application/json" \
    -d '{
      "type": "payment_intent.succeeded",
      "data": {
        "object": {
          "id": "pi_test_'$i'",
          "amount": '$((100 * i))'00,
          "currency": "usd",
          "status": "succeeded",
          "metadata": {
            "transaction_id": "tx-quickstart-'$i'"
          }
        }
      }
    }'
  echo "✓ Transaction $i created"
  sleep 1
done

# Check Data Lake for events
ls -lh data-lake/events/category=transaction/

# Wait 30 seconds for Prometheus to scrape
sleep 30

# Refresh Grafana dashboards - you should see data now!
```

### Option B: Use Seed Script

```bash
# Run database seed (creates users, artworks, transactions)
npm run db:seed

# This creates more comprehensive test data
# Check events after seeding:
find data-lake/events -name "*.jsonl" -exec wc -l {} +
```

---

## Step 6: Explore Dashboards

### Executive Overview (Start Here!)

```bash
open http://localhost:3001/d/data-lake-executive
```

**What You'll See:**
- 24h Transactions (top left stat)
- Transaction Success Rate (gauge, should be 100% for test data)
- NFT Mint Success Rate (gauge, may be N/A if no NFT events)
- 24h Artworks Sold (stat)
- Platform Activity chart (time series)
- Events by Category (donut chart)
- Transaction Processing Time (percentiles)

### Revenue Analytics

```bash
open http://localhost:3001/d/data-lake-revenue
```

**What You'll See:**
- Daily revenue trend
- Transaction success rate gauge
- Average transaction value
- 24h transaction volume
- Transaction failures (should be 0)
- Processing time percentiles

### Sales & Marketplace

```bash
open http://localhost:3001/d/data-lake-sales
```

**What You'll See:**
- Artworks sold per hour
- Listing activity
- Artwork lifecycle
- Certification activity

### NFT Performance

```bash
open http://localhost:3001/d/data-lake-nft
```

**What You'll See:**
- Mint success rate
- 24h mint stats
- Minting funnel
- Failure rate trends

---

## Troubleshooting

### Problem: Dashboards show "No data"

**Solution 1: Check if events exist**
```bash
ls -lh data-lake/events/
# Should show directories like: category=transaction, category=artwork, etc.

find data-lake/events -name "*.jsonl" -exec wc -l {} +
# Should show event counts
```

**Solution 2: Check Prometheus is scraping**
```bash
curl http://localhost:9090/api/v1/targets | jq '.data.activeTargets[] | select(.labels.service=="arc-api")'
# Should show: "health": "up"
```

**Solution 3: Generate test data**
- Follow Step 5 above to create sample events

**Solution 4: Adjust time range**
- In Grafana, click time picker (top right)
- Try "Last 7 days" or "Last 30 days"

---

### Problem: Prometheus target shows "Down"

**Solution 1: Check API is running**
```bash
curl http://localhost:3000/health
# Expected: {"ok":true,"status":"healthy"}

docker compose ps arc-api
# Expected: Status "Up"
```

**Solution 2: Check docker network**
```bash
docker compose exec prometheus wget -O- http://api:3000/metrics
# Should return metrics (not connection error)
```

**Solution 3: Restart Prometheus**
```bash
docker compose restart prometheus
sleep 30
# Check targets again
```

---

### Problem: Can't login to Grafana

**Solution: Reset admin password**
```bash
# Stop Grafana
docker compose stop grafana

# Set new password via environment variable
export GRAFANA_ADMIN_PASSWORD=new-password

# Start Grafana
docker compose up -d grafana

# Login with: admin / new-password
```

---

### Problem: Dashboards not in ARC folder

**Solution: Check provisioning**
```bash
# Verify dashboard files exist
ls -lh infra/grafana/dashboards/data-lake-*.json

# Check Grafana logs
docker compose logs grafana | grep -i dashboard

# Restart Grafana to reload
docker compose restart grafana
sleep 30
```

---

## Next Steps

### Configure Slack Alerts (30 minutes)

See: `DEPLOYMENT_TESTING_PLAN.md` Phase 2

1. Create Slack webhook
2. Update `infra/alertmanager/alertmanager.yml`
3. Set `SLACK_WEBHOOK_URL` env var
4. Restart Alertmanager
5. Test with sample alert

### Integrate New Event Helpers

See: `MONITORING_COMPLETE.md` Integration Steps

Add these 3 event emissions to your routes:
- `emitCertificationRequested()` in master assets
- `emitCertificationRejected()` in rejection handler
- `emitAdminLogin()` in auth route

This will increase coverage to **17/32 events (53%)**

### Performance Testing

```bash
# Generate load to test monitoring under stress
# See DEPLOYMENT_TESTING_PLAN.md Phase 4
```

---

## Useful Commands

### View Logs
```bash
# All services
docker compose --profile monitoring logs -f

# Specific service
docker compose logs -f grafana
docker compose logs -f prometheus
docker compose logs -f arc-api
```

### Restart Services
```bash
# All monitoring services
docker compose --profile monitoring restart

# Specific service
docker compose restart grafana
docker compose restart prometheus
```

### Stop Monitoring Stack
```bash
# Stop all services
docker compose --profile monitoring down

# Stop and remove volumes (CAUTION: deletes data)
docker compose --profile monitoring down -v
```

### Check Metrics
```bash
# View all metrics
curl http://localhost:3000/metrics

# View only Data Lake metrics
curl http://localhost:3000/metrics | grep arc_data_lake

# View transaction metrics
curl http://localhost:3000/metrics | grep arc_transaction

# Count total events
curl -s http://localhost:3000/metrics | grep arc_data_lake_events_total | wc -l
```

### Query Prometheus API
```bash
# Get all Data Lake metrics
curl -s 'http://localhost:9090/api/v1/query?query=arc_data_lake_events_total' | jq

# Get transaction success rate
curl -s 'http://localhost:9090/api/v1/query?query=100*sum(rate(arc_data_lake_events_total{event_type="transaction.completed"}[1h]))/(sum(rate(arc_data_lake_events_total{event_type="transaction.completed"}[1h]))+sum(rate(arc_data_lake_events_total{event_type="transaction.failed"}[1h])))' | jq
```

---

## Summary

**You're ready to monitor!** 🎉

**URLs:**
- **Grafana:** http://localhost:3001 (admin/arc-dev)
- **Prometheus:** http://localhost:9090
- **Alertmanager:** http://localhost:9093
- **API:** http://localhost:3000
- **Metrics:** http://localhost:3000/metrics

**Dashboards:**
- Executive Overview (single-pane-of-glass)
- Revenue Analytics (financial metrics)
- Sales & Marketplace (business intelligence)
- NFT Performance (blockchain health)

**Features:**
- Real-time metrics (updated immediately)
- Periodic sync (every 60 seconds)
- Auto-refresh dashboards (every 30 seconds)
- Proactive alerting (via Alertmanager)

**Event Coverage:** 14/32 (44%) → 17/32 (53%) after integration

---

**Documentation:**
- This guide: `QUICKSTART_MONITORING.md`
- Full deployment: `DEPLOYMENT_TESTING_PLAN.md`
- Implementation: `PROMETHEUS_IMPLEMENTATION_SUMMARY.md`
- Completion: `MONITORING_COMPLETE.md`

**Support:**
- Check `DEPLOYMENT_TESTING_PLAN.md` for detailed steps
- Check `MONITORING_COMPLETE.md` for troubleshooting
- Check dashboard README: `infra/grafana/dashboards/README.md`

---

**Last Updated:** 2026-02-15
**Branch:** `v1.2-auth-boundary`
**Status:** ✅ Production Ready
