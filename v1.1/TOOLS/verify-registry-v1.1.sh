#!/usr/bin/env bash
set -euo pipefail

# ARC Trust: Registry Verifier v1.1
# Deterministic PASS/FAIL for strangers on fresh machines

REGISTRY_JSON="${REGISTRY_JSON:-arc-trust/v1.1/CONFORMANCE/conformance_registry.json}"
ALLOWED_SIGNERS="${ALLOWED_SIGNERS:-arc-trust/v1.1/CONFORMANCE/allowed_signers}"
NAMESPACE="${NAMESPACE:-arc-trust}"
SIGNER_ID="${SIGNER_ID:-signer}"
SIG_FILE="${SIG_FILE:-arc-trust/v1.1/CONFORMANCE/conformance_registry.assertions_sha256.txt.sig}"
TMPDIR="${TMPDIR:-/tmp}"
DOC_C14N_FILE="$TMPDIR/arc-registry.doc_c14n.json"
ASSERT_C14N_FILE="$TMPDIR/arc-registry.assert_c14n.json"
PAYLOAD_TXT="$TMPDIR/arc-registry.assertions_payload.txt"

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

need() {
  command -v "$1" >/dev/null 2>&1 || fail "missing required command: $1"
}

need jq
need shasum
need ssh-keygen

[[ -f "$REGISTRY_JSON" ]] || fail "registry json not found: $REGISTRY_JSON"
[[ -f "$ALLOWED_SIGNERS" ]] || fail "allowed_signers not found: $ALLOWED_SIGNERS"
[[ -f "$SIG_FILE" ]] || fail "signature not found: $SIG_FILE"

# Step 1: DOC_C14N (document hash)
jq -S 'del(.integrity)' "$REGISTRY_JSON" > "$DOC_C14N_FILE"
DOC_SHA_CALC=$(shasum -a 256 "$DOC_C14N_FILE" | awk '{print $1}')
DOC_SHA_FILE=$(jq -r '.integrity.document_sha256 // empty' "$REGISTRY_JSON")
[[ -n "$DOC_SHA_FILE" ]] || fail "integrity.document_sha256 missing in registry"
if [[ "$DOC_SHA_CALC" != "$DOC_SHA_FILE" ]]; then
  fail "document_sha256 mismatch: calc=$DOC_SHA_CALC file=$DOC_SHA_FILE"
fi

# Step 2: ASSERT_C14N (assertions hash)
jq -S '{schema_version: .schema_version, registry_id: .registry_id, spec_ref: .spec_ref, specs: .specs, entries: .entries}' "$REGISTRY_JSON" > "$ASSERT_C14N_FILE"
ASSERT_SHA_CALC=$(shasum -a 256 "$ASSERT_C14N_FILE" | awk '{print $1}')
ASSERT_SHA_FILE=$(jq -r '.integrity.assertions_sha256 // empty' "$REGISTRY_JSON")
[[ -n "$ASSERT_SHA_FILE" ]] || fail "integrity.assertions_sha256 missing in registry"
if [[ "$ASSERT_SHA_CALC" != "$ASSERT_SHA_FILE" ]]; then
  fail "assertions_sha256 mismatch: calc=$ASSERT_SHA_CALC file=$ASSERT_SHA_FILE"
fi

# Step 3: Verify signature over assertions_sha256
printf "%s" "$ASSERT_SHA_FILE" > "$PAYLOAD_TXT"
ssh-keygen -Y verify \
  -f "$ALLOWED_SIGNERS" \
  -I "$SIGNER_ID" \
  -n "$NAMESPACE" \
  -s "$SIG_FILE" \
  < "$PAYLOAD_TXT" >/dev/null || fail "signature verification failed"

echo "PASS: registry integrity + signature verified"
echo "registry:        $REGISTRY_JSON"
echo "document_sha256: $DOC_SHA_FILE"
echo "assertions_sha256: $ASSERT_SHA_FILE"
exit 0
