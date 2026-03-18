#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# ARC Platform — Disaster Recovery Test
#
# Validates backup integrity by restoring the latest backup
# to a temporary location and verifying:
#   1. Download from S3 succeeds
#   2. Checksum matches
#   3. Database integrity check passes
#   4. Key tables exist with expected row counts
#   5. Migrations are up to date
#
# This script NEVER touches the production database.
# It restores to /tmp/dr-test/ and cleans up on exit.
#
# Usage:
#   ./scripts/dr-test.sh
#
# Required env vars:
#   S3_BACKUP_BUCKET          — S3 bucket name
#   AWS_ACCESS_KEY_ID         — S3 access key
#   AWS_SECRET_ACCESS_KEY     — S3 secret key
#
# Exit codes:
#   0 = DR test passed
#   1 = DR test failed
# ─────────────────────────────────────────────────────────────────
set -euo pipefail

S3_BACKUP_BUCKET="${S3_BACKUP_BUCKET:-}"
S3_BACKUP_PREFIX="${S3_BACKUP_PREFIX:-backups/arc-core}"
S3_BACKUP_ENDPOINT="${S3_BACKUP_ENDPOINT:-}"
S3_BACKUP_REGION="${S3_BACKUP_REGION:-us-east-1}"
DR_DIR=$(mktemp -d -t arc-dr-test-XXXXXX)
PASSED=0
FAILED=0
TOTAL=0

# ── Colors ───────────────────────────────────────────────────────

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log()   { echo -e "${BLUE}[dr-test]${NC} $(date -Iseconds) $1"; }
pass()  { echo -e "${GREEN}[dr-test]${NC} ✓ $1"; PASSED=$((PASSED + 1)); TOTAL=$((TOTAL + 1)); }
fail()  { echo -e "${RED}[dr-test]${NC} ✗ $1"; FAILED=$((FAILED + 1)); TOTAL=$((TOTAL + 1)); }

cleanup() {
  log "Cleaning up DR test directory: $DR_DIR"
  rm -rf "$DR_DIR"
}
trap cleanup EXIT

# ── Pre-flight ───────────────────────────────────────────────────

log "═══════════════════════════════════════════════════════════"
log "  ARC Disaster Recovery Test — $(date)"
log "═══════════════════════════════════════════════════════════"
echo ""

if [ -z "$S3_BACKUP_BUCKET" ]; then
  fail "S3_BACKUP_BUCKET is not set — cannot test DR"
  echo ""
  log "Results: $PASSED passed, $FAILED failed (of $TOTAL checks)"
  exit 1
fi

if ! command -v sqlite3 &>/dev/null; then
  fail "sqlite3 not found"
  exit 1
fi

ENDPOINT_ARGS=""
if [ -n "$S3_BACKUP_ENDPOINT" ]; then
  ENDPOINT_ARGS="--endpoint-url $S3_BACKUP_ENDPOINT"
fi

# ── Test 1: Download latest manifest ────────────────────────────

log "Test 1: Download latest backup manifest..."
MANIFEST_PATH="${DR_DIR}/latest.json"

if aws s3 cp "s3://${S3_BACKUP_BUCKET}/${S3_BACKUP_PREFIX}/latest.json" "$MANIFEST_PATH" \
  --region "$S3_BACKUP_REGION" $ENDPOINT_ARGS --quiet 2>/dev/null; then
  pass "Manifest downloaded"
else
  fail "Could not download manifest from s3://${S3_BACKUP_BUCKET}/${S3_BACKUP_PREFIX}/latest.json"
  echo ""
  log "Results: $PASSED passed, $FAILED failed (of $TOTAL checks)"
  exit 1
fi

# Parse manifest
BACKUP_S3_KEY=$(cat "$MANIFEST_PATH" | grep -o '"s3_key"[^,]*' | cut -d'"' -f4)
EXPECTED_CHECKSUM=$(cat "$MANIFEST_PATH" | grep -o '"sha256"[^,]*' | cut -d'"' -f4)
EXPECTED_TABLES=$(cat "$MANIFEST_PATH" | grep -o '"tables"[^,]*' | sed 's/[^0-9]//g')
BACKUP_TIMESTAMP=$(cat "$MANIFEST_PATH" | grep -o '"timestamp"[^,]*' | cut -d'"' -f4)

log "  Latest backup: $BACKUP_S3_KEY"
log "  Timestamp:     $BACKUP_TIMESTAMP"
log "  Expected SHA:  ${EXPECTED_CHECKSUM:0:16}..."

# ── Test 2: Download backup file ────────────────────────────────

log "Test 2: Download backup from S3..."
BACKUP_FILE="${DR_DIR}/backup.db.gz"
DB_FILE="${DR_DIR}/restored.db"

if aws s3 cp "s3://${S3_BACKUP_BUCKET}/${BACKUP_S3_KEY}" "$BACKUP_FILE" \
  --region "$S3_BACKUP_REGION" $ENDPOINT_ARGS --quiet 2>/dev/null; then
  DOWNLOAD_SIZE=$(du -h "$BACKUP_FILE" | cut -f1)
  pass "Backup downloaded ($DOWNLOAD_SIZE)"
else
  fail "Could not download backup from s3://${S3_BACKUP_BUCKET}/${BACKUP_S3_KEY}"
  echo ""
  log "Results: $PASSED passed, $FAILED failed (of $TOTAL checks)"
  exit 1
fi

# ── Test 3: Decompress ──────────────────────────────────────────

log "Test 3: Decompress backup..."
if [[ "$BACKUP_FILE" == *.gz ]]; then
  gunzip -c "$BACKUP_FILE" > "$DB_FILE"
  pass "Decompressed"
