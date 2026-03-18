#!/usr/bin/env bash
set -euo pipefail

REGISTRY_PATH="${1:-}"
PUBKEY_PATH="${2:-}"

if [[ -z "$REGISTRY_PATH" || -z "$PUBKEY_PATH" ]]; then
  echo "Usage: $0 path/to/registry.json path/to/publickey.minisign"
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

SHA_FILE="${REGISTRY_DIR}/${REGISTRY_FILE%.json}.sha256"
SIG_FILE="${REGISTRY_DIR}/${REGISTRY_FILE%.json}.sig"

if [[ ! -f "$SHA_FILE" ]]; then
  echo "FAIL: missing sha file: $SHA_FILE"
  exit 1
fi

if [[ ! -f "$SIG_FILE" ]]; then
  echo "FAIL: missing signature file: $SIG_FILE"
  exit 1
fi

CANONICAL_TMP="$(mktemp)"

# 1) Canonicalize
jq -c -S -f "$FILTER_PATH" "$REGISTRY_PATH" > "$CANONICAL_TMP"

# 2) Recompute digest
if command -v sha256sum >/dev/null 2>&1; then
  DIGEST_COMPUTED="$(sha256sum "$CANONICAL_TMP" | awk '{print $1}')"
else
  DIGEST_COMPUTED="$(shasum -a 256 "$CANONICAL_TMP" | awk '{print $1}')"
fi

rm -f "$CANONICAL_TMP"

DIGEST_EXPECTED="$(cat "$SHA_FILE" | tr -d '[:space:]')"

# 3) Compare digest
if [[ "$DIGEST_COMPUTED" != "$DIGEST_EXPECTED" ]]; then
  echo "FAIL: digest mismatch"
  echo "  expected: $DIGEST_EXPECTED"
  echo "  computed: $DIGEST_COMPUTED"
  exit 1
fi

# 4) Verify signature over digest file
if ! minisign -V -p "$PUBKEY_PATH" -m "$SHA_FILE" -x "$SIG_FILE" >/dev/null 2>&1; then
  echo "FAIL: signature invalid"
  exit 1
fi

echo "PASS: registry verified"
exit 0
