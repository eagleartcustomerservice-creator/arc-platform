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
  }' > /dev/null || echo "  (user may already exist)"

# 2. Get token
echo "🔐 Getting access token..."
TOKEN=$(curl -s -X POST "$API_URL/auth/token" \
  -H "Content-Type: application/json" \
  -d '{
    "person_id": "test-dashboard-artist",
    "password": "TestPassword123!SecureEnough"
  }' | jq -r '.access_token')

if [ "$TOKEN" == "null" ] || [ -z "$TOKEN" ]; then
  echo "❌ Failed to get token. Response:"
  curl -s -X POST "$API_URL/auth/token" \
    -H "Content-Type: application/json" \
    -d '{
      "person_id": "test-dashboard-artist",
      "password": "TestPassword123!SecureEnough"
    }'
  exit 1
fi

echo "✅ Token obtained"

# Wait for events to flush
echo ""
echo "⏳ Waiting 10 seconds for events to flush to Data Lake..."
sleep 10

# Verify Data Lake files
echo ""
echo "📊 Data Lake Status:"
ls -lh data-lake/events/ 2>/dev/null || echo "  (data-lake/events/ directory not found)"

# Check Prometheus metrics
echo ""
echo "📈 Prometheus Metrics:"
curl -s http://localhost:3000/metrics | grep -E 'arc_data_lake_(events_total|files_total)' | head -10

echo ""
echo "✅ Test data generation complete!"
echo ""
echo "User created event should have been emitted during bootstrap"
echo ""
echo "Next steps:"
echo "1. Wait 60 seconds for Prometheus to scrape metrics"
echo "2. Open Grafana: http://localhost:3001 (admin/arc-dev)"
echo "3. View: Dashboards → ARC → Data Lake - Executive Overview"
