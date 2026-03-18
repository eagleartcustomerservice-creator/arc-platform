import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ContentModerationBridge } from '../../../dist-app/src/services/community/contentModerationBridge.js';
import { BadgeService } from '../../../dist-app/src/services/community/badgeService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let bridge: ContentModerationBridge;
let badges: BadgeService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  bridge = new ContentModerationBridge(db, silent);
  badges = new BadgeService(db, silent);
});

after(() => { db?.close(); });

describe('ContentModerationBridge', () => {
  it('checkContent returns allowed for unknown asset', async () => {
    const result = await bridge.checkContent(randomUUID());
    assert.equal(result.allowed, true);
    assert.ok(result.reason.includes('No scan'));
  });

  it('getTrustBadges returns trust data', () => {
    const person = randomUUID();
    const trust = bridge.getTrustBadges(person);
    assert.equal(typeof trust.trustScore, 'number');
    assert.equal(typeof trust.verified, 'boolean');
    assert.ok(Array.isArray(trust.badges));
    // No trust record means default score of 100
    assert.equal(trust.trustScore, 100);
    assert.equal(trust.verified, false);
  });

  it('getTrustBadges includes badge names', () => {
    const person = randomUUID();

    // Award some badges
    badges.awardBadge('badge_first_upload', person);
    badges.awardBadge('badge_verified_artist', person);

    const trust = bridge.getTrustBadges(person);
    assert.equal(trust.badges.length, 2);
    assert.ok(trust.badges.includes('First Upload'));
    assert.ok(trust.badges.includes('Verified Artist'));
  });
});
