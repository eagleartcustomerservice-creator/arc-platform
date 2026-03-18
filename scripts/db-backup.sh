#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# ARC Platform — Database Backup Script
#
# Creates a consistent backup of the SQLite database.
# Uses SQLite's .backup command for a hot, consistent copy.
#
# Usage:
#   ./scripts/db-backup.sh                    # Backup with timestamp
#   ./scripts/db-backup.sh /path/to/backup    # Backup to specific path
#   DB_PATH=/data/arc.db ./scripts/db-backup.sh
#
# Features:
#   - Hot backup (no downtime, safe with WAL mode)
#   - Automatic timestamped filenames
#   - Optional gzip compression
#   - Retention policy (keeps last N backups)
#   - SHA-256 checksum for integrity verification
#   - Exit codes: 0 = success, 1 = error
#
# Cron example (daily at 2 AM):
#   0 2 * * * /opt/arc/scripts/db-backup.sh >> /var/log/arc-backup.log 2>&1
# ─────────────────────────────────────────────────────────────────
set -euo pipefail

# ── Configuration ────────────────────────────────────────────────

DB_PATH="${DB_PATH:-./data/arc-core.db}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
BACKUP_RETENTION="${BACKUP_RETENTION:-30}"       # Keep last 30 backups
COMPRESS="${BACKUP_COMPRESS:-true}"               # gzip compress backups
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")

# ── Colors ───────────────────────────────────────────────────────

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log()   { echo -e "${BLUE}[backup]${NC} $1"; }
ok()    { echo -e "${GREEN}[backup]${NC} ✓ $1"; }
warn()  { echo -e "${YELLOW}[backup]${NC} ⚠ $1"; }
fail()  { echo -e "${RED}[backup]${NC} ✗ $1" >&2; exit 1; }

# ── Pre-flight checks ───────────────────────────────────────────

log "ARC Database Backup — $(date)"

# Check database exists
if [ ! -f "$DB_PATH" ]; then
  fail "Database not found: $DB_PATH"
fi

# Check sqlite3 is available
if ! command -v sqlite3 &>/dev/null; then
  fail "sqlite3 not found. Install: apt-get install sqlite3"
fi

# Create backup directory
mkdir -p "$BACKUP_DIR"

# ── Determine output path ───────────────────────────────────────

if [ $# -ge 1 ]; then
  BACKUP_PATH="$1"
else
  BACKUP_PATH="${BACKUP_DIR}/arc-core_${TIMESTAMP}.db"
fi

log "Source:      $DB_PATH"
log "Destination: $BACKUP_PATH"

# ── Check database integrity ────────────────────────────────────

log "Running integrity check..."
INTEGRITY=$(sqlite3 "$DB_PATH" "PRAGMA integrity_check;" 2>&1)
if [ "$INTEGRITY" != "ok" ]; then
  warn "Integrity check returned: $INTEGRITY"
  warn "Proceeding with backup anyway (data may be corrupt)"
fi

log "Running foreign key check..."
FK_VIOLATIONS=$(sqlite3 "$DB_PATH" "PRAGMA foreign_key_check;" 2>&1)
if [ -z "$FK_VIOLATIONS" ]; then
  ok "Foreign key check: no violations"
else
  FK_COUNT=$(echo "$FK_VIOLATIONS" | wc -l | tr -d ' ')
  warn "Foreign key violations found: $FK_COUNT"
  warn "Details: $FK_VIOLATIONS"
  warn "Proceeding with backup anyway"
fi

# ── Perform hot backup ──────────────────────────────────────────

log "Creating backup (hot copy)..."
START_TIME=$(date +%s)

sqlite3 "$DB_PATH" ".backup '${BACKUP_PATH}'"

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

if [ ! -f "$BACKUP_PATH" ]; then
  fail "Backup file was not created"
fi

BACKUP_SIZE=$(du -h "$BACKUP_PATH" | cut -f1)
ok "Backup created: $BACKUP_SIZE in ${DURATION}s"

# ── Verify backup ───────────────────────────────────────────────

log "Verifying backup integrity..."
VERIFY=$(sqlite3 "$BACKUP_PATH" "PRAGMA integrity_check;" 2>&1)
if [ "$VERIFY" != "ok" ]; then
  fail "Backup verification failed: $VERIFY"
fi

# Foreign key check on backup
FK_VERIFY=$(sqlite3 "$BACKUP_PATH" "PRAGMA foreign_key_check;" 2>&1)
if [ -n "$FK_VERIFY" ]; then
  warn "Backup has foreign key violations (non-blocking)"
fi

# Count tables
TABLE_COUNT=$(sqlite3 "$BACKUP_PATH" "SELECT count(*) FROM sqlite_master WHERE type='table';")
ok "Backup verified: $TABLE_COUNT tables, integrity OK"

# ── Generate checksum ───────────────────────────────────────────

CHECKSUM=$(sha256sum "$BACKUP_PATH" | cut -d' ' -f1)
echo "$CHECKSUM  $(basename "$BACKUP_PATH")" > "${BACKUP_PATH}.sha256"
log "SHA-256: $CHECKSUM"

# ── Compress (optional) ─────────────────────────────────────────

if [ "$COMPRESS" = "true" ] && command -v gzip &>/dev/null; then
  log "Compressing backup..."
  gzip -f "$BACKUP_PATH"
  BACKUP_PATH="${BACKUP_PATH}.gz"
  COMPRESSED_SIZE=$(du -h "$BACKUP_PATH" | cut -f1)
  ok "Compressed: $BACKUP_SIZE → $COMPRESSED_SIZE"
fi

# ── Retention cleanup ───────────────────────────────────────────

if [ -d "$BACKUP_DIR" ]; then
  BACKUP_COUNT=$(find "$BACKUP_DIR" -name "arc-core_*.db*" -type f | wc -l)
  if [ "$BACKUP_COUNT" -gt "$BACKUP_RETENTION" ]; then
    REMOVE_COUNT=$((BACKUP_COUNT - BACKUP_RETENTION))
    log "Cleaning up: removing $REMOVE_COUNT old backup(s) (retention: $BACKUP_RETENTION)"
    find "$BACKUP_DIR" -name "arc-core_*.db*" -type f | sort | head -n "$REMOVE_COUNT" | while read -r f; do
      rm -f "$f"
      log "  Removed: $(basename "$f")"
    done
  fi
fi

# ── Summary ──────────────────────────────────────────────────────

echo ""
ok "Backup complete"
log "  File:     $BACKUP_PATH"
log "  Tables:   $TABLE_COUNT"
log "  Duration: ${DURATION}s"
log "  Checksum: ${CHECKSUM:0:16}..."
