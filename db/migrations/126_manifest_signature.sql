-- Migration 126: Cryptographic Manifest Attestation
-- Adds Ed25519 signature columns to efos_print_manifests
-- and creates efos_signing_pubkeys registry for key rotation.

-- Signature columns on manifests
ALTER TABLE efos_print_manifests ADD COLUMN manifest_hash TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN manifest_sig_alg TEXT DEFAULT 'Ed25519';
ALTER TABLE efos_print_manifests ADD COLUMN manifest_signature_b64 TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN manifest_pubkey_id TEXT;
ALTER TABLE efos_print_manifests ADD COLUMN manifest_signed_at TEXT;

-- Public key registry (enables key rotation without redeployment)
CREATE TABLE IF NOT EXISTS efos_signing_pubkeys (
  pubkey_id   TEXT PRIMARY KEY,
  pubkey_pem  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);

-- Indexes for audit and lookup
CREATE INDEX IF NOT EXISTS idx_epm_manifest_hash ON efos_print_manifests(manifest_hash);
CREATE INDEX IF NOT EXISTS idx_epm_pubkey_id ON efos_print_manifests(manifest_pubkey_id);
