#!/usr/bin/env bash
set -euo pipefail

REGISTRY_JSON="${1:-arc-trust/v1.1/CONFORMANCE/conformance_registry.json}"
SIGNING_KEY="${2:-$HOME/.ssh/arc-ed25519-main-2026}"
SIGNER_ID="${3:-signer}"
NAMESPACE="${4:-arc-trust}"

need() { command -v "$1" >/dev/null 2>&1 || { echo "FAIL:missing:$1" >&2; exit 2; }; }
need jq
need shasum
need ssh-keygen
need base64

if [[ ! -f "$REGISTRY_JSON" ]]; then
  echo "FAIL:missing:registry:$REGISTRY_JSON" >&2
  exit 2
fi

TMPDIR="$(mktemp -d)"
trap 'rm -rf "$TMPDIR"' EXIT

DOC_C14N="$TMPDIR/registry.doc.c14n.json"
ASSERT_C14N="$TMPDIR/registry.assert.c14n.json"
DOC_SHA="$TMPDIR/document.sha256.txt"
ASSERT_SHA="$TMPDIR/assertions.sha256.txt"
SIG_BLOB="$TMPDIR/assertions.sig"
SIG_B64="$TMPDIR/assertions.sig.b64"

# 1) DOC_C14N: whole doc minus integrity
jq -S 'del(.integrity)' "$REGISTRY_JSON" > "$DOC_C14N"
DOC_HASH="$(shasum -a 256 "$DOC_C14N" | awk "{print \$1}")"

# 2) ASSERT_C14N: only trust-critical claims (what we sign)
jq -S '{
  schema_version: .schema_version,
  registry_id: .registry_id,
  spec_ref: .spec_ref,
  specs: .specs,
  entries: .entries
}' "$REGISTRY_JSON" > "$ASSERT_C14N"
ASSERT_HASH="$(shasum -a 256 "$ASSERT_C14N" | awk "{print \$1}")"

printf "%s" "$DOC_HASH" > "$DOC_SHA"
printf "%s" "$ASSERT_HASH" > "$ASSERT_SHA"

# 3) Sign assertions hash (NOT the document hash)
ssh-keygen -Y sign \
  -f "$SIGNING_KEY" \
  -n "$NAMESPACE" \
  < "$ASSERT_SHA" > "$SIG_BLOB"

base64 < "$SIG_BLOB" > "$SIG_B64"
SIGNED_AT="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
SIG_ID="sig-$(date -u +"%Y%m%d-%H%M%S")"

# 4) Emit a patched registry (to stdout) with v1.1 integrity fields populated.
jq -S --arg doc "sha256:$DOC_HASH" \
      --arg asrt "sha256:$ASSERT_HASH" \
      --arg sig_id "$SIG_ID" \
      --arg alg "ed25519-openssh" \
      --arg scope "integrity.assertions_sha256" \
      --arg signer_id "$SIGNER_ID" \
      --arg ns "$NAMESPACE" \
      --arg signed_at "$SIGNED_AT" \
      --arg sig_b64 "$(cat "$SIG_B64")" \
