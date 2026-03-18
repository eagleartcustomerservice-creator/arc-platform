#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────
# ARC Platform — Database Restore Script
#
# Restores a SQLite database from a backup file.
# Supports both raw .db and gzipped .db.gz backups.
#
# Usage:
#   ./scripts/db-restore.sh backups/arc-core_20250115_020000.db
#   ./scripts/db-restore.sh backups/arc-core_20250115_020000.db.gz
#
# Safety:
#   - Creates a safety backup of the current database before restoring
#   - Validates backup integrity before replacing
#   - Verifies checksum if .sha256 file exists
#   - Requires confirmation (unless --yes flag is passed)
#
# Exit codes: 0 = success, 1 = error
# ─────────────────────────────────────────────────────────────────
set -euo pipefail

# ── Configuration ────────────────────────────────────────────────

DB_PATH="${DB_PATH:-./data/arc-core.db}"
AUTO_CONFIRM=false

# ── Colors ───────────────────────────────────────────────────────

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log()   { echo -e "${BLUE}[restore]${NC} $1"; }
ok()    { echo -e "${GREEN}[restore]${NC} ✓ $1"; }
warn()  { echo -e "${YELLOW}[restore]${NC} ⚠ $1"; }
fail()  { echo -e "${RED}[restore]${NC} ✗ $1" >&2; exit 1; }

# ── Parse arguments ──────────────────────────────────────────────

BACKUP_FILE=""

for arg in "$@"; do
  case "$arg" in
    --yes|-y) AUTO_CONFIRM=true ;;
    -*) fail "Unknown option: $arg" ;;
    *) BACKUP_FILE="$arg" ;;
  esac
done

if [ -z "$BACKUP_FILE" ]; then
  echo "Usage: $0 [--yes] <backup-file>"
  echo ""
  echo "  backup-file   Path to .db or .db.gz backup"
  echo "  --yes, -y     Skip confirmation prompt"
  echo ""
  echo "Environment:"
  echo "  DB_PATH       Target database path (default: ./data/arc-core.db)"

  # List available backups
  BACKUP_DIR="${BACKUP_DIR:-./backups}"
  if [ -d "$BACKUP_DIR" ]; then
    echo ""
    echo "Available backups:"
    find "$BACKUP_DIR" -name "arc-core_*.db*" -type f | sort -r | head -10 | while read -r f; do
      SIZE=$(du -h "$f" | cut -f1)
      echo "  $f  ($SIZE)"
    done
  fi
  exit 1
fi

# ── Pre-flight checks ───────────────────────────────────────────

log "ARC Database Restore — $(date)"

if [ ! -f "$BACKUP_FILE" ]; then
  fail "Backup file not found: $BACKUP_FILE"
fi

if ! command -v sqlite3 &>/dev/null; then
  fail "sqlite3 not found. Install: apt-get install sqlite3"
fi

# ── Determine source file ───────────────────────────────────────

TEMP_RESTORE=""
RESTORE_SOURCE="$BACKUP_FILE"

if [[ "$BACKUP_FILE" == *.gz ]]; then
  if ! command -v gunzip &>/dev/null; then
    fail "gunzip not found. Cannot decompress .gz backup"
  fi

  log "Decompressing backup..."
  TEMP_RESTORE=$(mktemp /tmp/arc-restore-XXXXXX.db)
  gunzip -c "$BACKUP_FILE" > "$TEMP_RESTORE"
  RESTORE_SOURCE="$TEMP_RESTORE"
  ok "Decompressed to temporary file"
fi

# ── Verify checksum (if available) ──────────────────────────────

# Check for checksum file (remove .gz extension if present)
CHECKSUM_FILE="${BACKUP_FILE%.gz}.sha256"
if [ -f "$CHECKSUM_FILE" ]; then
  log "Verifying SHA-256 checksum..."
  EXPECTED=$(cut -d' ' -f1 < "$CHECKSUM_FILE")
  ACTUAL=$(sha256sum "$RESTORE_SOURCE" | cut -d' ' -f1)

  if [ "$EXPECTED" = "$ACTUAL" ]; then
    ok "Checksum verified"
  else
    fail "Checksum mismatch! Expected: ${EXPECTED:0:16}... Got: ${ACTUAL:0:16}..."
  fi
