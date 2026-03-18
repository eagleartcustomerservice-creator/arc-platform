#!/bin/bash
set -e

echo "════════════════════════════════════════════════════════════════"
echo "ARC Platform - Monitoring Stack Deployment"
echo "════════════════════════════════════════════════════════════════"
echo ""

# Step 1: Check Docker is running
echo "✓ Step 1: Checking Docker..."
if ! docker ps > /dev/null 2>&1; then
  echo "❌ Docker is not running!"
  echo ""
  echo "Please start Docker Desktop:"
  echo "  macOS: open -a Docker"
  echo "  Wait for whale icon to stabilize in menu bar"
  echo ""
  echo "Then re-run this script."
  exit 1
fi
echo "  ✅ Docker is running"
echo ""

# Step 2: Start monitoring stack
echo "✓ Step 2: Starting monitoring stack..."
docker compose --profile monitoring up -d

echo ""
echo "  Waiting for services to initialize (60 seconds)..."
for i in {1..60}; do
  echo -n "."
  sleep 1
done
echo ""
echo "  ✅ Services initialized"
echo ""

# Step 3: Verify services
echo "✓ Step 3: Verifying services..."
echo ""
docker compose --profile monitoring ps
echo ""

# Check API health
echo "✓ Step 4: Checking API health..."
sleep 5
if curl -sf http://localhost:3000/health > /dev/null; then
  echo "  ✅ API is healthy"
else
  echo "  ⚠️  API health check failed (may still be starting)"
fi
echo ""

# Check metrics endpoint
echo "✓ Step 5: Checking metrics endpoint..."
if curl -sf http://localhost:3000/metrics | grep -q "arc_data_lake"; then
  echo "  ✅ Metrics endpoint is working"
  echo "  📊 Data Lake metrics are being exposed"
else
  echo "  ⚠️  Metrics endpoint not ready yet (may need more time)"
fi
echo ""

# Summary
echo "════════════════════════════════════════════════════════════════"
echo "Deployment Summary"
echo "════════════════════════════════════════════════════════════════"
echo ""
echo "Services Started:"
echo "  • Redis:          http://localhost:6379"
echo "  • ARC API:        http://localhost:3000"
echo "  • Prometheus:     http://localhost:9090"
echo "  • Grafana:        http://localhost:3001 (admin/arc-dev)"
echo "  • Alertmanager:   http://localhost:9093"
echo "  • Redis Exporter: http://localhost:9121"
echo ""
echo "Next Steps:"
echo "  1. Open Grafana:  open http://localhost:3001"
echo "  2. Login:         admin / arc-dev"
echo "  3. View dashboards: Navigate to Dashboards → ARC folder"
echo ""
echo "Useful Commands:"
echo "  • View logs:      docker compose --profile monitoring logs -f"
echo "  • Stop services:  docker compose --profile monitoring down"
echo "  • Restart:        docker compose --profile monitoring restart"
echo ""
echo "Documentation:"
echo "  • Quick Start:    QUICKSTART_MONITORING.md"
echo "  • Full Guide:     DEPLOYMENT_TESTING_PLAN.md"
echo "  • Troubleshoot:   MONITORING_COMPLETE.md"
echo ""
echo "✅ Deployment complete!"
echo "════════════════════════════════════════════════════════════════"
