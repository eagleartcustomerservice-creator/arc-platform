import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../../dist-app/db/migrate.js';
import { CreatorAnalyticsService } from '../../../dist-app/src/services/creator/creatorAnalyticsService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let svc: CreatorAnalyticsService;

const personId = randomUUID();
const masterId1 = randomUUID();
const masterId2 = randomUUID();

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  svc = new CreatorAnalyticsService(db, silent);

  // Seed artist_work_visibility records for our test creator
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO artist_work_visibility (visibility_id, master_asset_id, person_id, visibility, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run(randomUUID(), masterId1, personId, 'public', now);
  db.prepare(
    'INSERT INTO artist_work_visibility (visibility_id, master_asset_id, person_id, visibility, updated_at) VALUES (?, ?, ?, ?, ?)',
  ).run(randomUUID(), masterId2, personId, 'featured', now);
});

after(() => {
  db?.close();
});

describe('CreatorAnalyticsService', () => {
  it('trackView creates view record', () => {
    svc.trackView(masterId1, randomUUID(), 'marketplace');

    const row = db.prepare(
      'SELECT * FROM creator_work_views WHERE master_asset_id = ?',
    ).get(masterId1);
    assert.ok(row);
    assert.equal(row.master_asset_id, masterId1);
    assert.equal(row.source, 'marketplace');
    assert.ok(row.viewer_id);
    assert.ok(row.created_at);
  });

  it('getWorkViews returns count + source breakdown', () => {
    // masterId1 already has 1 marketplace view from previous test
    svc.trackView(masterId1, null, 'direct');
    svc.trackView(masterId1, randomUUID(), 'search');

    const result = svc.getWorkViews(masterId1);
    assert.ok(result.total >= 3);
    assert.ok(result.bySource.marketplace >= 1);
    assert.ok(result.bySource.direct >= 1);
    assert.ok(result.bySource.search >= 1);
  });

  it('getCreatorStats returns all metrics', () => {
    const stats = svc.getCreatorStats(personId);
    assert.equal(stats.totalWorks, 2);
    assert.equal(stats.publicWorks, 2); // 'public' + 'featured' both match the IN clause
    assert.equal(typeof stats.followerCount, 'number');
    assert.equal(typeof stats.followingCount, 'number');
    assert.equal(typeof stats.badgeCount, 'number');
    assert.equal(stats.trustScore, 100); // default when no trust record
    assert.ok(stats.totalViews >= 3); // views tracked in earlier tests
  });

  it('takeSnapshot persists record', () => {
    const snapshot = svc.takeSnapshot(personId);
    assert.ok(snapshot);
    assert.ok(snapshot.snapshot_id);
    assert.equal(snapshot.person_id, personId);
    assert.equal(snapshot.total_works, 2);
    assert.ok(snapshot.snapshot_date);
  });

  it('getGrowthTrend returns snapshots', () => {
    // Already have 1 snapshot from the previous test; take another
    svc.takeSnapshot(personId);
    const trend = svc.getGrowthTrend(personId);
    assert.ok(Array.isArray(trend));
    assert.ok(trend.length >= 2);
    assert.ok(trend[0].snapshot_date);
  });

  it('getTopWorks ranks by view count', () => {
    const top = svc.getTopWorks(personId);
    assert.ok(Array.isArray(top));
    assert.equal(top.length, 2);
    // masterId1 has views, masterId2 has none — masterId1 should be first
    assert.equal(top[0].master_asset_id, masterId1);
    assert.ok(top[0].view_count >= 3);
    assert.equal(top[1].master_asset_id, masterId2);
    assert.equal(top[1].view_count, 0);
  });

  it('multiple views from different sources tracked correctly', () => {
    const assetId = randomUUID();
    const now = new Date().toISOString();
    // Add a visibility record for this new asset
    db.prepare(
      'INSERT INTO artist_work_visibility (visibility_id, master_asset_id, person_id, visibility, updated_at) VALUES (?, ?, ?, ?, ?)',
    ).run(randomUUID(), assetId, personId, 'public', now);

    // Track views from multiple sources
    svc.trackView(assetId, randomUUID(), 'profile');
    svc.trackView(assetId, randomUUID(), 'marketplace');
    svc.trackView(assetId, randomUUID(), 'marketplace');
    svc.trackView(assetId, null, 'search');
    svc.trackView(assetId, randomUUID(), 'community');

    const result = svc.getWorkViews(assetId);
    assert.equal(result.total, 5);
    assert.equal(result.bySource.profile, 1);
    assert.equal(result.bySource.marketplace, 2);
    assert.equal(result.bySource.search, 1);
    assert.equal(result.bySource.community, 1);
  });
});
