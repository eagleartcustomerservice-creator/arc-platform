# Public Keys

This directory holds public keys used to verify ARC-Core provenance signatures.

## Adding Your Key

1. Export your GPG public key in armored ASCII format:
   ```bash
   gpg --armor --export marshall@efagroup.co > keys/marshall-cott-publickey.asc
   ```

2. Get your fingerprint:
   ```bash
   gpg --fingerprint marshall@efagroup.co
   # Output: ABCD 1234 ... (40 hex chars without spaces)
   ```

3. Commit the `.asc` file (`.gitignore` has an exception for `keys/*.asc`).

4. Update the fingerprint in `AUTHORS.md` and `PROVENANCE.md`.

5. Configure CI (GitHub repo settings):
   - **Secret** `PROVENANCE_PUBKEY`: paste the full contents of `keys/marshall-cott-publickey.asc`
   - **Variable** `PROVENANCE_FINGERPRINT`: paste the 40-char hex fingerprint (no spaces)

## Verifying Signatures

```bash
# Import the public key
gpg --import keys/marshall-cott-publickey.asc

# Verify the provenance manifest signature
gpg --verify arc-core.provenance.json.sig arc-core.provenance.json

# Verify a release tag
git tag -v v1.0.0

# Verify the commit a tag points to
TARGET=$(git rev-list -n 1 v1.0.0)
git verify-commit "$TARGET"
```

## How CI Cross-Checks Key Identity

The provenance pipeline verifies key identity at two independent levels:

1. **In-repo key vs secret**: fingerprint of `keys/marshall-cott-publickey.asc` must match
   the fingerprint of `PROVENANCE_PUBKEY` secret — detects secret swap
2. **Secret vs pinned fingerprint**: imported key fingerprint must match `PROVENANCE_FINGERPRINT`
   repo variable — detects both secret swap and in-repo key replacement

An attacker would need to modify the committed key file, the secret, AND the repo variable
simultaneously — all of which leave independent audit trails.

## Key Policy

- Keys must be generated on a hardware token (YubiKey) or OS secure enclave
- Passphrase is required and must never be stored in plaintext
- Revocation certificate must be generated at key creation and stored offline
- Key rotation: annually or immediately on suspected compromise
- On rotation: update this file, `PROVENANCE_PUBKEY` secret, and `PROVENANCE_FINGERPRINT` variable