else
  cp "$BACKUP_FILE" "$DB_FILE"
  pass "No decompression needed"
fi

# ── Test 4: Checksum verification ───────────────────────────────

log "Test 4: Verify SHA-256 checksum..."
ACTUAL_CHECKSUM=$(sha256sum "$DB_FILE" | cut -d' ' -f1)

if [ "$ACTUAL_CHECKSUM" = "$EXPECTED_CHECKSUM" ]; then
  pass "Checksum matches: ${ACTUAL_CHECKSUM:0:16}..."
else
  fail "Checksum mismatch! Expected: ${EXPECTED_CHECKSUM:0:16}... Got: ${ACTUAL_CHECKSUM:0:16}..."
fi

# ── Test 5: SQLite integrity check ──────────────────────────────

log "Test 5: Database integrity check..."
INTEGRITY=$(sqlite3 "$DB_FILE" "PRAGMA integrity_check;" 2>&1)

if [ "$INTEGRITY" = "ok" ]; then
  pass "Integrity check: OK"
else
  fail "Integrity check failed: $INTEGRITY"
fi

# ── Test 5b: Foreign key check ────────────────────────────────────

log "Test 5b: Foreign key referential integrity..."
FK_VIOLATIONS=$(sqlite3 "$DB_FILE" "PRAGMA foreign_key_check;" 2>&1)

if [ -z "$FK_VIOLATIONS" ]; then
  pass "Foreign key check: no violations"
else
  FK_COUNT=$(echo "$FK_VIOLATIONS" | wc -l | tr -d ' ')
  fail "Foreign key violations: $FK_COUNT rows have broken references"
fi

# ── Test 6: Table count ─────────────────────────────────────────

log "Test 6: Verify table count..."
TABLE_COUNT=$(sqlite3 "$DB_FILE" "SELECT count(*) FROM sqlite_master WHERE type='table';" 2>&1)

if [ -n "$EXPECTED_TABLES" ] && [ "$TABLE_COUNT" -ge "$EXPECTED_TABLES" ]; then
  pass "Table count: $TABLE_COUNT (expected >= $EXPECTED_TABLES)"
elif [ "$TABLE_COUNT" -gt 0 ]; then
  pass "Table count: $TABLE_COUNT (manifest count unavailable)"
else
  fail "No tables found in restored database"
fi

# ── Test 7: Core tables exist ───────────────────────────────────

log "Test 7: Verify core tables exist..."
CORE_TABLES="people master_assets tokens marketplace_orders schema_migrations"
MISSING_TABLES=""

for table in $CORE_TABLES; do
  EXISTS=$(sqlite3 "$DB_FILE" "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='$table';" 2>&1)
  if [ "$EXISTS" != "1" ]; then
    MISSING_TABLES="$MISSING_TABLES $table"
  fi
done

if [ -z "$MISSING_TABLES" ]; then
  pass "All core tables present: $CORE_TABLES"
else
  fail "Missing core tables:$MISSING_TABLES"
fi

# ── Test 8: Schema migrations ───────────────────────────────────

log "Test 8: Check migration state..."
MIGRATION_COUNT=$(sqlite3 "$DB_FILE" "SELECT count(*) FROM schema_migrations;" 2>&1 || echo "0")

if [ "$MIGRATION_COUNT" -ge 50 ]; then
  pass "Migrations applied: $MIGRATION_COUNT (expected >= 50)"
else
  fail "Only $MIGRATION_COUNT migrations applied (expected >= 50)"
fi

# ── Test 9: Row count spot-check ────────────────────────────────

log "Test 9: Spot-check row counts..."
PEOPLE_COUNT=$(sqlite3 "$DB_FILE" "SELECT count(*) FROM people;" 2>&1 || echo "0")

if [ "$PEOPLE_COUNT" -gt 0 ]; then
  pass "people table has $PEOPLE_COUNT rows"
else
  # Empty is OK for fresh deployments
  pass "people table exists (${PEOPLE_COUNT} rows — may be fresh deployment)"
fi

# ── Test 10: Backup age ─────────────────────────────────────────

log "Test 10: Check backup freshness..."
if [ -n "$BACKUP_TIMESTAMP" ]; then
  BACKUP_EPOCH=$(date -d "$BACKUP_TIMESTAMP" +%s 2>/dev/null || date -j -f "%Y-%m-%dT%H:%M:%S" "$BACKUP_TIMESTAMP" +%s 2>/dev/null || echo "0")
  NOW_EPOCH=$(date +%s)

  if [ "$BACKUP_EPOCH" -gt 0 ]; then
    AGE_HOURS=$(( (NOW_EPOCH - BACKUP_EPOCH) / 3600 ))
    if [ "$AGE_HOURS" -le 48 ]; then
      pass "Backup age: ${AGE_HOURS}h (< 48h threshold)"
    else
      fail "Backup is ${AGE_HOURS}h old (> 48h threshold)"
    fi
  else
    pass "Backup timestamp present (could not parse for age check)"
  fi
else
  fail "No backup timestamp in manifest"
fi

# ── Summary ──────────────────────────────────────────────────────

echo ""
log "═══════════════════════════════════════════════════════════"
if [ "$FAILED" -eq 0 ]; then
  echo -e "${GREEN}[dr-test] DR TEST PASSED: $PASSED/$TOTAL checks passed${NC}"
else
  echo -e "${RED}[dr-test] DR TEST FAILED: $PASSED passed, $FAILED failed (of $TOTAL checks)${NC}"
fi
log "═══════════════════════════════════════════════════════════"

exit "$FAILED"
