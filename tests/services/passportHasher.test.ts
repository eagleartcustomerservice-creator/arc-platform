/**
 * PassportHasher Tests
 *
 * Covers: JCS canonicalization determinism, sha256Hex, computePayloadHash,
 * computePassportHash, computeObjectHash, verifyPassportSignature.
 *
 * Core invariant: same inputs → same 64-char hex every run.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  jcs,
  sha256Hex,
  computePayloadHash,
  computePassportHash,
  computeObjectHash,
  verifyPassportSignature,
} from '../../dist-app/services/passportHasher.js';

// ── Minimal PassportV1 stub ────────────────────────────────────────────────

function makePassport(overrides: Record<string, any> = {}): any {
  return {
    '@context': 'https://arc.io/passport/v1',
    passport_id: 'test-passport-1',
    version: 1,
    issuer: { org_id: 'arc-test' },
    subject: {
      master_asset_id: 'master-1',
      title: 'Test Asset',
      creator_person_id: 'person-1',
    },
    status: 'valid',
    issued_at: '2025-01-01T00:00:00.000Z',
    updated_at: '2025-01-01T00:00:00.000Z',
    signatures: [],
    ...overrides,
  };
}

// ════════════════════════════════════════════════════════════════
// JCS
// ════════════════════════════════════════════════════════════════

describe('PassportHasher — jcs()', () => {
  it('produces a stable string for the same object', () => {
    const obj = { z: 1, a: 2, m: 3 };
    const result1 = jcs(obj);
    const result2 = jcs(obj);
    assert.equal(result1, result2);
  });

  it('sorts keys alphabetically (RFC 8785)', () => {
    const obj = { z: 1, a: 2 };
    const result = jcs(obj);
    // 'a' must appear before 'z' in canonical form
    assert.ok(result.indexOf('"a"') < result.indexOf('"z"'), `Expected a before z in: ${result}`);
  });

  it('different key order → same canonical output', () => {
    const a = { b: 1, a: 2 };
    const b = { a: 2, b: 1 };
    assert.equal(jcs(a), jcs(b));
  });
});

// ════════════════════════════════════════════════════════════════
// sha256Hex
// ════════════════════════════════════════════════════════════════

describe('PassportHasher — sha256Hex()', () => {
  it('returns a 64-character lowercase hex string', () => {
    const h = sha256Hex('hello world');
    assert.equal(typeof h, 'string');
    assert.equal(h.length, 64);
    assert.ok(/^[0-9a-f]+$/.test(h), 'should be lowercase hex');
  });

  it('is deterministic for the same input', () => {
    assert.equal(sha256Hex('arc'), sha256Hex('arc'));
  });

  it('differs for different inputs', () => {
    assert.notEqual(sha256Hex('a'), sha256Hex('b'));
  });
});

// ════════════════════════════════════════════════════════════════
// computePayloadHash
// ════════════════════════════════════════════════════════════════

describe('PassportHasher — computePayloadHash()', () => {
  it('returns a 64-char hex string', () => {
    const h = computePayloadHash(makePassport());
    assert.equal(h.length, 64);
    assert.ok(/^[0-9a-f]+$/.test(h));
  });

  it('is deterministic — same passport → same hash every run', () => {
    const p = makePassport();
    assert.equal(computePayloadHash(p), computePayloadHash(p));
  });

  it('clears signatures before hashing (unsigned contract)', () => {
    const p = makePassport({ signatures: [{ kid: 'k1', alg: 'ed25519', signed_at: 'x', payload_hash: 'y', sig: 'z' }] });
    const hashWithSig = computePayloadHash(p);
    // Should equal hash of same passport with empty signatures
    const pEmpty = makePassport({ signatures: [] });
    assert.equal(hashWithSig, computePayloadHash(pEmpty));
  });
});

// ════════════════════════════════════════════════════════════════
// computePassportHash
// ════════════════════════════════════════════════════════════════

describe('PassportHasher — computePassportHash()', () => {
  it('returns a 64-char hex string', () => {
    const p = makePassport();
    assert.equal(computePassportHash(p).length, 64);
  });

  it('is deterministic', () => {
    const p = makePassport();
    assert.equal(computePassportHash(p), computePassportHash(p));
  });

  it('differs from computePayloadHash when passport has non-empty signatures', () => {
    // computePayloadHash always clears signatures → hashes the unsigned form
    // computePassportHash hashes the full passport including signatures
    const p = makePassport({
      signatures: [{
        kid: 'k1', alg: 'ed25519',
        signed_at: '2025-01-01T00:00:00Z',
        payload_hash: 'a'.repeat(64),
        sig: 'fakesig',
      }],
    });
    const payloadHash = computePayloadHash(p);   // clears signatures first
    const passportHash = computePassportHash(p);  // includes signatures
    assert.notEqual(payloadHash, passportHash, 'payload_hash should differ from passport_hash when signatures are present');
  });
});

// ════════════════════════════════════════════════════════════════
// computeObjectHash
// ════════════════════════════════════════════════════════════════

describe('PassportHasher — computeObjectHash()', () => {
  it('is deterministic for the same object', () => {
    const obj = { policy_id: 'p1', version: 2 };
    assert.equal(computeObjectHash(obj), computeObjectHash(obj));
  });

  it('returns different hashes for different objects', () => {
    assert.notEqual(computeObjectHash({ a: 1 }), computeObjectHash({ a: 2 }));
  });
});

// ════════════════════════════════════════════════════════════════
// verifyPassportSignature — stub key path
// ════════════════════════════════════════════════════════════════

describe('PassportHasher — verifyPassportSignature()', () => {
  it('returns false for a tampered passport (payload_hash mismatch)', () => {
    const p = makePassport();
    const fakeSig: any = {
      kid: 'k1',
      alg: 'ed25519',
      signed_at: '2025-01-01T00:00:00Z',
      payload_hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      sig: 'not-real',
    };
    // verifyPassportSignature detects payload_hash mismatch and returns false
    const result = verifyPassportSignature(p, fakeSig, 'dGVzdA==');
    assert.equal(result, false);
  });

  it('returns false for a bad signature (correct payload_hash, bad sig)', () => {
    const p = makePassport();
    const payloadHash = computePayloadHash(p);
    const fakeSig: any = {
      kid: 'k1',
      alg: 'ed25519',
      signed_at: '2025-01-01T00:00:00Z',
      payload_hash: payloadHash,
      sig: Buffer.from('not-a-real-sig').toString('base64url'),
    };
    const result = verifyPassportSignature(p, fakeSig, 'dGVzdHB1YmxpY2tleQ==');
    assert.equal(result, false);
  });
});
