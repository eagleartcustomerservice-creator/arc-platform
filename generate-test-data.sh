#!/bin/bash
set -e

echo "════════════════════════════════════════════════════════════════"
echo "ARC Platform - Generate Test Data for Monitoring"
echo "════════════════════════════════════════════════════════════════"
echo ""

# Check API is running
if ! curl -sf http://localhost:3000/health > /dev/null; then
  echo "❌ API is not running!"
  echo ""
  echo "Please start the monitoring stack first:"
  echo "  ./deploy-monitoring.sh"
  echo ""
  exit 1
fi

echo "✓ API is running"
echo ""

# Step 1: Create admin user (if doesn't exist)
echo "✓ Step 1: Creating admin user..."
curl -sf -X POST http://localhost:3000/auth/password/bootstrap \
  -H "Content-Type: application/json" \
  -d '{
    "secret": "docker-bootstrap-secret",
    "person_id": "admin-test",
    "password": "Admin123!@#"
  }' > /dev/null 2>&1 || echo "  (admin user may already exist)"

echo "  ✅ Admin user ready"
echo ""

# Step 2: Login to get JWT
echo "✓ Step 2: Logging in..."
ADMIN_JWT=$(curl -sf -X POST http://localhost:3000/auth/token \
  -H "Content-Type: application/json" \
  -d '{
    "person_id": "admin-test",
    "password": "Admin123!@#"
  }' | jq -r '.access_token' 2>/dev/null)

if [ -z "$ADMIN_JWT" ] || [ "$ADMIN_JWT" = "null" ]; then
  echo "  ❌ Login failed!"
  echo "  Please check API logs for errors"
  exit 1
fi

echo "  ✅ Logged in successfully"
echo ""

# Step 3: Generate transaction events via webhook
echo "✓ Step 3: Generating 10 transaction events..."
for i in {1..10}; do
  AMOUNT=$((100 * i))
  curl -sf -X POST http://localhost:3000/webhooks/stripe \
    -H "Content-Type: application/json" \
    -d '{
      "type": "payment_intent.succeeded",
      "data": {
        "object": {
          "id": "pi_test_'$i'",
          "amount": '$AMOUNT'00,
          "currency": "usd",
          "status": "succeeded",
          "metadata": {
            "transaction_id": "tx-test-'$(date +%s)'-'$i'"
          }
        }
      }
    }' > /dev/null
  echo -n "."
  sleep 0.5
done
echo ""
echo "  ✅ 10 transactions created"
echo ""

# Step 4: Generate failed transactions
echo "✓ Step 4: Generating 2 failed transactions..."
for i in {1..2}; do
  curl -sf -X POST http://localhost:3000/webhooks/stripe \
    -H "Content-Type: application/json" \
    -d '{
      "type": "payment_intent.payment_failed",
      "data": {
        "object": {
          "id": "pi_fail_'$i'",
          "amount": 10000,
          "currency": "usd",
          "status": "failed",
          "metadata": {
            "transaction_id": "tx-fail-'$(date +%s)'-'$i'"
          }
        }
      }
    }' > /dev/null
  echo -n "."
  sleep 0.5
done
echo ""
echo "  ✅ 2 failed transactions created"
echo ""

# Step 5: Check Data Lake
echo "✓ Step 5: Verifying events in Data Lake..."
sleep 2

if [ -d "data-lake/events" ]; then
  EVENT_COUNT=$(find data-lake/events -name "*.jsonl" -exec wc -l {} + 2>/dev/null | tail -1 | awk '{print $1}')
  if [ -n "$EVENT_COUNT" ] && [ "$EVENT_COUNT" -gt 0 ]; then
    echo "  ✅ $EVENT_COUNT events found in Data Lake"
  else
    echo "  ⚠️  No events in Data Lake yet (may need to wait for flush)"
  fi
else
  echo "  ⚠️  Data Lake directory not created yet"
fi
echo ""

# Step 6: Wait for Prometheus scrape
echo "✓ Step 6: Waiting for Prometheus to scrape metrics (30 seconds)..."
for i in {1..30}; do
  echo -n "."
  sleep 1
done
echo ""
echo "  ✅ Prometheus should have latest metrics now"
echo ""

# Summary
echo "════════════════════════════════════════════════════════════════"
echo "Test Data Generation Complete!"
echo "════════════════════════════════════════════════════════════════"
echo ""
echo "Events Created:"
echo "  • Successful transactions: 10"
echo "  • Failed transactions:     2"
echo "  • Success rate:           ~83%"
echo "  • Total revenue:          \$5,500 (100+200+...+1000)"
echo ""
echo "Next Steps:"
echo "  1. Open Grafana:      open http://localhost:3001"
echo "  2. Login:             admin / arc-dev"
echo "  3. View dashboards:   Dashboards → ARC folder"
echo "  4. Check Executive Overview for data"
echo ""
echo "Verify Data:"
echo "  • View events:        ls -lh data-lake/events/"
echo "  • Count events:       find data-lake/events -name '*.jsonl' -exec wc -l {} +"
echo "  • View metrics:       curl http://localhost:3000/metrics | grep arc_data_lake"
echo "  • Prometheus UI:      open http://localhost:9090"
echo ""
echo "✅ All test data generated!"
echo "════════════════════════════════════════════════════════════════"
