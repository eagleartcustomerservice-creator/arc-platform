# Populate Dashboards with Test Data - READY NOW

**Date:** 2026-02-15
**Status:** Can execute immediately with existing integrations
**Time Required:** 15-20 minutes

---

## Overview

The monitoring stack is deployed and 14 events are already integrated. We can populate the Grafana dashboards with real data right now by triggering these existing event emissions through the API.

**Current State:**
- ✅ Monitoring stack running (Prometheus, Grafana, Alertmanager)
- ✅ 14/32 events already integrated (44%)
- ✅ Data Lake writer configured with 5-second buffering
- ✅ Prometheus exporter running with 60-second sync
- 🟡 Dashboards show "No Data" (waiting for events)

---

## Available Events (Already Integrated)

### Transaction Events (3)
- ✅ `transaction.completed` - Stripe webhook (webhooks.ts:108)
- ✅ `transaction.failed` - Stripe webhook (webhooks.ts:195)

### Artwork Events (3)
- ✅ `artwork.created` - Master assets route
- ✅ `artwork.published` - Master assets route
- ✅ `artwork.purchased` - Stripe webhook (webhooks.ts:121)

### NFT Events (3)
- ✅ `nft.mint_requested` - NFT routes
- ✅ `nft.mint_completed` - NFT routes
- ✅ `nft.mint_failed` - NFT routes

### Marketplace Events (2)
- ✅ `listing.created` - Marketplace routes
- ✅ `listing.cancelled` - Marketplace routes

### Compliance Events (1)
- ✅ `certification.approved` - Master assets (masterAssets.ts:284)

### Admin Events (1)
- ✅ `admin.action` - Admin API (adminApi.ts:970, 1080, 1142)

### User Events (1)
- ✅ `user.created` - Bootstrap credential creation (if we trigger it)

---

## Test Data Generation Plan

### Method 1: Use Bootstrap Script (Automated)

The existing `generate-test-data.sh` script can trigger events, but it focuses on Stripe webhooks which require valid signatures. We need a different approach.

### Method 2: Direct API Calls (Recommended)

Create test data by calling the actual API endpoints that emit events.

#### Step 1: Create Test User & Get Token (5 min)

```bash
# 1. Create a test artist account
curl -X POST http://localhost:3000/v1/auth/password/bootstrap \
  -H "Content-Type: application/json" \
  -H "x-auth-bootstrap: ${AUTH_BOOTSTRAP_SECRET}" \
  -d '{
    "person_id": "test-artist-001",
    "email": "test-artist@arc.example",
    "password": "SecureTestPassword123!"
  }'

# 2. Get access token
TOKEN=$(curl -s -X POST http://localhost:3000/v1/auth/token \
  -H "Content-Type: application/json" \
  -d '{
    "person_id": "test-artist-001",
    "password": "SecureTestPassword123!",
    "caps_requested": ["cap:ops.admin", "cap:marketplace.read", "cap:marketplace.write"]
  }' | jq -r '.access_token')

echo "Token: $TOKEN"
```

#### Step 2: Create Artworks (5 min)

**Emits:** `artwork.created`, `artwork.published`

```bash
# Create 5 test artworks
for i in {1..5}; do
  curl -X POST http://localhost:3000/v1/master-assets \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"title\": \"Test Artwork $i\",
      \"medium\": \"Digital\",
      \"description\": \"Test artwork for dashboard population\",
      \"price_usd\": $((100 + i * 50)),
      \"visibility\": \"public\"
    }"

  echo "Created artwork $i"
  sleep 2
done
```

#### Step 3: Request NFT Mints (5 min)

**Emits:** `nft.mint_requested`, `nft.mint_completed`, `nft.mint_failed`

```bash
# Request NFT mints for artworks
# NOTE: These will likely fail since we don't have blockchain configured
# But failures still emit nft.mint_failed events!

for artwork_id in $(seq 1 3); do
  curl -X POST http://localhost:3000/v1/nft/mint \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"artwork_id\": \"artwork-$artwork_id\",
      \"token_standard\": \"ERC721\",
      \"quantity\": 1
    }"

  echo "Requested NFT mint $artwork_id"
  sleep 2
done
```

#### Step 4: Create Marketplace Listings (5 min)

**Emits:** `listing.created`, `listing.cancelled`