'
.integrity.document_sha256 = $doc
| .integrity.assertions_sha256 = $asrt
| .integrity.signatures = (
    (.integrity.signatures // [])
    + [{
        sig_id: $sig_id,
        alg: $alg,
        scope: $scope,
        signer: {
          key_id: null,
          signer_id: $signer_id,
          namespace: $ns
        },
        signature: $sig_b64,
        signature_format: "openssh-ssh-keygen-Y-sign-base64",
        signed_at: $signed_at
      }]
  )
' "$REGISTRY_JSON"
#!/usr/bin/env bash
set -euo pipefail

# ARC Trust: Registry Sealer v1.1
# Canonicalize -> Hash (doc, assertions) -> Patch -> Sign -> Verify

REGISTRY_JSON="${REGISTRY_JSON:-arc-trust/v1.1/CONFORMANCE/conformance_registry.json}"
ALLOWED_SIGNERS="${ALLOWED_SIGNERS:-arc-trust/v1.1/CONFORMANCE/allowed_signers}"
NAMESPACE="${NAMESPACE:-arc-trust}"
SIGNER_ID="${SIGNER_ID:-signer}"
SIGNING_KEY="${SIGNING_KEY:-}"
TMPDIR="${TMPDIR:-/tmp}"
DOC_C14N_FILE="$TMPDIR/arc-registry.doc_c14n.json"
ASSERT_C14N_FILE="$TMPDIR/arc-registry.assert_c14n.json"
PATCHED_FILE="$TMPDIR/conformance_registry.patched.json"
PAYLOAD_TXT="${PAYLOAD_TXT:-arc-trust/v1.1/CONFORMANCE/conformance_registry.assertions_sha256.txt}"
PAYLOAD_SIG="${PAYLOAD_SIG:-${PAYLOAD_TXT}.sig}"

require() {
  command -v "$1" >/dev/null 2>&1 || {
    echo "ERROR: missing required command: $1" >&2
    exit 1
  }
}

require jq
require shasum
require ssh-keygen

if [[ ! -f "$REGISTRY_JSON" ]]; then
  echo "ERROR: registry json not found: $REGISTRY_JSON" >&2
  exit 1
fi

# Step 1: DOC_C14N (document hash)
jq -S 'del(.integrity)' "$REGISTRY_JSON" > "$DOC_C14N_FILE"
DOC_SHA=$(shasum -a 256 "$DOC_C14N_FILE" | awk '{print $1}')

# Step 2: ASSERT_C14N (assertions hash)
jq -S '{schema_version: .schema_version, registry_id: .registry_id, spec_ref: .spec_ref, specs: .specs, entries: .entries}' "$REGISTRY_JSON" > "$ASSERT_C14N_FILE"
ASSERT_SHA=$(shasum -a 256 "$ASSERT_C14N_FILE" | awk '{print $1}')

# Step 3: Patch both hashes into registry
jq --arg docsha "$DOC_SHA" --arg assha "$ASSERT_SHA" '.integrity.document_sha256=$docsha | .integrity.assertions_sha256=$assha' "$REGISTRY_JSON" > "$PATCHED_FILE"
mv "$PATCHED_FILE" "$REGISTRY_JSON"

# Step 4: Prepare signing payload (assertions_sha256, no newline)
printf "%s" "$ASSERT_SHA" > "$PAYLOAD_TXT"

# Step 5: Sign + verify (optional)
SIGNED="no"
VERIFIED="no"
if [[ -n "$SIGNING_KEY" ]]; then
  if [[ ! -f "$SIGNING_KEY" ]]; then
    echo "ERROR: signing key not found: $SIGNING_KEY" >&2
    exit 1
  fi
  ssh-keygen -Y sign -f "$SIGNING_KEY" -n "$NAMESPACE" "$PAYLOAD_TXT" >/dev/null
  SIGNED="yes"
  if [[ ! -f "$ALLOWED_SIGNERS" ]]; then
    echo "ERROR: allowed_signers not found: $ALLOWED_SIGNERS" >&2
    exit 1
  fi
  ssh-keygen -Y verify \
    -f "$ALLOWED_SIGNERS" \
    -I "$SIGNER_ID" \
    -n "$NAMESPACE" \
    -s "$PAYLOAD_SIG" \
    < "$PAYLOAD_TXT" >/dev/null
  VERIFIED="yes"
fi

# Output summary
echo "=== ARC TRUST REGISTRY SEALED v1.1 ==="
echo "registry:        $REGISTRY_JSON"
echo "doc_c14n:        $DOC_C14N_FILE"
echo "assert_c14n:     $ASSERT_C14N_FILE"
echo "document_sha256: $DOC_SHA"
echo "assertions_sha256: $ASSERT_SHA"
echo "payload:         $PAYLOAD_TXT"
echo "signature:       $PAYLOAD_SIG"
echo "signed:          $SIGNED"
echo "verified:        $VERIFIED"
echo ""
echo "integrity block:"
jq '.integrity' "$REGISTRY_JSON"
