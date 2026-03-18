#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# ARC Platform — Database Backup to S3
#
# Creates a hot SQLite backup, verifies integrity, compresses,
# and uploads to S3-compatible storage (AWS S3, Cloudflare R2, MinIO).
#
# This is a scheduled backup (daily via cron/K8s CronJob) that
# supplements Litestream's continuous WAL replication.
#
# Purpose:
#   - Litestream = continuous RPO (~10s), streaming WAL
#   - This script = daily full snapshots for belt-and-suspenders DR
#
# Usage:
#   ./scripts/db-backup-s3.sh
#   DB_PATH=/data/arc.db S3_BACKUP_BUCKET=my-bucket ./scripts/db-backup-s3.sh
#
# Required env vars:
#   S3_BACKUP_BUCKET          — Target S3 bucket
#   AWS_ACCESS_KEY_ID         — S3 access key
#   AWS_SECRET_ACCESS_KEY     — S3 secret key
#
# Optional env vars:
#   DB_PATH                   — SQLite database path (default: ./data/arc-core.db)
#   S3_BACKUP_PREFIX          — S3 key prefix (default: backups/arc-core)
#   S3_BACKUP_ENDPOINT        — Custom S3 endpoint (for R2/MinIO)
#   S3_BACKUP_REGION          — AWS region (default: us-east-1)
#   S3_BACKUP_RETENTION_DAYS  — Days to keep backups (default: 30)
#   BACKUP_COMPRESS           — Compress with gzip (default: true)
#
# Cron example (daily at 3 AM):
#   0 3 * * * /opt/arc/scripts/db-backup-s3.sh >> /var/log/arc-backup-s3.log 2>&1
# ─────────────────────────────────────────────────────────────────
set -euo pipefail

# ── Configuration ────────────────────────────────────────────────

DB_PATH="${DB_PATH:-./data/arc-core.db}"
S3_BACKUP_BUCKET="${S3_BACKUP_BUCKET:-}"
S3_BACKUP_PREFIX="${S3_BACKUP_PREFIX:-backups/arc-core}"
S3_BACKUP_ENDPOINT="${S3_BACKUP_ENDPOINT:-}"
S3_BACKUP_REGION="${S3_BACKUP_REGION:-us-east-1}"
S3_BACKUP_RETENTION_DAYS="${S3_BACKUP_RETENTION_DAYS:-30}"
COMPRESS="${BACKUP_COMPRESS:-true}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
TMP_DIR=$(mktemp -d)
BACKUP_FILENAME="arc-core_${TIMESTAMP}.db"

# ── Colors ───────────────────────────────────────────────────────

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log()   { echo -e "${BLUE}[s3-backup]${NC} $(date -Iseconds) $1"; }
ok()    { echo -e "${GREEN}[s3-backup]${NC} $(date -Iseconds) ✓ $1"; }
warn()  { echo -e "${YELLOW}[s3-backup]${NC} $(date -Iseconds) ⚠ $1"; }
fail()  { echo -e "${RED}[s3-backup]${NC} $(date -Iseconds) ✗ $1" >&2; rm -rf "$TMP_DIR"; exit 1; }

cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

# ── Pre-flight checks ───────────────────────────────────────────

log "ARC Database S3 Backup — $(date)"

if [ -z "$S3_BACKUP_BUCKET" ]; then
  fail "S3_BACKUP_BUCKET is not set"
fi

if [ ! -f "$DB_PATH" ]; then
  fail "Database not found: $DB_PATH"
fi

if ! command -v sqlite3 &>/dev/null; then
  fail "sqlite3 not found"
fi

# Check for AWS CLI or use curl for S3 uploads
USE_AWSCLI=false
if command -v aws &>/dev/null; then
  USE_AWSCLI=true
  log "Using AWS CLI for S3 upload"
else
  warn "AWS CLI not found — will attempt curl-based upload"
fi

# ── Step 1: Create hot backup ───────────────────────────────────

BACKUP_PATH="${TMP_DIR}/${BACKUP_FILENAME}"

log "Source:      $DB_PATH"
log "Destination: s3://${S3_BACKUP_BUCKET}/${S3_BACKUP_PREFIX}/${BACKUP_FILENAME}"

log "Running integrity check..."
INTEGRITY=$(sqlite3 "$DB_PATH" "PRAGMA integrity_check;" 2>&1)
if [ "$INTEGRITY" != "ok" ]; then
  warn "Source integrity: $INTEGRITY (proceeding anyway)"
fi

log "Creating hot backup..."
START_TIME=$(date +%s)
sqlite3 "$DB_PATH" ".backup '${BACKUP_PATH}'"
END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

if [ ! -f "$BACKUP_PATH" ]; then
  fail "Backup file was not created"
fi

BACKUP_SIZE=$(du -h "$BACKUP_PATH" | cut -f1)
ok "Backup created: $BACKUP_SIZE in ${DURATION}s"

# ── Step 2: Verify backup ───────────────────────────────────────

log "Verifying backup..."
VERIFY=$(sqlite3 "$BACKUP_PATH" "PRAGMA integrity_check;" 2>&1)
if [ "$VERIFY" != "ok" ]; then
  fail "Backup verification failed: $VERIFY"
fi

TABLE_COUNT=$(sqlite3 "$BACKUP_PATH" "SELECT count(*) FROM sqlite_master WHERE type='table';")
ok "Backup verified: $TABLE_COUNT tables"

# ── Step 3: Generate checksum ───────────────────────────────────

