# Provenance & Authorship Verification

This document describes how to generate, verify, and audit the cryptographic provenance
chain for ARC-Core. This system exists to make any false authorship claim non-credible.

## Overview

Every release produces a signed provenance manifest (`arc-core.provenance.json`) containing:
- Repository identity and canonical origin
- Git commit and tree hashes
- SHA-256 hashes of all source files
- Author identity (PGP fingerprint / signing key ID)
- ISO 8601 timestamp
- Manifest schema version for forward compatibility

## Generating a Manifest

```bash
# Generate manifest only
npm run provenance:gen

# Generate manifest + build (for releases)
npm run build:with-provenance
```

The generator produces `arc-core.provenance.json` in the repository root and copies it
into `dist-app/` if that directory exists.

## Signing

The generator supports pluggable signing via `PROVENANCE_SIGN_CMD`:

```bash
# GPG detached signature
PROVENANCE_SIGN_CMD="gpg --armor --output arc-core.provenance.json.sig \
  --detach-sign arc-core.provenance.json" npm run provenance:gen

# Sigstore / cosign
PROVENANCE_SIGN_CMD="cosign sign-blob --output-signature arc-core.provenance.json.sig \
  --output-certificate arc-core.provenance.json.cert \
  arc-core.provenance.json" npm run provenance:gen
```

## Verification

### Verify GPG signature
```bash
gpg --import keys/marshall-cott-publickey.asc
gpg --verify arc-core.provenance.json.sig arc-core.provenance.json
```

### Verify manifest integrity
```bash
# Recompute file hashes and compare against manifest
node scripts/generate-provenance.mjs --verify
```

### Verify via runtime endpoint (admin only)
```
GET /__provenance
Authorization: Bearer <token with cap:ops.provenance.read>
```

Returns the manifest summary (with `buildEnv` redacted), signature status, and integrity digest.

## Releasing

Use the canonical release script for a repeatable, auditable process:

```bash
# Full release (build, sign, tag, push)
npm run release -- v1.2.0

# Dry run (build + verify only, no tag/push)
npm run release -- --dry-run v1.2.0
```

See `scripts/release.mjs` for details.

## Evidence Bundles

For dispute-ready archival, generate an evidence bundle:

```bash
npm run evidence:bundle
```

This collects the provenance manifest, signature, public key, git signature
verification output, and manifest verification into a single directory.

## Key Management

| Item | Requirement |
|------|------------|
| Signing key storage | Hardware token (YubiKey) or OS secure enclave |
| Passphrase | Required, never stored in plaintext |
| Revocation certificate | Generated at key creation, stored offline |
| Key rotation | Annually or immediately on suspected compromise |
| Key fingerprint | Recorded in AUTHORS.md, provenance manifests, and `PROVENANCE_FINGERPRINT` repo variable |
| Public key file | `keys/marshall-cott-publickey.asc` (armored ASCII, committed to repo) |
| CI secret | `PROVENANCE_PUBKEY` — full armored public key block |
| CI variable | `PROVENANCE_FINGERPRINT` — 40-char hex fingerprint for signer identity verification |

### Key Pinning (Two-Factor Verification)

The CI pipeline cross-checks key identity at two levels:
1. **In-repo key** (`keys/marshall-cott-publickey.asc`) fingerprint must match `PROVENANCE_PUBKEY` secret
2. **Repo variable** (`PROVENANCE_FINGERPRINT`) must match the imported key's fingerprint

This means swapping the secret alone is not sufficient to bypass verification — the attacker
would also need to modify the committed key file and the repo variable, both of which leave
an auditable trail.

## Author Identity

- **Name:** Marshall Cott
- **Email:** marshall@efagroup.co
- **PGP Public Key:** `keys/marshall-cott-publickey.asc` (will be populated when the key is generated)

## CI/CD Integration

The `.github/workflows/provenance-check.yml` workflow enforces:
1. `arc-core.provenance.json` must exist on tagged releases and main pushes
2. `PROVENANCE_PUBKEY` secret must be present on critical refs (main, tags) — missing = hard fail
3. In-repo key (`keys/marshall-cott-publickey.asc`) fingerprint must match `PROVENANCE_PUBKEY` secret
4. Signer fingerprint must match `PROVENANCE_FINGERPRINT` repo variable (blocks key swap in secrets)
5. Signed commit verification on pushes to main
6. Tag must be annotated (lightweight tags blocked)
7. Tag target commit must be signed (not just HEAD — the actual commit the tag resolves to)
8. Tag object must be signed
9. Provenance manifest `.sig` must exist and verify against pinned key on critical refs
10. Manifest schema version and required fields check
11. File hash spot-check (50 random files)

## What This Proves in a Dispute

| Evidence | What it establishes |
|----------|-------------------|
| Signed git history | Continuous chain of authorship from first commit |
| Signed release tags | Author controlled the signing key at release time |
| Timestamped provenance manifest | Code existed in this form by a specific date |
| Hardware-secured signing key | Key cannot be extracted even with physical access to device |
| Remote repository history | Independent corroboration (GitHub timestamps) |
| Evidence bundle | Complete, self-contained proof package for legal proceedings |
