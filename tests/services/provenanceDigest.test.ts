/**
 * P10: Provenance Digest Tests
 *
 * Verifies the SHA-256 hashing functions used for on-chain provenance anchoring.
 * Tests cover:
 * - sha256Hex generates correct hex hashes
 * - hexToBytes32 conversion and validation
 * - Canonical payload generation (deterministic JSON)
 * - Masterwork digest generation
 * - Proof policy digest generation
 * - Combined provenance hash generation
 * - Hash verification (masterwork + proof policy)
 * - Edge cases (empty strings, undefined fields, ordering)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sha256Hex,
  hexToBytes32,
  canonicalizePayload,
  masterworkDigest,
  proofPolicyDigest,
  generateProvenanceHashes,
  verifyMasterworkHash,
  verifyProofPolicyHash,
} from '../../dist-app/tokenization/provenanceDigest.js';

// ── sha256Hex ───────────────────────────────────────────────────

describe('P10: sha256Hex', () => {
  it('generates correct SHA-256 hash for known input', () => {
    // SHA-256 of "hello" is a well-known value
    const hash = sha256Hex('hello');
    assert.equal(hash, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
  });

  it('generates correct hash for empty string', () => {
    const hash = sha256Hex('');
    assert.equal(hash, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('generates 64-character hex string', () => {
    const hash = sha256Hex('test-payload');
    assert.equal(hash.length, 64);
    assert.match(hash, /^[0-9a-f]{64}$/);
  });

  it('is deterministic (same input → same output)', () => {
    const h1 = sha256Hex('deterministic');
    const h2 = sha256Hex('deterministic');
    assert.equal(h1, h2);
  });

  it('produces different hashes for different inputs', () => {
    const h1 = sha256Hex('payload-1');
    const h2 = sha256Hex('payload-2');
    assert.notEqual(h1, h2);
  });
});

// ── hexToBytes32 ────────────────────────────────────────────────

describe('P10: hexToBytes32', () => {
  it('converts 64-char hex to 0x-prefixed bytes32', () => {
    const hex = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
    const bytes32 = hexToBytes32(hex);
    assert.equal(bytes32, `0x${hex}`);
  });

  it('handles 0x-prefixed input', () => {
    const hex = '0x2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
    const bytes32 = hexToBytes32(hex);
    assert.ok(bytes32.startsWith('0x'));
    assert.equal(bytes32.length, 66); // 0x + 64 hex chars
  });

  it('throws for wrong length hex', () => {
    assert.throws(() => hexToBytes32('abc123'), /Invalid hex length/);
  });
});

// ── canonicalizePayload ─────────────────────────────────────────

describe('P10: canonicalizePayload', () => {
  it('sorts keys alphabetically', () => {
    const payload = {
      master_id: 'm1',
      title: 'Test',
      artist_name: 'Bob',
      capture_date: '2024-01-01',
      proof_policy_version: 'v1',
    };

    const canonical = canonicalizePayload(payload);
    const parsed = JSON.parse(canonical);
    const keys = Object.keys(parsed);

    assert.deepEqual(keys, [...keys].sort());
  });

  it('removes undefined values', () => {
    const payload = {
      master_id: 'm1',
      title: 'Test',
      artist_name: 'Bob',
      capture_date: '2024-01-01',
      proof_policy_version: 'v1',
      perceptual_hash: undefined,
      colorprint_hash: undefined,
    };

    const canonical = canonicalizePayload(payload);
    assert.ok(!canonical.includes('perceptual_hash'));
    assert.ok(!canonical.includes('colorprint_hash'));
  });

  it('produces deterministic output regardless of key insertion order', () => {
    const payload1 = {
      master_id: 'm1',
      title: 'Test',
      artist_name: 'Bob',
      capture_date: '2024-01-01',
      proof_policy_version: 'v1',
    };

    const payload2 = {
      proof_policy_version: 'v1',
      capture_date: '2024-01-01',
      artist_name: 'Bob',
      title: 'Test',
      master_id: 'm1',
    };

    assert.equal(canonicalizePayload(payload1), canonicalizePayload(payload2));
  });

  it('includes edition fields when present', () => {
    const payload = {
      master_id: 'm1',
      title: 'Edition Test',
      artist_name: 'Alice',
      capture_date: '2024-02-01',
      proof_policy_version: 'v1',
      edition_code: 'LE',
      edition_cap: 100,
      edition_no: 42,
    };

    const canonical = canonicalizePayload(payload);
    assert.ok(canonical.includes('"edition_cap":100'));
    assert.ok(canonical.includes('"edition_code":"LE"'));
    assert.ok(canonical.includes('"edition_no":42'));
  });
});

// ── masterworkDigest ────────────────────────────────────────────

describe('P10: masterworkDigest', () => {
  const testPayload = {
    master_id: 'master_abc123',
    title: 'Ethereal Dawn',
    artist_name: 'Morgan Chen',
    capture_date: '2024-02-07',
    proof_policy_version: 'v1.0.0',
  };

  it('returns hex, bytes32, and canonical fields', () => {
    const digest = masterworkDigest(testPayload);
    assert.ok(digest.hex);
    assert.ok(digest.bytes32);
    assert.ok(digest.canonical);
    assert.equal(digest.hex.length, 64);
    assert.ok(digest.bytes32.startsWith('0x'));
    assert.equal(digest.bytes32.length, 66);
  });

  it('hex and bytes32 are consistent', () => {
    const digest = masterworkDigest(testPayload);
    assert.equal(digest.bytes32, `0x${digest.hex}`);
  });

  it('canonical is valid JSON with sorted keys', () => {
    const digest = masterworkDigest(testPayload);
    const parsed = JSON.parse(digest.canonical);
    assert.equal(parsed.master_id, 'master_abc123');
    assert.equal(parsed.title, 'Ethereal Dawn');
  });

  it('is deterministic', () => {
    const d1 = masterworkDigest(testPayload);
    const d2 = masterworkDigest(testPayload);
    assert.equal(d1.hex, d2.hex);
    assert.equal(d1.bytes32, d2.bytes32);
  });

  it('different payloads produce different hashes', () => {
    const d1 = masterworkDigest(testPayload);
    const d2 = masterworkDigest({ ...testPayload, title: 'Different Title' });
    assert.notEqual(d1.hex, d2.hex);
  });
});

// ── proofPolicyDigest ───────────────────────────────────────────

describe('P10: proofPolicyDigest', () => {
  it('generates hash from policy document string', () => {
    const policy = JSON.stringify({ version: 'v1', rules: ['perceptual_hash'] });
    const digest = proofPolicyDigest(policy);

    assert.equal(digest.hex.length, 64);
    assert.ok(digest.bytes32.startsWith('0x'));
  });

  it('is deterministic', () => {
    const policy = 'test-policy-document';
    const d1 = proofPolicyDigest(policy);
    const d2 = proofPolicyDigest(policy);
    assert.equal(d1.hex, d2.hex);
  });
});

// ── generateProvenanceHashes ────────────────────────────────────

describe('P10: generateProvenanceHashes', () => {
  it('returns both masterwork and proof policy hashes', () => {
    const payload = {
      master_id: 'm1',
      title: 'Test',
      artist_name: 'Alice',
      capture_date: '2024-01-01',
      proof_policy_version: 'v1',
    };
    const policy = '{"version":"v1"}';

    const hashes = generateProvenanceHashes(payload, policy);

    assert.ok(hashes.masterwork);
    assert.ok(hashes.proofPolicy);
    assert.equal(hashes.masterwork.hex.length, 64);
    assert.equal(hashes.proofPolicy.hex.length, 64);
    assert.ok(hashes.masterwork.bytes32.startsWith('0x'));
    assert.ok(hashes.proofPolicy.bytes32.startsWith('0x'));
  });

  it('masterwork and policy hashes are different', () => {
    const payload = {
      master_id: 'm1',
      title: 'Test',
      artist_name: 'Alice',
      capture_date: '2024-01-01',
      proof_policy_version: 'v1',
    };
    const policy = '{"version":"v1"}';

    const hashes = generateProvenanceHashes(payload, policy);
    assert.notEqual(hashes.masterwork.hex, hashes.proofPolicy.hex);
  });
});

// ── Verification ────────────────────────────────────────────────

describe('P10: Hash verification', () => {
  const payload = {
    master_id: 'master_verify',
    title: 'Verify Test',
    artist_name: 'Verifier',
    capture_date: '2024-03-01',
    proof_policy_version: 'v2.0.0',
  };

  it('verifyMasterworkHash returns true for matching payload', () => {
    const digest = masterworkDigest(payload);
    assert.ok(verifyMasterworkHash(payload, digest.hex));
  });

  it('verifyMasterworkHash returns true with 0x-prefixed hash', () => {
    const digest = masterworkDigest(payload);
    assert.ok(verifyMasterworkHash(payload, `0x${digest.hex}`));
  });

  it('verifyMasterworkHash returns false for modified payload', () => {
    const digest = masterworkDigest(payload);
    const modified = { ...payload, title: 'Tampered Title' };
    assert.ok(!verifyMasterworkHash(modified, digest.hex));
  });

  it('verifyProofPolicyHash returns true for matching policy', () => {
    const policy = '{"version":"v2.0.0","rules":["all"]}';
    const digest = proofPolicyDigest(policy);
    assert.ok(verifyProofPolicyHash(policy, digest.hex));
  });

  it('verifyProofPolicyHash returns false for different policy', () => {
    const policy = '{"version":"v2.0.0"}';
    const digest = proofPolicyDigest(policy);
    assert.ok(!verifyProofPolicyHash('{"version":"v3.0.0"}', digest.hex));
  });
});
