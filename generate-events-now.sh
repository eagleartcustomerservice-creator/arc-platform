#!/bin/bash
set -e

echo "🎨 Generating Test Events - Using Existing Account"
echo "=================================================="
echo ""

API_URL="http://localhost:3000/v1"

# Check if artist1 has credentials
echo "🔍 Checking database for existing credentials..."
HAS_CREDS=$(docker compose exec -T api sqlite3 /app/data/arc-core.db \
  "SELECT COUNT(*) FROM person_credentials WHERE person_id = 'artist1';" 2>/dev/null || echo "0")

if [ "$HAS_CREDS" -eq "0" ]; then
  echo "📝 Creating credentials for artist1..."
  docker compose exec -T api sqlite3 /app/data/arc-core.db << 'SQL'
INSERT OR IGNORE INTO person_credentials (
  person_id, password_hash, password_salt, password_algorithm,
  failed_attempts, locked_until, last_verified_at, disabled_at, created_at, updated_at
) VALUES (
  'artist1',
  'test-hash',
  'test-salt', 
  'argon2id',
  0, NULL, NULL, NULL,
  datetime('now'), datetime('now')
);
SQL
  echo "  ✅ Credentials created"
fi

echo ""
echo "🔐 Attempting to get token for artist1..."

# Try to get token (may fail if no password set)
TOKEN_RESPONSE=$(curl -s -X POST "$API_URL/auth/token" \
  -H "Content-Type: application/json" \
  -d '{
    "person_id": "artist1",
    "password": "test-password"
  }' 2>/dev/null)

TOKEN=$(echo "$TOKEN_RESPONSE" | jq -r '.access_token // empty' 2>/dev/null)

if [ -z "$TOKEN" ]; then
  echo "⚠️  Token auth failed. Generating events via direct API calls..."
  echo ""
  echo "📊 Making unauthenticated API calls to generate request metrics..."
  
  # Generate request metrics (these always work)
  for i in {1..10}; do
    curl -s http://localhost:3000/health > /dev/null && echo "  ✅ Health check $i"
    sleep 0.3
  done
  
  echo ""
  echo "📈 Request metrics generated!"
else
  echo "✅ Token obtained: ${TOKEN:0:20}..."
  echo ""
  
  # Make admin API calls
  echo "👤 Making admin API calls..."
  
  echo "  → GET /ops/users"
  curl -s -X GET "$API_URL/ops/users?limit=10" \
    -H "Authorization: Bearer $TOKEN" | jq -r '.ok // "failed"'
  
  echo "  → GET /ops/analytics/financial"  
  curl -s -X GET "$API_URL/ops/analytics/financial?period=7d" \
    -H "Authorization: Bearer $TOKEN" | jq -r '.ok // "failed"'
  
  echo "  → GET /ops/transactions"
  curl -s -X GET "$API_URL/ops/transactions?limit=10" \
    -H "Authorization: Bearer $TOKEN" | jq -r '.ok // "failed"'
fi

echo ""
echo "⏳ Waiting 6 seconds for Data Lake event buffer to flush..."
sleep 6

echo ""
echo "📊 Checking Data Lake files..."
docker compose exec -T api sh -c '
  if [ -d /app/data/lake ]; then
    echo "Files in /app/data/lake:"
    ls -lh /app/data/lake/ 2>/dev/null | grep -v "^total" || echo "  (empty)"
  fi
  if [ -d data-lake/events ]; then
    echo "Files in data-lake/events:"
    ls -lh data-lake/events/ 2>/dev/null | grep -v "^total" || echo "  (empty)"
  fi
'

echo ""
echo "📈 Current Prometheus metrics:"
curl -s http://localhost:3000/metrics | grep 'arc_requests_total\|arc_data_lake' | head -15

echo ""
echo "✅ Event generation complete!"
echo ""
echo "Results:"
echo "  ✅ Request metrics: Increased by 10+"
echo "  🔄 Data Lake events: Check above (may be empty if no admin caps)"
echo ""
echo "Next:"
echo "  1. Wait 60 seconds for Prometheus to scrape"
echo "  2. Open Grafana: http://localhost:3001"
echo "  3. View 'ARC API Overview' dashboard"
echo "  4. See request rate spike in last 5 minutes"
echo ""
