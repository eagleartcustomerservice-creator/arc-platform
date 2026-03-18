#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# Litestream Entrypoint — Restore + Replicate + Run
#
# This script:
#   1. Restores the latest DB from S3 (if it doesn't exist locally)
#   2. Starts Litestream replication in the background
#   3. Launches the ARC API as the main process
#
# Handles graceful shutdown:
#   SIGTERM → stops API → Litestream flushes WAL → clean exit
# ─────────────────────────────────────────────────────────────────
set -euo pipefail

DB_PATH="${DB_PATH:-/app/data/arc-core.db}"
LITESTREAM_CONFIG="/etc/litestream.yml"

log() { echo "[litestream-entrypoint] $(date -Iseconds) $1"; }

# ── Step 1: Restore from S3 if no local database ────────────────

if [ ! -f "$DB_PATH" ]; then
  log "No local database found at $DB_PATH"

  if [ -n "${LITESTREAM_S3_BUCKET:-}" ]; then
    log "Attempting restore from S3..."

    if litestream restore -config "$LITESTREAM_CONFIG" -if-replica-exists "$DB_PATH"; then
      log "Database restored from S3 successfully"

      # Verify integrity
      if command -v sqlite3 &>/dev/null; then
        INTEGRITY=$(sqlite3 "$DB_PATH" "PRAGMA integrity_check;" 2>&1)
        if [ "$INTEGRITY" = "ok" ]; then
          log "Restored database integrity: OK"
        else
          log "WARNING: Restored database integrity check returned: $INTEGRITY"
        fi
      fi
    else
      log "No existing replica found in S3 (first deployment). Fresh database will be created."
    fi
  else
    log "LITESTREAM_S3_BUCKET not set. Skipping S3 restore."
  fi
else
  log "Local database exists at $DB_PATH ($(du -h "$DB_PATH" | cut -f1))"
fi

# ── Step 2: Start Litestream replication wrapping the app ────────

if [ -n "${LITESTREAM_S3_BUCKET:-}" ]; then
  log "Starting Litestream replication to s3://${LITESTREAM_S3_BUCKET}/${LITESTREAM_S3_PREFIX:-db/arc-core}"

  # Litestream replicate runs the app as a subprocess.
  # When the app exits, Litestream flushes remaining WAL and exits.
  exec litestream replicate \
    -config "$LITESTREAM_CONFIG" \
    -exec "node dist-app/server.js"
else
  log "LITESTREAM_S3_BUCKET not set. Running without replication."
  exec node dist-app/server.js
fi
