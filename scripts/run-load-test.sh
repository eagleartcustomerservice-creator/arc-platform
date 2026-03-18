#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# ARC Platform — Load Test Runner
#
# Runs all load test scenarios against a running ARC server.
#
# Usage:
#   bash scripts/run-load-test.sh                   # localhost:3000, default settings
#   bash scripts/run-load-test.sh http://staging:3000 # custom URL
#   LOAD_TEST_DURATION=30 bash scripts/run-load-test.sh # longer test
#
# Prerequisites:
#   - ARC API server running (npm start)
#   - Node.js 20+
#
# Environment Variables:
#   LOAD_TEST_URL         Target URL (default: http://localhost:3000)
#   LOAD_TEST_DURATION    Test duration in seconds (default: 10)
#   LOAD_TEST_CONNECTIONS Concurrent connections (default varies by test)
# ─────────────────────────────────────────────────────────────────

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BENCH_DIR="$ROOT_DIR/tests/benchmarks"

export LOAD_TEST_URL="${1:-${LOAD_TEST_URL:-http://localhost:3000}}"
export LOAD_TEST_DURATION="${LOAD_TEST_DURATION:-10}"

echo "╔══════════════════════════════════════════════════════╗"
echo "║  ARC Platform — Load Test Suite                      ║"
echo "╠══════════════════════════════════════════════════════╣"
echo "║  Target:   $LOAD_TEST_URL"
echo "║  Duration: ${LOAD_TEST_DURATION}s per scenario"
echo "║  Date:     $(date -u +"%Y-%m-%dT%H:%M:%SZ")"
echo "╚══════════════════════════════════════════════════════╝"
echo ""

# Verify server is reachable
echo "→ Checking server health..."
if ! curl -sf "$LOAD_TEST_URL/health/live" > /dev/null 2>&1; then
  echo "✗ Server not reachable at $LOAD_TEST_URL"
  echo "  Start the server with: npm start"
  exit 1
fi
echo "✓ Server is live"
echo ""

# Track overall results
PASS=0
FAIL=0

run_scenario() {
  local name="$1"
  local file="$2"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo "📋 Scenario: $name"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

  if NODE_ENV=test node --test "$file" 2>&1; then
    PASS=$((PASS + 1))
    echo "✓ $name — PASSED"
  else
    FAIL=$((FAIL + 1))
    echo "✗ $name — FAILED"
  fi
  echo ""
}

# Run DB-level benchmarks (no server needed)
echo "════════════════════════════════════════════════════════"
echo "  Phase 1: Database Performance Benchmarks"
echo "════════════════════════════════════════════════════════"
echo ""

run_scenario "Query Performance" "$BENCH_DIR/performance.bench.ts"
run_scenario "Concurrency & Throughput" "$BENCH_DIR/concurrency.bench.ts"

# Run HTTP-level load tests (server required)
echo "════════════════════════════════════════════════════════"
echo "  Phase 2: HTTP Load Tests"
echo "════════════════════════════════════════════════════════"
echo ""

run_scenario "Health Probes" "$BENCH_DIR/load-health.ts"
run_scenario "Read-Heavy Endpoints" "$BENCH_DIR/load-read-heavy.ts"
run_scenario "Auth Rate Limiting" "$BENCH_DIR/load-auth.ts"
run_scenario "Mixed Workload" "$BENCH_DIR/load-mixed.ts"

# Summary
echo "╔══════════════════════════════════════════════════════╗"
echo "║  Load Test Summary                                   ║"
echo "╠══════════════════════════════════════════════════════╣"
echo "║  Passed: $PASS"
echo "║  Failed: $FAIL"
echo "║  Total:  $((PASS + FAIL))"
echo "╚══════════════════════════════════════════════════════╝"

if [ "$FAIL" -gt 0 ]; then
  exit 1
fi
