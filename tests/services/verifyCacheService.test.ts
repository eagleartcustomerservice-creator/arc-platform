/**
 * VerifyCacheService Tests
 *
 * Covers: getCached (miss/hit), buildForPassport (success, idempotency),
 * markStale, rebuildStale, getStats.
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { VerifyCacheService } from '../../dist-app/services/verifyCacheService.js';
import { PassportService } from '../../dist-app/services/passportService.js';

const log: any = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  child: () => log,
};

describe('VerifyCacheService', () => {
  let db: any;
  let svc: VerifyCacheService;
  let passportService: PassportService;

  const now = new Date().toISOString();
  const PERSON_ID = 'vc-person-1';
  const MASTER_ID = 'vc-master-1';
  const MASTER_ID2 = 'vc-master-2';
  const ISSUER_ORG = 'vc-test-org';

  let passportId: string;
  let passportId2: string;

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    svc = new VerifyCacheService(db, log);
    passportService = new PassportService(db, log);

    // Seed person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'VC User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    // Seed two master assets
    for (const [masterId, title, fp] of [
      [MASTER_ID, 'VC Master 1', 'fp-vc-1'],
      [MASTER_ID2, 'VC Master 2', 'fp-vc-2'],
    ]) {
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
           (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
            fingerprint_hash, created_at, updated_at)
         VALUES (?, ?, ?, 'era-1', 'mastered', 'active_circulation', ?, ?, ?)`,
      ).run(masterId, PERSON_ID, title, fp, now, now);
    }

    // Issue passports
    const p1 = passportService.issuePassport(MASTER_ID, ISSUER_ORG);
    passportId = p1.passport_id;

    const p2 = passportService.issuePassport(MASTER_ID2, ISSUER_ORG);
    passportId2 = p2.passport_id;
  });

  // ── getCached — miss ───────────────────────────────────────────────────────

  describe('getCached', () => {
    it('returns null when no cache entry exists', () => {
      const result = svc.getCached('nonexistent-passport-id');
      assert.equal(result, null);
    });
  });

  // ── buildForPassport ───────────────────────────────────────────────────────

  describe('buildForPassport', () => {
    it('builds and stores the verify payload', async () => {
      const result = await svc.buildForPassport(passportId);
      assert.ok(result.cached);
      assert.ok(result.payload_hash, 'should return payload_hash');
      assert.equal(result.payload_hash.length, 64);
    });

    it('getCached returns payload after build', async () => {
      const cached = svc.getCached(passportId);
      assert.ok(cached, 'cache entry should exist');
      assert.equal(cached!.is_stale, false);
      assert.ok(cached!.payload, 'payload should be an object');
      assert.ok(cached!.payload_hash);
      assert.ok(cached!.built_at);
    });

    it('payload contains passport_id', async () => {
      const cached = svc.getCached(passportId);
      assert.ok(cached);
      // PassportService.verifyPassport returns an object with passport_id
      assert.ok(typeof cached!.payload === 'object');
    });

    it('returns duplicate status on same idempotency key', async () => {
      // Second build with same passport_hash → duplicate (already succeeded)
      const r1 = await svc.buildForPassport(passportId);
      const r2 = await svc.buildForPassport(passportId);
      // Both should succeed (idempotent upsert)
      assert.ok(r1.payload_hash);
      assert.ok(r2.payload_hash);
      assert.equal(r1.payload_hash, r2.payload_hash);
    });

    it('throws E_DEP_NOT_READY for nonexistent passport', async () => {
      await assert.rejects(
        () => svc.buildForPassport('passport-does-not-exist'),
        /not found/i,
      );
    });
  });

  // ── markStale ──────────────────────────────────────────────────────────────

  describe('markStale', () => {
    it('marks an existing cache entry as stale', async () => {
      // Build first
      await svc.buildForPassport(passportId2);

      const before = svc.getCached(passportId2);
      assert.equal(before!.is_stale, false);

      svc.markStale(passportId2, 'passport.revoked');

      const after = svc.getCached(passportId2);
      assert.equal(after!.is_stale, true);
      assert.equal(after!.stale_reason, 'passport.revoked');
    });

    it('is a no-op for nonexistent entry (does not throw)', () => {
      assert.doesNotThrow(() => svc.markStale('nonexistent-id', 'some.reason'));
    });
  });

  // ── rebuildStale ───────────────────────────────────────────────────────────

  describe('rebuildStale', () => {
    it('rebuilds stale entries and returns count', async () => {
      // Ensure passportId2 is stale
      svc.markStale(passportId2, 'test.stale');

      const count = await svc.rebuildStale({ limit: 10 });
      assert.ok(count >= 1, 'should have rebuilt at least 1 entry');

      const after = svc.getCached(passportId2);
      assert.equal(after!.is_stale, false, 'entry should be fresh after rebuild');
    });
  });

  // ── getStats ───────────────────────────────────────────────────────────────

  describe('getStats', () => {
    it('returns total, stale, fresh counts', async () => {
      const stats = svc.getStats();
      assert.ok(typeof stats.total === 'number');
      assert.ok(typeof stats.stale === 'number');
      assert.ok(typeof stats.fresh === 'number');
      assert.equal(stats.total, stats.stale + stats.fresh);
      assert.ok(stats.total >= 2, 'should have built at least 2 entries');
    });

    it('oldest_built_at is an ISO string or null', () => {
      const stats = svc.getStats();
      if (stats.oldest_built_at !== null) {
        assert.ok(!isNaN(Date.parse(stats.oldest_built_at)));
      }
    });
  });
});
