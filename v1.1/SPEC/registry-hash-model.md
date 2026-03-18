# ARC Registry Hash Model (v1.1)
Version: v1.1
Status: Canonical
Effective: 2026-01-30

## Purpose
Defines the canonical hashing and signature model for ARC conformance registries, enabling deterministic, machine-verifiable, and portable trust.

## 1. DOC_C14N (Document Canonical Bytes)
Canonical JSON of the whole registry excluding the integrity envelope.
- jq: `del(.integrity)`
- Hash: `integrity.document_sha256 = sha256(DOC_C14N)`
- Meaning: “This exact registry document (excluding integrity wrapper)”

## 2. ASSERT_C14N (Assertion Canonical Bytes)
Canonical JSON of only the trust-critical claims:
- schema_version
- registry_id
- spec_ref
- specs[]
- entries[]
- jq:
```jq
{
  schema_version: .schema_version,
  registry_id: .registry_id,
  spec_ref: .spec_ref,
  specs: .specs,
  entries: .entries
}
```
- Hash: `integrity.assertions_sha256 = sha256(ASSERT_C14N)`
- Meaning: “These conformance claims/spec pointers are exactly what got signed.”

## 3. Signature Scope
- Sign `assertions_sha256` (not document_sha256)
- Signature block:
```json
{
  "scope": "integrity.assertions_sha256",
  "alg": "ed25519-openssh",
  "signer": { "key_id": "...", "public_key": "..." },
  "signature": "..."
}
```

## 4. Deterministic Verification
A verifier:
1. Builds DOC_C14N, compares to document_sha256
2. Builds ASSERT_C14N, compares to assertions_sha256
3. Verifies signature over assertions_sha256

## 5. Rationale
- Allows harmless metadata edits without invalidating signatures
- Locks trust-critical claims/specs/entries
- Enables portable, CI-friendly, and public reproducibility

## 6. Change Control
- This spec is immutable once published. New versions require a new directory and hash.