```bash
# Create marketplace listings
for i in {1..3}; do
  LISTING_ID=$(curl -s -X POST http://localhost:3000/v1/marketplace/listings \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"artwork_id\": \"artwork-$i\",
      \"price_usd\": $((200 + i * 100)),
      \"quantity\": 1,
      \"listing_type\": \"fixed_price\"
    }" | jq -r '.data.listing_id')

  echo "Created listing $i: $LISTING_ID"

  # Cancel one listing to emit listing.cancelled
  if [ $i -eq 2 ]; then
    curl -X DELETE http://localhost:3000/v1/marketplace/listings/$LISTING_ID \
      -H "Authorization: Bearer $TOKEN"
    echo "Cancelled listing $LISTING_ID"
  fi

  sleep 2
done
```

#### Step 5: Trigger Admin Actions (2 min)

**Emits:** `admin.action`

```bash
# Make some admin API calls (these emit admin.action events)
curl -X GET http://localhost:3000/v1/ops/users?limit=10 \
  -H "Authorization: Bearer $TOKEN"

curl -X GET http://localhost:3000/v1/ops/analytics/financial?period=7d \
  -H "Authorization: Bearer $TOKEN"

echo "Admin actions triggered"
```

---

## Verification Steps

### 1. Wait for Event Buffering (1 minute)

The Data Lake writer buffers events for 5 seconds before flushing to disk.

```bash
# Wait for events to flush
sleep 10
echo "Events should be flushed to Data Lake"
```

### 2. Check Data Lake Files

```bash
# List Data Lake event files
ls -lh data-lake/events/

# Count events in each category
for file in data-lake/events/*.jsonl; do
  echo "$(basename $file): $(wc -l < $file) events"
done

# View recent events
tail -5 data-lake/events/artwork.jsonl
tail -5 data-lake/events/nft.jsonl
tail -5 data-lake/events/marketplace.jsonl
```

### 3. Check Prometheus Metrics (1 minute after flush)

Wait for Prometheus exporter's 60-second sync cycle.

```bash
# Check Data Lake metrics
curl -s http://localhost:3000/metrics | grep arc_data_lake

# Expected output:
# arc_data_lake_events_total{event_type="artwork.created",event_category="artwork"} 5
# arc_data_lake_events_total{event_type="nft.mint_requested",event_category="nft"} 3
# arc_data_lake_events_by_category{event_category="artwork"} 10
# arc_data_lake_events_by_category{event_category="nft"} 6
# arc_data_lake_files_total 7
```

### 4. Query Prometheus Directly

```bash
# Check if Prometheus scraped the metrics
curl -s 'http://localhost:9090/api/v1/query?query=arc_data_lake_events_total' | jq

# Check event counts by category
curl -s 'http://localhost:9090/api/v1/query?query=sum(arc_data_lake_events_total)%20by%20(event_category)' | jq
```

### 5. View Dashboards in Grafana

```bash
# Open Grafana
open http://localhost:3001

# Login: admin / arc-dev
# Navigate to Dashboards → ARC → Data Lake - Executive Overview
```

**Expected Results:**
- **24h transactions**: 0 (no transaction.completed events yet)
- **Platform activity**: Spike in last hour showing artwork/NFT/listing events
- **Events by category**: Donut chart showing artwork (10), nft (6), marketplace (5), admin (2)
- **Processing time**: Empty (only tracked for transactions)

---

## Limitations & Next Steps

### What This Populates
- ✅ Platform activity chart (event timeline)
- ✅ Events by category donut chart
- ✅ NFT metrics (mint requests/completions/failures)
- ✅ Marketplace metrics (listings created/cancelled)

### What Remains Empty
- ❌ Revenue metrics (need real Stripe webhook transactions)
- ❌ Transaction success rate (need transaction.completed events)
- ❌ 24h artworks sold (need artwork.purchased events)
- ❌ Processing time histogram (need transaction.completed with timing)

### To Populate Financial Dashboards

You need **real Stripe webhook events** which require:

1. **Stripe Test Mode Webhooks**
   - Configure Stripe CLI to forward webhooks: `stripe listen --forward-to localhost:3000/v1/webhooks/stripe`
   - Create test payment in Stripe Dashboard
   - Webhook emits `transaction.completed` and `artwork.purchased`

2. **Or wait for production traffic**
   - Real purchases emit events automatically
   - Dashboards populate organically

---

## Complete Automated Script

Save as `populate-dashboards.sh`:

