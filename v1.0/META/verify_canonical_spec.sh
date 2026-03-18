#!/usr/bin/env bash
set -euo pipefail

TAG="arc-trust-v1.0"
PATH_IN_REPO="arc-trust/v1.0/SPEC/ARC_TRUST_SPEC_v1.0.md"
EXPECTED="8961234e830e86265325d5b97a48358e9969df1e0c864fd5f2f4578dac6468a3"

ACTUAL="$(git show "${TAG}:${PATH_IN_REPO}" | shasum -a 256 | awk '{print $1}')"

echo "[arc-trust] tag=${TAG}"
echo "[arc-trust] path=${PATH_IN_REPO}"
echo "[arc-trust] expected_sha256=${EXPECTED}"
echo "[arc-trust] actual_sha256=${ACTUAL}"

if [[ "${ACTUAL}" != "${EXPECTED}" ]]; then
  echo "[arc-trust] FAIL: canonical hash mismatch" >&2
  exit 1
fi

echo "[arc-trust] OK: canonical spec verified"
