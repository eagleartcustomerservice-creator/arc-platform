import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { BadgeService } from '../../../dist-app/src/services/community/badgeService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: BadgeService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new BadgeService(db, silent);
});

after(() => { db?.close(); });

describe('BadgeService', () => {
  it('awardBadge creates award', () => {
    const person = randomUUID();
    const award = svc.awardBadge('badge_first_upload', person);
    assert.ok(award);
    assert.ok(award.award_id);
    assert.equal(award.badge_id, 'badge_first_upload');
    assert.equal(award.person_id, person);
    assert.ok(award.awarded_at);
  });

  it('duplicate badge returns null', () => {
    const person = randomUUID();
    const first = svc.awardBadge('badge_collector', person);
    assert.ok(first);
    const second = svc.awardBadge('badge_collector', person);
    assert.equal(second, null);
  });

  it('getUserBadges returns badges with names', () => {
    const person = randomUUID();
    svc.awardBadge('badge_first_upload', person);
    svc.awardBadge('badge_verified_artist', person);
    svc.awardBadge('badge_first_sale', person);

    const badges = svc.getUserBadges(person);
    assert.equal(badges.length, 3);

    const names = badges.map((b: any) => b.name);
    assert.ok(names.includes('First Upload'));
    assert.ok(names.includes('Verified Artist'));
    assert.ok(names.includes('First Sale'));

    // Each badge should have category and icon from the join
    assert.ok(badges.every((b: any) => b.category));
    assert.ok(badges.every((b: any) => b.icon));
  });

  it('seed data: 8 default badges exist', () => {
    const all = svc.getAllBadges();
    assert.ok(all.length >= 8, `Expected at least 8 badges, got ${all.length}`);

    const expectedNames = [
      'First Upload', 'Verified Artist', 'First Sale', 'Collector',
      '10 Followers', 'Trusted Creator', 'Founding Artist', 'Community Contributor',
    ];
    const actualNames = all.map((b: any) => b.name);
    for (const name of expectedNames) {
      assert.ok(actualNames.includes(name), `Missing badge: ${name}`);
    }
  });
});
