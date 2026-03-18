/**
 * Provenance Digest Service
 *
 * Purpose: Generate canonical SHA-256 hashes for on-chain anchoring
 * Ties to ARC-META canonical metadata and proof policy versions
 *
 * Key Concepts:
 * - Masterwork hash = SHA-256 of stable JSON payload
 * - Proof policy hash = SHA-256 of policy document version
 * - Canonical payload includes:
 *   - Capture fingerprint(s) (perceptual hash, etc.)
 *   - Canonical ARC-META identifiers
 *   - Lab certification fields
 *   - Proof policy version
 */

import crypto from 'crypto';

// =============================================================================
// TYPES
// =============================================================================

interface CanonicalPayload {
  // Core identifiers
  master_id: string;
  title: string;
  artist_name: string;
  capture_date: string;

  // Fingerprints (from capture/lab)
  perceptual_hash?: string;
  colorprint_hash?: string;
  metadata_fingerprint?: string;

  // Certification
  cert_id?: string;
  cert_date?: string;
  cert_status?: string;

  // Proof policy
  proof_policy_version: string;
  proof_policy_hash?: string;

  // Edition info (if applicable)
  edition_code?: string;
  edition_cap?: number;
  edition_no?: number;
}

interface ProvenanceHashes {
  masterwork: {
    hex: string;
    bytes32: `0x${string}`;
  };
  proofPolicy: {
    hex: string;
    bytes32: `0x${string}`;
  };
}

// =============================================================================
// HASH UTILITIES
// =============================================================================

/**
 * Generate SHA-256 hash from string
 */
export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

/**
 * Convert hex string to bytes32 format (0x + 64 hex chars)
 */
export function hexToBytes32(hex: string): `0x${string}` {
  const clean = hex.replace(/^0x/, '');
  if (clean.length !== 64) {
    throw new Error(`Invalid hex length: ${clean.length} (expected 64)`);
  }
  return `0x${clean}`;
}

// =============================================================================
// CANONICAL PAYLOAD GENERATION
// =============================================================================

/**
 * Create stable JSON string from canonical payload
 * Uses sorted keys to ensure consistent hashing
 */
export function canonicalizePayload(payload: CanonicalPayload): string {
  // Sort keys alphabetically for deterministic stringification
  const sorted = Object.keys(payload)
    .sort()
    .reduce(
      (acc, key) => {
        acc[key] = payload[key as keyof CanonicalPayload];
        return acc;
      },
      {} as Record<string, any>,
    );

  // Remove undefined values
  Object.keys(sorted).forEach((key) => {
    if (sorted[key] === undefined) {
      delete sorted[key];
    }
  });

  return JSON.stringify(sorted);
}

/**
 * Generate masterwork hash from canonical payload
 */
export function masterworkDigest(payload: CanonicalPayload): {
  hex: string;
  bytes32: `0x${string}`;
  canonical: string;
} {
  const canonical = canonicalizePayload(payload);
  const hex = sha256Hex(canonical);
  const bytes32 = hexToBytes32(hex);

  return { hex, bytes32, canonical };
}

/**
 * Generate proof policy hash from policy document
 */
export function proofPolicyDigest(policyDocument: string): {
  hex: string;
  bytes32: `0x${string}`;
} {
  const hex = sha256Hex(policyDocument);
  const bytes32 = hexToBytes32(hex);

  return { hex, bytes32 };
}

/**
 * Generate both masterwork and proof policy hashes
 */
export function generateProvenanceHashes(payload: CanonicalPayload, policyDocument: string): ProvenanceHashes {
  const masterwork = masterworkDigest(payload);
  const proofPolicy = proofPolicyDigest(policyDocument);

  return {
    masterwork: {
      hex: masterwork.hex,
      bytes32: masterwork.bytes32,
    },
    proofPolicy: {
      hex: proofPolicy.hex,
      bytes32: proofPolicy.bytes32,
    },
  };
}

// =============================================================================
// VALIDATION
// =============================================================================

/**
 * Verify that a canonical payload matches a known hash
 */
export function verifyMasterworkHash(payload: CanonicalPayload, expectedHash: string): boolean {
  const computed = masterworkDigest(payload);
  return computed.hex === expectedHash.replace(/^0x/, '');
}

/**
 * Verify that a proof policy document matches a known hash
 */
export function verifyProofPolicyHash(policyDocument: string, expectedHash: string): boolean {
  const computed = proofPolicyDigest(policyDocument);
  return computed.hex === expectedHash.replace(/^0x/, '');
}

// =============================================================================
// EXAMPLE USAGE
// =============================================================================

/**
 * Example: Generate provenance hashes for a masterwork
 */
export function exampleUsage() {
  const payload: CanonicalPayload = {
    master_id: 'master_abc123',
    title: 'Ethereal Dawn',
    artist_name: 'Morgan Chen',
    capture_date: '2024-02-07',
    perceptual_hash: 'ph_abc123def456',
    colorprint_hash: 'cp_789xyz',
    cert_id: 'cert_001',
    cert_date: '2024-02-07',
    cert_status: 'certified',
    proof_policy_version: 'v1.0.0',
    edition_code: 'LE',
    edition_cap: 100,
    edition_no: 42,
  };

  const policyDocument = JSON.stringify({
    version: 'v1.0.0',
    rules: ['perceptual_hash', 'colorprint_hash', 'metadata_fingerprint'],
    threshold: 'strict',
  });

  const hashes = generateProvenanceHashes(payload, policyDocument);

  return hashes;
}
