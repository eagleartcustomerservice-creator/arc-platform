/**
 *  1. initial trust score = 100
 *  2. NSFW penalty reduces by 20
 *  3. IP penalty reduces by 40
 *  4. score < 40 -> suspended + strict scanning
 *  5. scan aggressiveness scales with trust
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ArtistTrustService } from '../../../dist-app/src/services/vgs/artistTrustService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let service: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  service = new ArtistTrustService(db, silent);
});
after(() => { db?.close(); });

describe('ArtistTrustService', () => {
  it('1. initial trust score = 100', () => {
    const score = service.getTrustScore('artist-trust-test-1');
    assert.equal(score, 100);
  });

  it('2. NSFW penalty reduces by 20', () => {
    const result = service.applyPenalty('artist-trust-test-2', 'nsfw');
    assert.equal(result.trust_score, 80);
    assert.equal(result.nsfw_violations, 1);
  });

  it('3. IP penalty reduces by 40', () => {
    const result = service.applyPenalty('artist-trust-test-3', 'ip');
    assert.equal(result.trust_score, 60);
    assert.equal(result.ip_violations, 1);
  });

  it('4. score < 40 -> suspended + strict', () => {
    service.applyPenalty('artist-trust-test-4', 'ip'); // 100->60
    const result = service.applyPenalty('artist-trust-test-4', 'ip'); // 60->20
    assert.equal(result.status, 'suspended');
    assert.equal(result.scan_aggressiveness, 'strict');
  });

  it('5. scan aggressiveness scales', () => {
    assert.equal(service.getScanAggressiveness('artist-trust-test-1'), 'standard');
    service.applyPenalty('artist-trust-test-5', 'nsfw'); // 100->80
    service.applyPenalty('artist-trust-test-5', 'nsfw'); // 80->60
    assert.equal(service.getScanAggressiveness('artist-trust-test-5'), 'elevated');
  });
});
