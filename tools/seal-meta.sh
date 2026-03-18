#!/usr/bin/env bash
set -euo pipefail

META_PATH="${1:-}"
KEY_PATH="${2:-}"

if [[ -z "$META_PATH" || -z "$KEY_PATH" ]]; then
  echo "Usage: $0 path/to/arc-meta.json path/to/privatekey.minisign"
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

CANONICAL_TMP="$(mktemp)"
SHA_FILE="${META_DIR}/${META_FILE%.json}.sha256"
SIG_FILE="${META_DIR}/${META_FILE%.json}.sig"

# 1) Canonicalize
jq -c -S -f "$FILTER_PATH" "$META_PATH" > "$CANONICAL_TMP"

# 2) Digest
if command -v sha256sum >/dev/null 2>&1; then
  DIGEST_HEX="$(sha256sum "$CANONICAL_TMP" | awk '{print $1}')"
else
  DIGEST_HEX="$(shasum -a 256 "$CANONICAL_TMP" | awk '{print $1}')"
fi

# 3) Write digest file (stable single-line)
echo "$DIGEST_HEX" > "$SHA_FILE"

# 4) Sign digest file
minisign -S -s "$KEY_PATH" -m "$SHA_FILE" -x "$SIG_FILE"

# 5) Inject digest + signing envelope into meta.json
# NOTE: We store digest as "sha256:<hex>" to match the schema pattern.
NOW="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

UPDATED_TMP="$(mktemp)"
jq --arg d "sha256:${DIGEST_HEX}" --arg now "$NOW" '
  .integrity.digest_alg = "sha256"
  | .integrity.content_digest = $d
  | .integrity.signing.signed = true
  | .integrity.signing.key_id = (.integrity.signing.key_id // "arc-root-2026")
  | .integrity.signing.sig_alg = (.integrity.signing.sig_alg // "minisign")
  | .integrity.signing.signed_at = $now
' "$META_PATH" > "$UPDATED_TMP"

mv "$UPDATED_TMP" "$META_PATH"
rm -f "$CANONICAL_TMP"

echo "SEALED"
echo "  meta     : $META_PATH"
echo "  sha256   : $SHA_FILE"
echo "  sig      : $SIG_FILE"
