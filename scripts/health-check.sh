#!/bin/bash
# Quick health check for ARC backend

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$SCRIPT_DIR/lib/api-client.sh"

echo ""
echo "🔍 ARC Backend Health Check"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""

# Check server health
if api_health 2>/dev/null; then
  echo ""
else
  echo ""
  log_error "Server not responding at $API_BASE_URL"
  log_info "Start server with: npm start"
  exit 1
fi

# Get health details
HEALTH=$(curl -s "$API_BASE_URL/health")

echo "Status:     $(json_get "$HEALTH" ".status")"
echo "Version:    $(json_get "$HEALTH" ".version")"
echo "Timestamp:  $(json_get "$HEALTH" ".timestamp")"
echo ""

log_success "Backend is operational"
echo ""
echo "📚 Next Steps:"
echo "  • Run closed-loop test: ./scripts/closed-loop-test.sh"
echo "  • View API docs: cat CLOSED_LOOP_API_REFERENCE.md"
echo "  • Check metrics: curl $API_BASE_URL/metrics/json"
echo ""