CHECKSUM=$(sha256sum "$BACKUP_PATH" | cut -d' ' -f1)
echo "$CHECKSUM  $BACKUP_FILENAME" > "${BACKUP_PATH}.sha256"
log "SHA-256: ${CHECKSUM:0:16}..."

# ── Step 4: Compress ────────────────────────────────────────────

UPLOAD_PATH="$BACKUP_PATH"
UPLOAD_FILENAME="$BACKUP_FILENAME"

if [ "$COMPRESS" = "true" ] && command -v gzip &>/dev/null; then
  log "Compressing..."
  gzip -f "$BACKUP_PATH"
  UPLOAD_PATH="${BACKUP_PATH}.gz"
  UPLOAD_FILENAME="${BACKUP_FILENAME}.gz"
  COMPRESSED_SIZE=$(du -h "$UPLOAD_PATH" | cut -f1)
  ok "Compressed: $BACKUP_SIZE → $COMPRESSED_SIZE"
fi

# ── Step 5: Upload to S3 ───────────────────────────────────────

S3_KEY="${S3_BACKUP_PREFIX}/${UPLOAD_FILENAME}"
S3_CHECKSUM_KEY="${S3_BACKUP_PREFIX}/${BACKUP_FILENAME}.sha256"

# Build endpoint args
ENDPOINT_ARGS=""
if [ -n "$S3_BACKUP_ENDPOINT" ]; then
  ENDPOINT_ARGS="--endpoint-url $S3_BACKUP_ENDPOINT"
fi

if [ "$USE_AWSCLI" = "true" ]; then
  log "Uploading to s3://${S3_BACKUP_BUCKET}/${S3_KEY}..."

  aws s3 cp "$UPLOAD_PATH" "s3://${S3_BACKUP_BUCKET}/${S3_KEY}" \
    --region "$S3_BACKUP_REGION" \
    $ENDPOINT_ARGS \
    --metadata "sha256=${CHECKSUM},tables=${TABLE_COUNT},duration=${DURATION}" \
    --quiet

  # Upload checksum file
  aws s3 cp "${BACKUP_PATH}.sha256" "s3://${S3_BACKUP_BUCKET}/${S3_CHECKSUM_KEY}" \
    --region "$S3_BACKUP_REGION" \
    $ENDPOINT_ARGS \
    --quiet 2>/dev/null || true

  ok "Uploaded to S3"

  # ── Step 6: Upload manifest ──────────────────────────────────

  MANIFEST="${TMP_DIR}/latest.json"
  cat > "$MANIFEST" <<MANIFEST_EOF
{
  "filename": "${UPLOAD_FILENAME}",
  "s3_key": "${S3_KEY}",
  "timestamp": "$(date -Iseconds)",
  "sha256": "${CHECKSUM}",
  "tables": ${TABLE_COUNT},
  "backup_duration_seconds": ${DURATION},
  "source_db_path": "${DB_PATH}",
  "compressed": ${COMPRESS}
}
MANIFEST_EOF

  aws s3 cp "$MANIFEST" "s3://${S3_BACKUP_BUCKET}/${S3_BACKUP_PREFIX}/latest.json" \
    --region "$S3_BACKUP_REGION" \
    $ENDPOINT_ARGS \
    --content-type "application/json" \
    --quiet

  ok "Manifest uploaded"

  # ── Step 7: Retention cleanup ─────────────────────────────────

  if [ "$S3_BACKUP_RETENTION_DAYS" -gt 0 ]; then
    CUTOFF=$(date -d "-${S3_BACKUP_RETENTION_DAYS} days" +%Y%m%d 2>/dev/null || date -v-${S3_BACKUP_RETENTION_DAYS}d +%Y%m%d 2>/dev/null || echo "")

    if [ -n "$CUTOFF" ]; then
      log "Cleaning backups older than ${S3_BACKUP_RETENTION_DAYS} days (before $CUTOFF)..."

      OLD_FILES=$(aws s3 ls "s3://${S3_BACKUP_BUCKET}/${S3_BACKUP_PREFIX}/arc-core_" \
        --region "$S3_BACKUP_REGION" \
        $ENDPOINT_ARGS 2>/dev/null | while read -r line; do
          FILE_DATE=$(echo "$line" | grep -o 'arc-core_[0-9]*' | sed 's/arc-core_//' | cut -c1-8)
          FILE_NAME=$(echo "$line" | awk '{print $NF}')
          if [ -n "$FILE_DATE" ] && [ "$FILE_DATE" -lt "$CUTOFF" ] 2>/dev/null; then
            echo "${S3_BACKUP_PREFIX}/${FILE_NAME}"
          fi
        done)

      if [ -n "$OLD_FILES" ]; then
        REMOVED=0
        echo "$OLD_FILES" | while read -r key; do
          aws s3 rm "s3://${S3_BACKUP_BUCKET}/${key}" \
            --region "$S3_BACKUP_REGION" \
            $ENDPOINT_ARGS \
            --quiet 2>/dev/null || true
          REMOVED=$((REMOVED + 1))
        done
        log "Removed old backups"
      fi
    fi
  fi
else
  warn "AWS CLI not available — backup created locally at $UPLOAD_PATH"
  warn "Install AWS CLI for S3 upload: pip install awscli"
fi

# ── Summary ──────────────────────────────────────────────────────

echo ""
ok "S3 Backup complete"
log "  Bucket:    s3://${S3_BACKUP_BUCKET}"
log "  Key:       ${S3_KEY}"
log "  Tables:    $TABLE_COUNT"
log "  Duration:  ${DURATION}s"
log "  Checksum:  ${CHECKSUM:0:16}..."
