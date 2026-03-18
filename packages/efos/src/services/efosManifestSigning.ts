/**
 * EFOS Manifest Signing — Ed25519 Cryptographic Attestation
 *
 * Provides Ed25519 signing and verification for finalized print manifests:
 *
 *   signManifestHash()          → sign a 64-char hex manifest hash
 *   verifyManifestHash()        → verify signature against pubkey
 *   persistManifestSignature()  → store signature metadata on manifest row
 *   ensureSigningPubkey()       → register public key (idempotent)
 *   getSigningConfig()          → read env-based signing config (terminal fault if missing)
 *
 * Contract:
 *   - sign_bytes = raw 32-byte SHA-256 digest (Buffer.from(hex, 'hex'))
 *   - Ed25519 via crypto.sign(null, data, key) — null = use key's algorithm
 *   - Signature stored as base64 string
 *   - Public key stored in efos_signing_pubkeys for key rotation
 *   - Private key is env-only, never touches DB
 */

import crypto from 'node:crypto';
import type { Database } from 'better-sqlite3';
import { nowIso } from './efosUtil.js';

// ── Types ───────────────────────────────────────────────────────

export interface SignResult {
  signature_b64: string;
  alg: 'Ed25519';
}

export interface SigningConfig {
  privateKeyPem: string;
  pubkeyId: string;
}

export interface PersistSignatureArgs {
  manifest_id: string;
  manifest_hash: string;
  signature_b64: string;
  alg: string;
  pubkey_id: string;
}

// ── SQL ─────────────────────────────────────────────────────────

const SQL_PERSIST_SIGNATURE = `
  UPDATE efos_print_manifests
  SET manifest_hash = ?,
      manifest_sig_alg = ?,
      manifest_signature_b64 = ?,
      manifest_pubkey_id = ?,
      manifest_signed_at = ?,
      updated_at = ?
  WHERE manifest_id = ?
`;

const SQL_ENSURE_PUBKEY = `
  INSERT OR IGNORE INTO efos_signing_pubkeys (pubkey_id, pubkey_pem, created_at)
  VALUES (?, ?, ?)
`;

// ── Public API ──────────────────────────────────────────────────

/**
 * Sign a manifest hash with Ed25519.
 *
 * @param manifestHashHex — 64-char lowercase hex SHA-256 of manifest_json
 * @param privateKeyPem   — Ed25519 private key in PEM format
 * @returns { signature_b64, alg }
 */
export function signManifestHash(
  manifestHashHex: string,
  privateKeyPem: string,
): SignResult {
  const hashBytes = Buffer.from(manifestHashHex, 'hex');
  const signature = crypto.sign(null, hashBytes, privateKeyPem);
  return {
    signature_b64: signature.toString('base64'),
    alg: 'Ed25519',
  };
}

/**
 * Verify an Ed25519 signature against a manifest hash and public key.
 *
 * @param manifestHashHex — 64-char hex hash
 * @param signatureB64    — base64-encoded Ed25519 signature
 * @param pubkeyPem       — Ed25519 public key in PEM format
 * @returns true if signature is valid
 */
export function verifyManifestHash(
  manifestHashHex: string,
  signatureB64: string,
  pubkeyPem: string,
): boolean {
  const hashBytes = Buffer.from(manifestHashHex, 'hex');
  const sigBytes = Buffer.from(signatureB64, 'base64');
  return crypto.verify(null, hashBytes, pubkeyPem, sigBytes);
}

/**
 * Persist signature metadata on a manifest row.
 *
 * Called AFTER finalizeManifest() — signature stays outside manifest_json.
 */
export function persistManifestSignature(
  db: Database,
  args: PersistSignatureArgs,
): void {
  const now = nowIso();
  db.prepare(SQL_PERSIST_SIGNATURE).run(
    args.manifest_hash,
    args.alg,
    args.signature_b64,
    args.pubkey_id,
    now,
    now,
    args.manifest_id,
  );
}

/**
 * Register a public key in the signing registry (idempotent).
 *
 * Uses INSERT OR IGNORE — safe to call on every startup.
 */
export function ensureSigningPubkey(
  db: Database,
  pubkeyId: string,
  pubkeyPem: string,
): void {
  const now = nowIso();
  db.prepare(SQL_ENSURE_PUBKEY).run(pubkeyId, pubkeyPem, now);
}

/**
 * Read signing configuration from environment variables.
 *
 * Terminal config fault: throws if either env var is missing.
 * Caller (worker) must handle the error.
 *
 * Env vars:
 *   EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM — Ed25519 private key (PEM)
 *   EFOS_MANIFEST_SIGNING_PUBKEY_ID       — pubkey registry identifier
 */
export function getSigningConfig(): SigningConfig {
  const privateKeyPem = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
  const pubkeyId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;

  if (!privateKeyPem) {
    throw new Error(
      'EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM is not set — terminal config fault',
    );
  }
  if (!pubkeyId) {
    throw new Error(
      'EFOS_MANIFEST_SIGNING_PUBKEY_ID is not set — terminal config fault',
    );
  }

  return { privateKeyPem, pubkeyId };
}
