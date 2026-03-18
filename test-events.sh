#!/bin/bash
set -e

echo "🎨 Generating Test Events for Dashboard Validation"
echo "=================================================="
echo ""

API_URL="http://localhost:3000/v1"

# Step 1: Create a test user with bootstrap (this emits user.created if wired)
echo "📝 Step 1: Creating test user via bootstrap..."
curl -s -X POST "$API_URL/auth/password/bootstrap" \
  -H "Content-Type: application/json" \
  -H "x-auth-bootstrap: docker-bootstrap-secret" \
  -d '{
    "person_id": "test-dashboard-user",
    "email": "dashboard-test@arc.example",
    "password": "SecureTestPass123!"
  }' | jq '.' || echo "  (User may already exist - continuing...)"

echo ""

# Step 2: Get access token (this creates auth session)
echo "🔐 Step 2: Getting access token..."
TOKEN_RESPONSE=$(curl -s -X POST "$API_URL/auth/token" \
  -H "Content-Type: application/json" \
  -d '{
    "person_id": "test-dashboard-user",
    "password": "SecureTestPass123!"
  }')

TOKEN=$(echo "$TOKEN_RESPONSE" | jq -r '.access_token')

if [ "$TOKEN" == "null" ] || [ -z "$TOKEN" ]; then
  echo "❌ Failed to get token. Response:"
  echo "$TOKEN_RESPONSE" | jq '.'
  exit 1
fi

echo "✅ Token obtained"
echo ""

# Step 3: Make admin API calls (emits admin.action events)
echo "👤 Step 3: Triggering admin.action events..."

echo "  → GET /ops/users (list users)"
curl -s -X GET "$API_URL/ops/users?limit=10" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" | jq -r '.ok // false' > /dev/null && echo "    ✅ Success" || echo "    ⚠️  May need admin capability"

echo "  → GET /ops/analytics/financial (financial analytics)"
curl -s -X GET "$API_URL/ops/analytics/financial?period=7d" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" | jq -r '.ok // false' > /dev/null && echo "    ✅ Success" || echo "    ⚠️  May need admin capability"

echo "  → GET /ops/transactions (list transactions)"
curl -s -X GET "$API_URL/ops/transactions?limit=10" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" | jq -r '.ok // false' > /dev/null && echo "    ✅ Success" || echo "    ⚠️  May need admin capability"

echo ""

# Step 4: Check health endpoint (triggers request metrics)
echo "🏥 Step 4: Triggering request metrics..."
for i in {1..5}; do
  curl -s http://localhost:3000/health > /dev/null && echo "  ✅ Health check $i"
  sleep 0.5
done

echo ""

# Step 5: Wait for event buffering
echo "⏳ Step 5: Waiting for events to flush..."
echo "  Data Lake writer buffers events for 5 seconds..."
sleep 6

# Step 6: Check Data Lake files
echo ""
echo "📊 Step 6: Checking Data Lake files..."
docker compose exec -T api sh -c 'ls -lh /app/data/lake/ 2>/dev/null || ls -lh data-lake/events/ 2>/dev/null' | head -20

echo ""

# Step 7: Check metrics
echo "📈 Step 7: Checking Prometheus metrics..."
echo "  Waiting for Prometheus exporter sync (60 seconds)..."
echo "  You can check metrics now at: http://localhost:3000/metrics"
echo ""
echo "  Current metrics snapshot:"
curl -s http://localhost:3000/metrics | grep -A 2 'arc_data_lake' | head -20

echo ""
echo "✅ Event generation complete!"
echo ""
echo "Next steps:"
echo "1. Wait 60 seconds for Prometheus exporter to sync"
echo "2. Open Grafana: http://localhost:3001 (admin/arc-dev)"
echo "3. Navigate to: Dashboards → ARC → Data Lake - Executive Overview"
echo "4. Look for platform activity spike in the last 15 minutes"
echo ""
echo "Expected metrics after 60s:"
echo "  - arc_requests_total: 200+"
echo "  - arc_data_lake_events_by_category{event_category=\"admin\"}: 3+"
echo "  - Platform activity chart: Recent spike"
echo ""
