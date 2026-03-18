#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# ARC Platform — S3 Bucket Provisioning
#
# Creates all required S3 buckets with appropriate lifecycle
# policies, encryption, and Object Lock (WORM) for compliance.
#
# Buckets:
#   1. arc-backups         — Litestream SQLite replication (7-day retention)
#   2. arc-logs-production — Fluent Bit log shipping (90-day retention for SOC2)
#   3. arc-logs-staging    — Fluent Bit staging logs (30-day retention)
#   4. arc-audit-production — Audit log export (365-day retention, Object Lock)
#   5. arc-audit-staging    — Audit log staging (90-day retention, Object Lock)
#
# Pre-requisites:
#   - AWS CLI configured with IAM permissions for S3 + Object Lock
#   - Region: us-east-1 (override with AWS_REGION env var)
#
# Usage:
#   bash infra/runbooks/create-s3-buckets.sh
# ─────────────────────────────────────────────────────────────────
set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
log() { echo "[$(date -Iseconds)] $1"; }

create_bucket() {
  local BUCKET="$1"
  local LOCK="${2:-false}"

  log "Creating bucket: $BUCKET (region=$REGION, object-lock=$LOCK)"

  if aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
    log "  Bucket $BUCKET already exists, skipping creation."
    return 0
  fi

  local LOCK_ARGS=""
  if [ "$LOCK" = "true" ]; then
    LOCK_ARGS="--object-lock-enabled-for-bucket"
  fi

  # CreateBucket requires LocationConstraint for non-us-east-1 regions
  if [ "$REGION" = "us-east-1" ]; then
    aws s3api create-bucket \
      --bucket "$BUCKET" \
      --region "$REGION" \
      $LOCK_ARGS
  else
    aws s3api create-bucket \
      --bucket "$BUCKET" \
      --region "$REGION" \
      --create-bucket-configuration "LocationConstraint=$REGION" \
      $LOCK_ARGS
  fi

  # Enable server-side encryption (AES-256)
  aws s3api put-bucket-encryption \
    --bucket "$BUCKET" \
    --server-side-encryption-configuration '{
      "Rules": [{
        "ApplyServerSideEncryptionByDefault": {
          "SSEAlgorithm": "AES256"
        },
        "BucketKeyEnabled": true
      }]
    }'

  # Block public access
  aws s3api put-public-access-block \
    --bucket "$BUCKET" \
    --public-access-block-configuration '{
      "BlockPublicAcls": true,
      "IgnorePublicAcls": true,
      "BlockPublicPolicy": true,
      "RestrictPublicBuckets": true
    }'

  # Enable versioning (required for Object Lock, good practice for all)
  aws s3api put-bucket-versioning \
    --bucket "$BUCKET" \
    --versioning-configuration Status=Enabled

  log "  Bucket $BUCKET created successfully."
}

set_lifecycle() {
  local BUCKET="$1"
  local DAYS="$2"

  log "  Setting lifecycle: expire after ${DAYS} days on $BUCKET"

  aws s3api put-bucket-lifecycle-configuration \
    --bucket "$BUCKET" \
    --lifecycle-configuration "{
      \"Rules\": [{
        \"ID\": \"expire-after-${DAYS}d\",
        \"Status\": \"Enabled\",
        \"Filter\": {},
        \"Expiration\": {
          \"Days\": ${DAYS}
        },
        \"NoncurrentVersionExpiration\": {
          \"NoncurrentDays\": ${DAYS}
        }
      }]
    }"
}

set_object_lock() {
  local BUCKET="$1"
  local DAYS="$2"
  local MODE="${3:-COMPLIANCE}"

  log "  Setting Object Lock: $MODE retention for ${DAYS} days on $BUCKET"

  aws s3api put-object-lock-configuration \
    --bucket "$BUCKET" \
    --object-lock-configuration "{
      \"ObjectLockEnabled\": \"Enabled\",
      \"Rule\": {
        \"DefaultRetention\": {
          \"Mode\": \"${MODE}\",
          \"Days\": ${DAYS}
        }
      }
    }"
}

# ── 1. Litestream Backups ─────────────────────────────────────────
log "=== 1. Litestream Backups ==="
create_bucket "arc-backups"
set_lifecycle "arc-backups" 30  # WAL segments expire after 30 days

# ── 2. Production Logs (Fluent Bit) ──────────────────────────────
log ""
log "=== 2. Production Logs ==="
create_bucket "arc-logs-production"
set_lifecycle "arc-logs-production" 90  # SOC2 requires 90+ day retention

# ── 3. Staging Logs (Fluent Bit) ─────────────────────────────────
log ""
log "=== 3. Staging Logs ==="
create_bucket "arc-logs-staging"
set_lifecycle "arc-logs-staging" 30  # Shorter retention for staging

# ── 4. Production Audit Logs (WORM) ──────────────────────────────
log ""
log "=== 4. Production Audit Logs (WORM / Object Lock) ==="
create_bucket "arc-audit-production" true
set_object_lock "arc-audit-production" 365 "COMPLIANCE"
# No lifecycle expiration — Object Lock COMPLIANCE mode prevents deletion

# ── 5. Staging Audit Logs (WORM) ─────────────────────────────────
log ""
log "=== 5. Staging Audit Logs (WORM / Object Lock) ==="
create_bucket "arc-audit-staging" true
set_object_lock "arc-audit-staging" 90 "GOVERNANCE"
# GOVERNANCE mode allows privileged deletion in staging

# ── Summary ──────────────────────────────────────────────────────
log ""
log "=== S3 Bucket Provisioning Complete ==="
log ""
log "Buckets created:"
log "  arc-backups              — Litestream (30-day lifecycle)"
log "  arc-logs-production      — Logs (90-day lifecycle, SOC2)"
log "  arc-logs-staging         — Logs (30-day lifecycle)"
log "  arc-audit-production     — Audit (365-day COMPLIANCE lock)"
log "  arc-audit-staging        — Audit (90-day GOVERNANCE lock)"
log ""
log "Next steps:"
log "  1. Create IAM policy for arc-api ServiceAccount (IRSA)"
log "  2. Create IAM policy for Fluent Bit ServiceAccount (IRSA)"
log "  3. Create IAM policy for Litestream (same as arc-api)"
log "  4. Verify with: aws s3api get-bucket-versioning --bucket arc-backups"
