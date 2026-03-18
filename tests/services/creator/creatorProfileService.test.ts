import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { CreatorProfileService } from '../../../dist-app/src/services/creator/creatorProfileService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: CreatorProfileService;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new CreatorProfileService(db, silent);
});

after(() => {
  db?.close();
});

describe('CreatorProfileService', () => {
  it('getOrCreateProfile auto-creates for new person', () => {
    const personId = randomUUID();
    const profile = svc.getOrCreateProfile(personId);
    assert.ok(profile);
    assert.equal(profile.person_id, personId);
    assert.equal(profile.status, 'active');
    assert.equal(profile.portfolio_visibility, 'public');
    assert.ok(profile.profile_id);
    assert.ok(profile.created_at);
  });

  it('getOrCreateProfile returns same record on second call', () => {
    const personId = randomUUID();
    const first = svc.getOrCreateProfile(personId);
    const second = svc.getOrCreateProfile(personId);
    assert.equal(first.profile_id, second.profile_id);
    assert.equal(first.person_id, second.person_id);
  });

  it('updateProfile changes bio and social links', () => {
    const personId = randomUUID();
    svc.getOrCreateProfile(personId);
    const updated = svc.updateProfile(personId, {
      bio: 'Test artist biography',
      instagram_handle: '@testart',
      twitter_handle: '@testart_x',
    });
    assert.equal(updated.bio, 'Test artist biography');
    assert.equal(updated.instagram_handle, '@testart');
    assert.equal(updated.twitter_handle, '@testart_x');
  });

  it('getPublicProfile returns enriched data (follower count, badges, trust)', () => {
    const personId = randomUUID();
    svc.getOrCreateProfile(personId);

    const pub = svc.getPublicProfile(personId);
    assert.ok(pub);
    assert.equal(pub.person_id, personId);
    // Even with no cross-table data, enrichment fields should be present
    assert.equal(pub.followerCount, 0);
    assert.equal(pub.followingCount, 0);
    assert.equal(pub.badgeCount, 0);
    assert.equal(pub.trustScore, 100); // default when no trust record
    assert.equal(pub.verified, false); // no authorship certificates
    assert.equal(pub.reputation, null); // no reputation record
    assert.ok(Array.isArray(pub.featuredWorks));
    assert.equal(pub.featuredWorks.length, 0);
    assert.ok(Array.isArray(pub.medium_tags));
  });

  it('getPublicProfile returns null for private portfolio', () => {
    const personId = randomUUID();
    svc.getOrCreateProfile(personId);
    svc.updateProfile(personId, { portfolio_visibility: 'private' });

    const pub = svc.getPublicProfile(personId);
    assert.equal(pub, null);
  });

  it('setFeaturedWorks stores up to 6 work IDs', () => {
    const personId = randomUUID();
    svc.getOrCreateProfile(personId);

    const workIds = Array.from({ length: 8 }, () => randomUUID());
    const result = svc.setFeaturedWorks(personId, workIds);
    assert.ok(result.featured_work_ids);

    const stored = JSON.parse(result.featured_work_ids);
    assert.equal(stored.length, 6); // capped at 6
    assert.deepEqual(stored, workIds.slice(0, 6));
  });

  it('setPortfolioVisibility changes visibility', () => {
    const personId = randomUUID();
    svc.getOrCreateProfile(personId);

    const result = svc.setPortfolioVisibility(personId, 'unlisted');
    assert.equal(result.portfolio_visibility, 'unlisted');

    const result2 = svc.setPortfolioVisibility(personId, 'private');
    assert.equal(result2.portfolio_visibility, 'private');
  });

  it('updateProfile with medium_tags stores JSON array', () => {
    const personId = randomUUID();
    svc.getOrCreateProfile(personId);

    const tags = ['oil', 'watercolor', 'digital'];
    const updated = svc.updateProfile(personId, { medium_tags: tags });
    assert.ok(updated.medium_tags);
    const parsed = JSON.parse(updated.medium_tags);
    assert.deepEqual(parsed, tags);
  });
});
