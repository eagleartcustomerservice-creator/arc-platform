#!/usr/bin/env bash
# ARC Platform — Load SLO Gate
#
# Blocking performance gate for CI/CD. Runs deterministic HTTP load
# scenarios and fails when baseline SLO assertions fail.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
BENCH_DIR="$ROOT_DIR/tests/benchmarks"

TARGET_URL="${1:-${LOAD_TEST_URL:-http://localhost:3000}}"
BASE_DURATION="${LOAD_GATE_DURATION:-${LOAD_TEST_DURATION:-12}}"

echo "Load SLO gate target: ${TARGET_URL}"
echo "Base duration: ${BASE_DURATION}s"

# Wait briefly for target readiness to avoid cold-start races.
for i in $(seq 1 30); do
  if curl -sf "${TARGET_URL}/health/live" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -sf "${TARGET_URL}/health/live" >/dev/null 2>&1; then
  echo "Load SLO gate failed: target is not healthy at ${TARGET_URL}/health/live after waiting 30s"
  exit 1
fi

run_case() {
  local name="$1"
  local file="$2"
  local duration="$3"
  local connections="$4"
  local pipeline="${5:-1}"

  echo ""
  echo "▶ ${name}"
  NODE_ENV=test \
    LOAD_TEST_URL="${TARGET_URL}" \
    LOAD_TEST_DURATION="${duration}" \
    LOAD_TEST_CONNECTIONS="${connections}" \
    LOAD_TEST_PIPELINE="${pipeline}" \
    node --experimental-strip-types --test "${file}"
}

run_case "Health probe SLO" "${BENCH_DIR}/load-health.ts" "${BASE_DURATION}" "20" "5"
run_case "Read-heavy browse SLO" "${BENCH_DIR}/load-read-heavy.ts" "${BASE_DURATION}" "16" "1"
run_case "Mixed workload SLO" "${BENCH_DIR}/load-mixed.ts" "${BASE_DURATION}" "20" "1"

echo ""
echo "✓ Load SLO gate passed"
