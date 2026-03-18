#!/usr/bin/env bash
set -euo pipefail

META_PATH="${1:-}"
PUBKEY_PATH="${2:-}"

if [[ -z "$META_PATH" || -z "$PUBKEY_PATH" ]]; then
  echo "Usage: $0 path/to/arc-meta.json path/to/publickey.minisign"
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

TOOLS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FILTER_PATH="${TOOLS_DIR}/c14n-meta.jq"

META_DIR="$(cd "$(dirname "$META_PATH")" && pwd)"
META_FILE="$(basename "$META_PATH")"

SHA_FILE="${META_DIR}/${META_FILE%.json}.sha256"
SIG_FILE="${META_DIR}/${META_FILE%.json}.sig"

if [[ ! -f "$SHA_FILE" ]]; then
  echo "FAIL: missing sha file: $SHA_FILE"
  exit 1
fi
if [[ ! -f "$SIG_FILE" ]]; then
  echo "FAIL: missing signature file: $SIG_FILE"
  exit 1
fi

CANONICAL_TMP="$(mktemp)"

# 1) Canonicalize (removes derived fields)
jq -c -S -f "$FILTER_PATH" "$META_PATH" > "$CANONICAL_TMP"

# 2) Recompute digest
if command -v sha256sum >/dev/null 2>&1; then
  DIGEST_COMPUTED="$(sha256sum "$CANONICAL_TMP" | awk '{print $1}')"
else
  DIGEST_COMPUTED="$(shasum -a 256 "$CANONICAL_TMP" | awk '{print $1}')"
fi
rm -f "$CANONICAL_TMP"

DIGEST_EXPECTED="$(cat "$SHA_FILE" | tr -d '[:space:]')"

# 3) Compare digest file vs computed
if [[ "$DIGEST_COMPUTED" != "$DIGEST_EXPECTED" ]]; then
  echo "FAIL: digest mismatch"
  echo "  expected(sha file): $DIGEST_EXPECTED"
  echo "  computed         : $DIGEST_COMPUTED"
  exit 1
fi

# 4) Verify signature over digest file
if ! minisign -V -p "$PUBKEY_PATH" -m "$SHA_FILE" -x "$SIG_FILE" >/dev/null 2>&1; then
  echo "FAIL: signature invalid"
  exit 1
fi

# 5) Cross-check meta.json integrity.content_digest matches
META_DIGEST_FIELD="$(jq -r '.integrity.content_digest // empty' "$META_PATH")"
if [[ "$META_DIGEST_FIELD" != "sha256:${DIGEST_COMPUTED}" ]]; then
  echo "FAIL: meta integrity.content_digest mismatch"
  echo "  meta field : $META_DIGEST_FIELD"
  echo "  computed   : sha256:${DIGEST_COMPUTED}"
  exit 1
fi

echo "PASS: meta verified"
exit 0