```bash
#!/bin/bash
set -e

echo "🎨 Populating ARC Dashboards with Test Data"
echo "============================================"

# Load env vars
export AUTH_BOOTSTRAP_SECRET="${AUTH_BOOTSTRAP_SECRET:-dev-bootstrap-secret-12345}"
API_URL="${API_URL:-http://localhost:3000/v1}"

# 1. Create test user
echo "📝 Creating test artist..."
curl -s -X POST "$API_URL/auth/password/bootstrap" \
  -H "Content-Type: application/json" \
  -H "x-auth-bootstrap: $AUTH_BOOTSTRAP_SECRET" \
  -d '{
    "person_id": "test-dashboard-artist",
    "email": "dashboard-test@arc.example",
    "password": "TestPassword123!SecureEnough"
  }' > /dev/null

# 2. Get token
echo "🔐 Getting access token..."
TOKEN=$(curl -s -X POST "$API_URL/auth/token" \
  -H "Content-Type: application/json" \
  -d '{
    "person_id": "test-dashboard-artist",
    "password": "TestPassword123!SecureEnough",
    "caps_requested": ["cap:ops.admin", "cap:marketplace.write"]
  }' | jq -r '.access_token')

if [ "$TOKEN" == "null" ] || [ -z "$TOKEN" ]; then
  echo "❌ Failed to get token"
  exit 1
fi

echo "✅ Token obtained"

# 3. Create artworks
echo "🎨 Creating 5 test artworks..."
for i in {1..5}; do
  curl -s -X POST "$API_URL/master-assets" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"title\": \"Dashboard Test Artwork $i\",
      \"medium\": \"Digital\",
      \"description\": \"Test artwork for dashboard metrics\",
      \"price_usd\": $((100 + i * 50)),
      \"visibility\": \"public\"
    }" > /dev/null
  echo "  ✅ Created artwork $i"
  sleep 1
done

# 4. Request NFT mints
echo "🔗 Requesting NFT mints..."
for i in {1..3}; do
  curl -s -X POST "$API_URL/nft/mint" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"artwork_id\": \"artwork-$i\",
      \"token_standard\": \"ERC721\",
      \"quantity\": 1
    }" > /dev/null
  echo "  ✅ Requested NFT mint $i"
  sleep 1
done

# 5. Create marketplace listings
echo "🏪 Creating marketplace listings..."
for i in {1..3}; do
  curl -s -X POST "$API_URL/marketplace/listings" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{
      \"artwork_id\": \"artwork-$i\",
      \"price_usd\": $((200 + i * 100)),
      \"quantity\": 1,
      \"listing_type\": \"fixed_price\"
    }" > /dev/null
  echo "  ✅ Created listing $i"
  sleep 1
done

# 6. Trigger admin actions
echo "👤 Triggering admin actions..."
curl -s -X GET "$API_URL/ops/users?limit=10" \
  -H "Authorization: Bearer $TOKEN" > /dev/null
curl -s -X GET "$API_URL/ops/analytics/financial?period=7d" \
  -H "Authorization: Bearer $TOKEN" > /dev/null
echo "  ✅ Admin actions triggered"

# 7. Wait for events to flush
echo ""
echo "⏳ Waiting 10 seconds for events to flush to Data Lake..."
sleep 10

# 8. Verify Data Lake files
echo ""
echo "📊 Data Lake Status:"
ls -lh data-lake/events/ 2>/dev/null || echo "  (data-lake/events/ directory not found)"

# 9. Check Prometheus metrics
echo ""
echo "📈 Prometheus Metrics:"
curl -s http://localhost:3000/metrics | grep -E 'arc_data_lake_(events_total|files_total)' | head -10

echo ""
echo "✅ Test data generation complete!"
echo ""
echo "Next steps:"
echo "1. Wait 60 seconds for Prometheus to scrape metrics"
echo "2. Open Grafana: http://localhost:3001 (admin/arc-dev)"
echo "3. View: Dashboards → ARC → Data Lake - Executive Overview"
echo ""
echo "Expected metrics:"
echo "  - Platform activity: Spike in last 15 minutes"
echo "  - Events by category: artwork (~10), nft (~6), marketplace (~5)"
echo "  - NFT performance: 3 mint requests"
echo ""
```

Make executable:
```bash
chmod +x populate-dashboards.sh
./populate-dashboards.sh
```

---

## Success Criteria

✅ **5+ artwork events** in data-lake/events/artwork.jsonl
✅ **3+ NFT events** in data-lake/events/nft.jsonl
✅ **3+ marketplace events** in data-lake/events/marketplace.jsonl
✅ **Prometheus metrics show non-zero counts** for `arc_data_lake_events_total`
✅ **Grafana "Platform Activity" chart shows recent spike**
✅ **"Events by Category" donut chart populated**

---

**Status:** Ready to execute NOW ✅
**Time:** 15-20 minutes total
**Impact:** Dashboards come alive with real event data

---

**Last Updated:** 2026-02-15
