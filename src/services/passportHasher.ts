/**
 * Passport Hasher
 *
 * Pure hashing and signature-verification utilities for Provenance Passport v1.
 * No DB dependency — can be used in tests, routes, and services alike.
 *
 * Non-negotiable deterministic contract:
 *   1. unsigned_passport = { ...passport, signatures: [] }
 *   2. payload_hash = sha256(JCS(unsigned_passport))  ← what signer signs
 *   3. sig = Sign(payload_hash_bytes)
 *   4. full_passport = unsigned_passport + [{ kid, alg, signed_at, payload_hash, sig }]
 *   5. passport_hash = sha256(JCS(full_passport))     ← stored in passport_versions
 *
 * JCS = RFC 8785 JSON Canonicalization Scheme (json-canonicalize package).
 */

import { createHash, createVerify } from 'crypto';
import { canonicalize } from 'json-canonicalize';
import type { PassportV1, SignatureRecordV1, Sha256Hex } from '../contracts/passportV1.js';

// ── Canonicalization ─────────────────────────────────────────────────────────

/**
 * Produce a deterministic UTF-8 string representation of any JSON-serialisable
 * value using RFC 8785 JSON Canonicalization Scheme (JCS).
 * Stable key ordering, no whitespace, no line breaks.
 */
export function jcs(obj: unknown): string {
  return canonicalize(obj as object) as string;
}

// ── SHA-256 ──────────────────────────────────────────────────────────────────

/**
 * Compute SHA-256 of a string or Buffer, returning lowercase hex.
 */
export function sha256Hex(input: string | Buffer): Sha256Hex {
  const h = createHash('sha256');
  if (typeof input === 'string') {
    h.update(input, 'utf8');
  } else {
    h.update(input);
  }
  return h.digest('hex') as Sha256Hex;
}

// ── Passport-Specific Hashes ─────────────────────────────────────────────────

/**
 * Compute the payload hash that signers sign.
 *   payload_hash = sha256(JCS({ ...passport, signatures: [] }))
 *
 * The unsigned passport is the full passport with signatures cleared.
 */
export function computePayloadHash(passport: PassportV1): Sha256Hex {
  const unsigned: PassportV1 = { ...passport, signatures: [] };
  return sha256Hex(jcs(unsigned));
}

/**
 * Compute the passport hash stored in passport_versions.
 *   passport_hash = sha256(JCS(full_passport))
 *
 * Call this AFTER attaching the signatures array to the passport.
 */
export function computePassportHash(fullPassport: PassportV1): Sha256Hex {
  return sha256Hex(jcs(fullPassport));
}

/**
 * Compute sha256(JCS(obj)) for any JSON-serialisable object.
 * Used for policy_hash, evidence_hash, rights_now_hash, etc.
 */
export function computeObjectHash(obj: unknown): Sha256Hex {
  return sha256Hex(jcs(obj));
}

// ── Signature Verification ────────────────────────────────────────────────────

/**
 * Verify a single SignatureRecordV1 against the passport.
 *
 * Verification steps:
 *   1. Re-derive payload_hash from the unsigned passport
 *   2. Compare against sig.payload_hash (tamper check)
 *   3. Verify sig.sig (base64url) over sha256(payload_hash_hex) bytes
 *      using the provided public key
 *
 * Returns true only if both checks pass.
 *
 * @param passport    The full passport (with signatures array present)
 * @param sig         The specific signature record to verify
 * @param publicKeyB64 The raw base64url-encoded public key for the signing algorithm
 */
export function verifyPassportSignature(
  passport: PassportV1,
  sig: SignatureRecordV1,
  publicKeyB64: string,
): boolean {
  try {
    // Step 1: re-derive payload hash
    const recomputedPayloadHash = computePayloadHash(passport);

    // Step 2: tamper check — stored payload_hash must match re-derived one
    if (recomputedPayloadHash !== sig.payload_hash) {
      return false;
    }

    // Step 3: verify the signature over the payload_hash bytes
    // We sign payload_hash (hex string encoded as UTF-8)
    const sigBytes = Buffer.from(sig.sig, 'base64url');
    const msgBytes = Buffer.from(recomputedPayloadHash, 'utf8');

    const keyType = algToKeyType(sig.alg);
    const verifier = createVerify(keyType);
    verifier.update(msgBytes);

    const pubKeyPem = base64UrlToPem(publicKeyB64, sig.alg);
    return verifier.verify(pubKeyPem, sigBytes);
  } catch {
    return false;
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function algToKeyType(alg: string): string {
  switch (alg) {
    case 'ed25519':   return 'ed25519';
    case 'secp256k1': return 'EC';
    case 'p256':      return 'EC';
    default:          return 'ed25519';
  }
}

/**
 * Convert a raw base64url-encoded public key to PEM format.
 * This is a best-effort helper; for ed25519 raw 32-byte keys Node expects
 * DER-wrapped keys — we accept the base64url as-is if it's already a PEM,
 * otherwise wrap it. Full key-format negotiation is deferred to signer_keys.
 */
function base64UrlToPem(base64Url: string, alg: string): string {
  // If caller already provides PEM (starts with -----), return as-is
  if (base64Url.startsWith('-----')) return base64Url;

  // Convert base64url → base64 standard
  const b64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);

  const keyType = alg === 'ed25519'
    ? 'PUBLIC KEY'
    : 'EC PUBLIC KEY';

  return `-----BEGIN ${keyType}-----\n${padded}\n-----END ${keyType}-----\n`;
}
