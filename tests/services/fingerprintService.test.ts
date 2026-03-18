/**
 * FingerprintService Tests
 *
 * Covers: hammingDistanceHex, hammingToSimilarity, similarityToTier,
 * registerFingerprint, upsertFingerprint, matchByPhash, computeFingerprintHash,
 * getStats, domain event emission.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import {
  FingerprintService,
  hammingDistanceHex,
  hammingToSimilarity,
  similarityToTier,
} from '../../dist-app/services/fingerprintService.js';

// ── Pure function tests ────────────────────────────────────────────────────────

describe('hammingDistanceHex (pure)', () => {
  it('returns 0 for identical hex strings', () => {
    assert.equal(hammingDistanceHex('ff00ff00', 'ff00ff00'), 0);
  });

  it('returns Infinity for different lengths', () => {
    assert.equal(hammingDistanceHex('ff00', 'ff0000'), Infinity);
  });

  it('counts bit differences correctly — single nibble flip (f→0 = 4 bits)', () => {
    // 'f' = 1111, '0' = 0000 → 4 bit diffs
    const d = hammingDistanceHex('f', '0');
    assert.equal(d, 4);
  });

  it('counts bit differences correctly — single bit flip (f→e: 1111 XOR 1110 = 1)', () => {
    const d = hammingDistanceHex('f', 'e');
    assert.equal(d, 1);
  });

  it('handles full 64-bit (16 hex char) strings', () => {
    const a = 'ffffffffffffffff';
    const b = '0000000000000000';
    // All 64 bits flipped
    assert.equal(hammingDistanceHex(a, b), 64);
  });

  it('returns 0 for empty strings', () => {
    assert.equal(hammingDistanceHex('', ''), 0);
  });
});

describe('hammingToSimilarity (pure)', () => {
  it('returns 1.0 for distance=0', () => {
    assert.equal(hammingToSimilarity(0, 64), 1.0);
  });

  it('returns 0.0 for distance=bits (all flipped)', () => {
    assert.equal(hammingToSimilarity(64, 64), 0.0);
  });

  it('returns 0.5 for distance=32, bits=64', () => {
    assert.equal(hammingToSimilarity(32, 64), 0.5);
  });

  it('returns 0 for infinite distance', () => {
    assert.equal(hammingToSimilarity(Infinity, 64), 0);
  });

  it('returns 0 when bits <= 0', () => {
    assert.equal(hammingToSimilarity(0, 0), 0);
  });

  it('clamps to 0 (never negative)', () => {
    // More distance than bits — shouldn't happen but should not go negative
    const result = hammingToSimilarity(100, 64);
    assert.ok(result >= 0, `expected >= 0, got ${result}`);
  });
});

describe('similarityToTier (pure)', () => {
  it('returns exact for score >= 0.98', () => {
    assert.equal(similarityToTier(1.0), 'exact');
    assert.equal(similarityToTier(0.99), 'exact');
    assert.equal(similarityToTier(0.98), 'exact');
  });

  it('returns high for score >= 0.90 and < 0.98', () => {
    assert.equal(similarityToTier(0.97), 'high');
    assert.equal(similarityToTier(0.90), 'high');
  });

  it('returns medium for score >= 0.75 and < 0.90', () => {
    assert.equal(similarityToTier(0.89), 'medium');
    assert.equal(similarityToTier(0.75), 'medium');
  });

  it('returns low for score < 0.75', () => {
    assert.equal(similarityToTier(0.74), 'low');
    assert.equal(similarityToTier(0.0), 'low');
  });
});

// ── DB-backed FingerprintService ──────────────────────────────────────────────

describe('FingerprintService — DB operations', () => {
  let db: any;
  let svc: FingerprintService;
  const now = new Date().toISOString();
  const MASTER_ID = 'fp-master-1';
  const PERSON_ID = 'fp-person-1';

  // 64-bit phash (16 hex chars), all zeros
  const PHASH_ZEROS = '0000000000000000';
  // 64-bit phash with 2 bits flipped from zeros: '1' = 0001 → 1 bit; first nibble flip
  const PHASH_CLOSE  = '1000000000000000'; // 1 bit off
  const PHASH_DISTANT = 'ffffffffffffffff'; // 64 bits off

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new FingerprintService(db);

    // Seed minimal data
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'FP User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'FP Master', 'era-1', 'mastered', 'active_circulation', 'fp-fp-1', ?, ?)`,
    ).run(MASTER_ID, PERSON_ID, now, now);
  });

  // ── registerFingerprint ──────────────────────────────────────────────────

  describe('registerFingerprint', () => {
    it('registers a fingerprint and returns a row with fingerprint_id', () => {
      const fp = svc.registerFingerprint({ masterAssetId: MASTER_ID, phash: PHASH_ZEROS });
      assert.ok(typeof fp.fingerprint_id === 'string' && fp.fingerprint_id.length > 0);
      assert.equal(fp.master_asset_id, MASTER_ID);
      assert.equal(fp.phash, PHASH_ZEROS);
    });

    it('stores phash_bits defaulting to 64', () => {
      const fp = svc.getByMasterAsset(MASTER_ID);
      assert.ok(fp !== null);
      assert.equal(fp!.phash_bits, 64);
    });

    it('stores dhash when provided', () => {
      // Need a different master asset for a second register
      const MASTER_2 = 'fp-master-2';
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
           (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
            fingerprint_hash, created_at, updated_at)
         VALUES (?, ?, 'FP Master 2', 'era-1', 'mastered', 'active_circulation', 'fp-fp-2', ?, ?)`,
      ).run(MASTER_2, PERSON_ID, now, now);

      const fp = svc.registerFingerprint({ masterAssetId: MASTER_2, phash: PHASH_CLOSE, dhash: PHASH_DISTANT });
      assert.equal(fp.dhash, PHASH_DISTANT);
    });
  });

  // ── getByMasterAsset ─────────────────────────────────────────────────────

  describe('getByMasterAsset', () => {
    it('returns the fingerprint for a registered master asset', () => {
      const fp = svc.getByMasterAsset(MASTER_ID);
      assert.ok(fp !== null);
      assert.equal(fp!.master_asset_id, MASTER_ID);
    });

    it('returns null for unknown master_asset_id', () => {
      const result = svc.getByMasterAsset('nonexistent-master');
      assert.equal(result, null);
    });
  });

  // ── upsertFingerprint ────────────────────────────────────────────────────

  describe('upsertFingerprint', () => {
    const MASTER_UPSERT = 'fp-master-upsert';

    before(() => {
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
           (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
            fingerprint_hash, created_at, updated_at)
         VALUES (?, ?, 'FP Upsert', 'era-1', 'mastered', 'active_circulation', 'fp-fp-u', ?, ?)`,
      ).run(MASTER_UPSERT, PERSON_ID, now, now);
    });

    it('inserts when fingerprint does not exist', () => {
      const fp = svc.upsertFingerprint({ masterAssetId: MASTER_UPSERT, phash: PHASH_ZEROS });
      assert.ok(fp !== null);
      assert.equal(fp.phash, PHASH_ZEROS);
    });

    it('updates existing fingerprint with new phash', () => {
      const fp = svc.upsertFingerprint({ masterAssetId: MASTER_UPSERT, phash: PHASH_CLOSE });
      assert.equal(fp.phash, PHASH_CLOSE);
      // Should still be one record
      const fetched = svc.getByMasterAsset(MASTER_UPSERT);
      assert.equal(fetched!.phash, PHASH_CLOSE);
    });
  });

  // ── matchByPhash ─────────────────────────────────────────────────────────

  describe('matchByPhash', () => {
    const MASTER_MATCH_A = 'fp-master-match-a';
    const MASTER_MATCH_B = 'fp-master-match-b';
    const MASTER_MATCH_C = 'fp-master-match-c';

    before(() => {
      for (const [id, hash, suffix] of [
        [MASTER_MATCH_A, '0000000000000000', 'ma'],
        [MASTER_MATCH_B, '0000000000000001', 'mb'], // 1 bit off from A
        [MASTER_MATCH_C, 'ffffffffffffffff', 'mc'], // 64 bits off from A
      ] as const) {
        db.prepare(
          `INSERT OR IGNORE INTO master_assets
             (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
              fingerprint_hash, created_at, updated_at)
           VALUES (?, ?, ?, 'era-1', 'mastered', 'active_circulation', ?, ?, ?)`,
        ).run(id, PERSON_ID, `FP Match ${suffix}`, `fp-${suffix}`, now, now);
        svc.registerFingerprint({ masterAssetId: id, phash: hash });
      }
    });

    it('returns exact match (similarity=1.0) for identical phash', () => {
      const results = svc.matchByPhash('0000000000000000', { threshold: 0 });
      const exact = results.find((r) => r.master_asset_id === MASTER_MATCH_A);
      assert.ok(exact !== undefined);
      assert.equal(exact!.similarity_score, 1.0);
      assert.equal(exact!.confidence_tier, 'exact');
    });

    it('returns high-similarity match for phash 1 bit off', () => {
      const results = svc.matchByPhash('0000000000000000', { threshold: 0 });
      const close = results.find((r) => r.master_asset_id === MASTER_MATCH_B);
      assert.ok(close !== undefined);
      // 1 bit off out of 64 → similarity = 63/64 ≈ 0.984
      assert.ok(close!.similarity_score > 0.98, `Expected > 0.98, got ${close!.similarity_score}`);
      assert.equal(close!.confidence_tier, 'exact');
    });

    it('filters out distant match below threshold', () => {
      // MASTER_MATCH_C is 64 bits off → similarity = 0
      const results = svc.matchByPhash('0000000000000000', { threshold: 0.5 });
      const distant = results.find((r) => r.master_asset_id === MASTER_MATCH_C);
      assert.equal(distant, undefined);
    });

    it('returns all candidates when threshold=0', () => {
      const results = svc.matchByPhash('0000000000000000', { threshold: 0, limit: 100 });
      assert.ok(results.length >= 2); // at least A and B
    });

    it('result shape includes master_asset_id, fingerprint_id, similarity_score, hamming_distance, confidence_tier', () => {
      const results = svc.matchByPhash('0000000000000000', { threshold: 0.9 });
      assert.ok(results.length > 0);
      const r = results[0];
      assert.ok(typeof r.master_asset_id === 'string');
      assert.ok(typeof r.fingerprint_id === 'string');
      assert.ok(typeof r.similarity_score === 'number');
      assert.ok(typeof r.hamming_distance === 'number');
      assert.ok(['exact', 'high', 'medium', 'low'].includes(r.confidence_tier));
    });

    it('results are sorted by similarity descending', () => {
      const results = svc.matchByPhash('0000000000000000', { threshold: 0, limit: 100 });
      for (let i = 1; i < results.length; i++) {
        assert.ok(results[i - 1].similarity_score >= results[i].similarity_score);
      }
    });

    it('respects limit parameter', () => {
      const results = svc.matchByPhash('0000000000000000', { threshold: 0, limit: 1 });
      assert.equal(results.length, 1);
    });

    it('excludes master_asset_id when excludeMasterAssetId is set', () => {
      const results = svc.matchByPhash('0000000000000000', {
        threshold: 0,
        excludeMasterAssetId: MASTER_MATCH_A,
        limit: 100,
      });
      const found = results.find((r) => r.master_asset_id === MASTER_MATCH_A);
      assert.equal(found, undefined);
    });
  });

  // ── computeFingerprintHash ────────────────────────────────────────────────

  describe('computeFingerprintHash', () => {
    it('returns a 64-char sha256 hex string', () => {
      const hash = svc.computeFingerprintHash(MASTER_ID);
      assert.ok(hash !== null);
      assert.equal(hash!.length, 64);
    });

    it('returns null for unknown master_asset_id', () => {
      const result = svc.computeFingerprintHash('unknown-asset');
      assert.equal(result, null);
    });

    it('is deterministic (same asset → same hash on repeated calls)', () => {
      const h1 = svc.computeFingerprintHash(MASTER_ID);
      const h2 = svc.computeFingerprintHash(MASTER_ID);
      assert.equal(h1, h2);
    });
  });

  // ── getStats ──────────────────────────────────────────────────────────────

  describe('getStats', () => {
    it('returns numeric stats', () => {
      const stats = svc.getStats();
      assert.ok(typeof stats.total_fingerprints === 'number');
      assert.ok(typeof stats.with_dhash === 'number');
      assert.ok(typeof stats.with_embed === 'number');
    });

    it('total_fingerprints > 0 after registrations', () => {
      const stats = svc.getStats();
      assert.ok(stats.total_fingerprints > 0);
    });

    it('with_embed = 0 when no embed vectors provided', () => {
      const stats = svc.getStats();
      assert.equal(stats.with_embed, 0);
    });
  });
});
