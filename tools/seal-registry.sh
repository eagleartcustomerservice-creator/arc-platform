#!/usr/bin/env bash
set -euo pipefail

REGISTRY_PATH="${1:-}"
KEY_PATH="${2:-}"

if [[ -z "$REGISTRY_PATH" || -z "$KEY_PATH" ]]; then
  echo "Usage: $0 path/to/registry.json path/to/privatekey.minisign"
  exit 2
fi

if ! command -v jq >/dev/null 2>&1; then
  echo "ERROR: jq is required"
  exit 2
fi

if ! command -v minisign >/dev/null 2>&1; then
  echo "ERROR: minisign is required"
  exit 2
fi

FILTER_PATH="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/c14n.jq"

REGISTRY_DIR="$(cd "$(dirname "$REGISTRY_PATH")" && pwd)"
REGISTRY_FILE="$(basename "$REGISTRY_PATH")"

CANONICAL_TMP="$(mktemp)"
SHA_FILE="${REGISTRY_DIR}/${REGISTRY_FILE%.json}.sha256"
SIG_FILE="${REGISTRY_DIR}/${REGISTRY_FILE%.json}.sig"

# 1) Canonicalize: jq filter + sorted keys + compact
jq -c -S -f "$FILTER_PATH" "$REGISTRY_PATH" > "$CANONICAL_TMP"

# 2) Hash canonical bytes
# Prefer sha256sum if available; else shasum -a 256
if command -v sha256sum >/dev/null 2>&1; then
  DIGEST="$(sha256sum "$CANONICAL_TMP" | awk '{print $1}')"
else
  DIGEST="$(shasum -a 256 "$CANONICAL_TMP" | awk '{print $1}')"
fi

# 3) Write digest file (single line, stable)
echo "$DIGEST" > "$SHA_FILE"

# 4) Sign the digest file (NOT the JSON) — keeps signing stable and small
minisign -S -s "$KEY_PATH" -m "$SHA_FILE" -x "$SIG_FILE"

rm -f "$CANONICAL_TMP"

echo "SEALED"
echo "  registry : $REGISTRY_PATH"
echo "  sha256   : $SHA_FILE"
echo "  sig      : $SIG_FILE"
