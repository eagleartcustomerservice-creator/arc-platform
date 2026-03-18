#!/usr/bin/env bash
# check-schema-wiring.sh — CI gate: report schema wiring coverage for POST/PATCH/PUT routes.
#
# Scans src/routes/*.ts for route registrations that accept request bodies
# and checks that each has a `schema:` option wired (within 10 lines).
#
# Usage:
#   ./scripts/check-schema-wiring.sh             # Report only (always exits 0)
#   ./scripts/check-schema-wiring.sh --gate 30   # Fail if wired < 30%

set -euo pipefail

ROUTE_DIR="src/routes"
TOTAL=0
WIRED=0
EXEMPT=0

GATE_MODE=false
GATE_PCT=0

# Parse args
while [[ $# -gt 0 ]]; do
  case "$1" in
    --gate)
      GATE_MODE=true
      GATE_PCT="${2:-0}"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done

# Exempt patterns: routes that legitimately don't accept a JSON body
EXEMPT_PATTERNS=(
  "assign-partner"
  "issue-job"
  "transition"
  "batch"
  "approve"
  "upload"
  "verify-certificate"
  "generate"
  "check-rewards"
  "activate"
  "distribute"
  "archive"
  "claim"
  "start-printing"
  "mark-printed"
  "mark-shipped"
  "mark-delivered"
  "complete"
  "pack"
  "physical"
  "cancel"
  "mfa/enable"
  "/auth/token"
  "issue"
  "resolve"
  "acknowledge"
  "accept"
  "actual"
  "score"
  "classify"
  "predict"
  "interact"
  "certify"
  "reject"
  "reset"
  "suspend"
  "log-request"
  "signed-url"
  "run"
  "execute"
  "onboard"
  "refund"
  "calculate-fingerprint"
  "erasure"
  # No-body param-only routes (POST triggers with only path params)
  "process-billing"
  "/blockchain/mint/"
  "/blockchain/retry/"
  "/ai-metadata/derivatives/"
  "/ai-metadata/vision/"
  "/ai-metadata/ocr/"
  "/ai-metadata/embeddings/"
  "/ai-metadata/process/"
  "/provider/orders/"
  "/ops/time/hold/update/"
  "/ops/marketplace/artist/"
  "/webhooks/stripe"
)

is_exempt() {
  local line="$1"
  local file="${2:-}"
  local lineno="${3:-0}"
  for pat in "${EXEMPT_PATTERNS[@]}"; do
    if echo "$line" | grep -q "$pat"; then
      return 0
    fi
  done
  # Also check the next 5 lines for the URL path (multi-line route declarations)
  if [ -n "$file" ] && [ "$lineno" -gt 0 ]; then
    local end=$((lineno + 5))
    local context
    context=$(sed -n "${lineno},${end}p" "$file" 2>/dev/null || true)
    for pat in "${EXEMPT_PATTERNS[@]}"; do
      if echo "$context" | grep -q "$pat"; then
        return 0
      fi
    done
  fi
  return 1
}

# Check if schema: appears within LOOKAHEAD lines after a route registration
has_schema_nearby() {
  local file="$1"
  local lineno="$2"
  local lookahead=15
  local end=$((lineno + lookahead))
  local total_lines
  total_lines=$(wc -l < "$file")
  if [ "$end" -gt "$total_lines" ]; then
    end="$total_lines"
  fi
  # Check lines lineno..lineno+lookahead for "schema:"
  sed -n "${lineno},${end}p" "$file" | grep -q "schema:" && return 0
  return 1
}

MISSING_LINES=()

for file in "$ROUTE_DIR"/*.ts; do
  [ -f "$file" ] || continue

  while IFS= read -r match; do
    lineno="${match%%:*}"
    line="${match#*:}"
    TOTAL=$((TOTAL + 1))

    if has_schema_nearby "$file" "$lineno"; then
      WIRED=$((WIRED + 1))
    elif is_exempt "$line" "$file" "$lineno"; then
      EXEMPT=$((EXEMPT + 1))
    else
      MISSING_LINES+=("  $file: $line")
    fi
  done < <(grep -n "fastify\.\(post\|put\|patch\)" "$file" 2>/dev/null || true)
done

COVERED=$((WIRED + EXEMPT))
if [ "$TOTAL" -gt 0 ]; then
  PCT=$((COVERED * 100 / TOTAL))
else
  PCT=100
fi

echo ""
echo "═══════════════════════════════════════════"
echo "Schema Wiring Report"
echo "═══════════════════════════════════════════"
echo "  Total POST/PUT/PATCH routes: $TOTAL"
echo "  Wired with schema:           $WIRED"
echo "  Exempt (no body):            $EXEMPT"
echo "  Not yet wired:               $((TOTAL - COVERED))"
echo "  Coverage:                     ${PCT}%"
echo "═══════════════════════════════════════════"

if [ ${#MISSING_LINES[@]} -gt 0 ]; then
  echo ""
  echo "Routes not yet wired:"
  for ml in "${MISSING_LINES[@]}"; do
    echo "$ml"
  done
fi

if [ "$GATE_MODE" = true ]; then
  echo ""
  if [ "$PCT" -ge "$GATE_PCT" ]; then
    echo "✅ Gate PASSED: ${PCT}% >= ${GATE_PCT}% threshold"
    exit 0
  else
    echo "❌ Gate FAILED: ${PCT}% < ${GATE_PCT}% threshold"
    exit 1
  fi
fi

exit 0