else
  warn "No checksum file found — skipping verification"
fi

# ── Validate backup integrity ───────────────────────────────────

log "Validating backup integrity..."
INTEGRITY=$(sqlite3 "$RESTORE_SOURCE" "PRAGMA integrity_check;" 2>&1)
if [ "$INTEGRITY" != "ok" ]; then
  fail "Backup integrity check failed: $INTEGRITY"
fi

# Get backup info
TABLE_COUNT=$(sqlite3 "$RESTORE_SOURCE" "SELECT count(*) FROM sqlite_master WHERE type='table';")
BACKUP_SIZE=$(du -h "$RESTORE_SOURCE" | cut -f1)

ok "Backup valid: $TABLE_COUNT tables, $BACKUP_SIZE"

# ── Confirmation ─────────────────────────────────────────────────

log ""
log "Restore plan:"
log "  Source:  $BACKUP_FILE"
log "  Target:  $DB_PATH"
log "  Tables:  $TABLE_COUNT"
log "  Size:    $BACKUP_SIZE"
log ""

if [ "$AUTO_CONFIRM" != "true" ]; then
  warn "This will REPLACE the current database."
  warn "A safety backup will be created first."
  echo ""
  read -rp "Continue? [y/N] " CONFIRM
  if [[ ! "$CONFIRM" =~ ^[Yy]$ ]]; then
    log "Restore cancelled."
    [ -n "$TEMP_RESTORE" ] && rm -f "$TEMP_RESTORE"
    exit 0
  fi
fi

# ── Create safety backup of current database ─────────────────────

if [ -f "$DB_PATH" ]; then
  SAFETY_BACKUP="${DB_PATH}.pre-restore.$(date +%Y%m%d_%H%M%S)"
  log "Creating safety backup: $SAFETY_BACKUP"
  sqlite3 "$DB_PATH" ".backup '${SAFETY_BACKUP}'"
  ok "Safety backup created"
fi

# ── Perform restore ──────────────────────────────────────────────

log "Restoring database..."
START_TIME=$(date +%s)

# Ensure target directory exists
mkdir -p "$(dirname "$DB_PATH")"

# Remove WAL and SHM files (they're not valid for the restored database)
rm -f "${DB_PATH}-wal" "${DB_PATH}-shm"

# Copy the backup to the target path
cp "$RESTORE_SOURCE" "$DB_PATH"

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

# ── Verify restored database ─────────────────────────────────────

log "Verifying restored database..."
VERIFY=$(sqlite3 "$DB_PATH" "PRAGMA integrity_check;" 2>&1)
if [ "$VERIFY" != "ok" ]; then
  warn "Restored database integrity check failed!"
  if [ -f "$SAFETY_BACKUP" ]; then
    warn "Reverting to safety backup..."
    cp "$SAFETY_BACKUP" "$DB_PATH"
    fail "Restore failed — reverted to original database"
  fi
  fail "Restore failed and no safety backup available"
fi

RESTORED_TABLES=$(sqlite3 "$DB_PATH" "SELECT count(*) FROM sqlite_master WHERE type='table';")
ok "Database restored: $RESTORED_TABLES tables, integrity OK"

# ── Set WAL mode ──────────────────────────────────────────────────

log "Configuring WAL mode..."
sqlite3 "$DB_PATH" "PRAGMA journal_mode=WAL;"
ok "WAL mode enabled"

# ── Cleanup ───────────────────────────────────────────────────────

if [ -n "$TEMP_RESTORE" ]; then
  rm -f "$TEMP_RESTORE"
fi

# ── Summary ───────────────────────────────────────────────────────

echo ""
ok "Restore complete"
log "  Source:        $BACKUP_FILE"
log "  Target:        $DB_PATH"
log "  Tables:        $RESTORED_TABLES"
log "  Duration:      ${DURATION}s"
if [ -f "${SAFETY_BACKUP:-}" ]; then
  log "  Safety backup: $SAFETY_BACKUP"
fi
echo ""
log "Restart the API server to use the restored database."
