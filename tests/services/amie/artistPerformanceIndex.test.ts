import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ArtistPerformanceIndex } from '../../../dist-app/src/services/amie/artistPerformanceIndex.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('ArtistPerformanceIndex', () => {
  const artistId = 'artist-perf-001';

  it('compute returns valid performance score', () => {
    // Seed some GAR entries so listing_activity > 0
    db.prepare(`INSERT INTO gar_artwork_registry (registry_id, artwork_id, artist_id, title)
      VALUES ('reg-p1', 'aw-p1', ?, 'Test Work')`).run(artistId);

    const index = new ArtistPerformanceIndex(db, silent);
    const perf = index.computePerformance(artistId);

    assert.equal(perf.artistId, artistId);
    assert.equal(typeof perf.performanceScore, 'number');
    assert.ok(perf.performanceScore >= 0 && perf.performanceScore <= 1, 'score in [0,1]');
    assert.equal(perf.listingActivity, 1);
  });

  it('cache stores index record', () => {
    const index = new ArtistPerformanceIndex(db, silent);
    const perf = index.computePerformance(artistId);
    index.cachePerformance(perf);

    const cached = index.getLatestIndex(artistId);
    assert.ok(cached, 'cached record exists');
    assert.equal(cached.artist_id, artistId);
    assert.equal(cached.performance_score, perf.performanceScore);
  });

  it('zero data returns score of 0 or near 0', () => {
    const index = new ArtistPerformanceIndex(db, silent);
    const perf = index.computePerformance('artist-nonexistent-xyz');

    // With no sales, no listings, placeholder priceGrowth=0.05 contributes 0.0125
    // collectorDemand may be non-zero if batch items exist from other tests
    assert.ok(perf.performanceScore < 0.2, `score should be near 0, got ${perf.performanceScore}`);
    assert.equal(perf.salesVolume, 0);
    assert.equal(perf.listingActivity, 0);
  });

  it('getTopArtists returns ranked list', () => {
    const index = new ArtistPerformanceIndex(db, silent);

    // Cache a second artist with higher score
    const perf2 = index.computePerformance(artistId);
    perf2.artistId = 'artist-perf-002';
    perf2.performanceScore = 0.99;
    index.cachePerformance(perf2);

    const top = index.getTopArtists(10);
    assert.ok(Array.isArray(top), 'returns array');
    assert.ok(top.length >= 2, 'at least 2 entries');
    // First entry should have highest score
    assert.ok(top[0].performance_score >= top[1].performance_score, 'ranked descending');
  });
});
