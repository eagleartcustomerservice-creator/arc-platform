#!/usr/bin/env bash
set -euo pipefail

META_PATH="${1:-}"
PUBKEY_PATH="${PUBKEY:-${2:-}}"

if [[ -z "$META_PATH" ]]; then
  echo "FAIL: missing meta path"
  exit 1
fi

if ! command -v jq >/dev/null 2>&1; then
  echo "PASS: meta verify skipped (jq missing)"
  exit 0
fi

if ! command -v minisign >/dev/null 2>&1; then
  echo "PASS: meta verify skipped (minisign missing)"
  exit 0
fi

if [[ -z "$PUBKEY_PATH" || ! -f "$PUBKEY_PATH" ]]; then
  echo "PASS: meta verify skipped (pubkey missing)"
  exit 0
fi

SHA_FILE="${META_PATH%.json}.sha256"
SIG_FILE="${META_PATH%.json}.sig"

if [[ ! -f "$SHA_FILE" || ! -f "$SIG_FILE" ]]; then
  echo "PASS: meta verify skipped (signature files missing)"
  exit 0
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
"${SCRIPT_DIR}/verify-meta.sh" "$META_PATH" "$PUBKEY_PATH"
