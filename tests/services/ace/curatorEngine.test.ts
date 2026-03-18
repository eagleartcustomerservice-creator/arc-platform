import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { CuratorEngine } from '../../../dist-app/src/services/ace/curatorEngine.js';
import { DiscoveryEngine } from '../../../dist-app/src/services/ace/discoveryEngine.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Seed GAR registry with artworks from multiple artists
  // Artist A: many works (high momentum)
  for (let i = 0; i < 10; i++) {
    db.prepare(`INSERT INTO gar_artwork_registry (registry_id, artwork_id, artist_id, title, medium)
      VALUES (?, ?, 'artist-cur-A', ?, 'photography')`).run(`reg-curA-${i}`, `aw-curA-${i}`, `Work A-${i}`);
  }
  // Artist B: few works (low momentum)
  db.prepare(`INSERT INTO gar_artwork_registry (registry_id, artwork_id, artist_id, title, medium)
    VALUES ('reg-curB-0', 'aw-curB-0', 'artist-cur-B', 'Work B-0', 'painting')`).run();
});

after(() => { db?.close(); });

describe('CuratorEngine', () => {
  it('compute artist momentum returns valid score', () => {
    const engine = new CuratorEngine(db, silent);
    const momentum = engine.computeArtistMomentum('artist-cur-A');

    assert.equal(momentum.artistId, 'artist-cur-A');
    assert.equal(typeof momentum.momentum, 'number');
    assert.ok(momentum.momentum >= 0 && momentum.momentum <= 1, 'momentum in [0,1]');
    // 10 works: salesVelocity = min(10/20, 1) = 0.5
    assert.equal(momentum.salesVelocity, 0.5);
  });

  it('generate exhibition returns artworks', () => {
    const engine = new CuratorEngine(db, silent);
    // Use low threshold so both artists qualify
    const exhibition = engine.generateExhibition('Test Show', { minMomentum: 0.0 });

    assert.equal(exhibition.title, 'Test Show');
    assert.ok(Array.isArray(exhibition.artworks), 'artworks is array');
    assert.ok(exhibition.artworks.length > 0, 'has artworks');
  });

  it('exhibition filters by minimum momentum', () => {
    const engine = new CuratorEngine(db, silent);

    // Artist A momentum: salesVelocity=0.5*0.35 + priceGrowth=0.05*0.25 + collectorInterest=0*0.20 + community=0.5*0.20
    // = 0.175 + 0.0125 + 0 + 0.1 = 0.2875
    // Artist B momentum: salesVelocity=min(1/20,1)=0.05*0.35 + 0.05*0.25 + 0*0.20 + 0.5*0.20
    // = 0.0175 + 0.0125 + 0 + 0.1 = 0.13

    // Set threshold between A and B momentum
    const exhibition = engine.generateExhibition('High Momentum Only', { minMomentum: 0.2 });

    // Only artist A should qualify (momentum ~0.2875)
    const artistIds = exhibition.artworks.map((a: any) => a.artist_id);
    const uniqueArtists = [...new Set(artistIds)];
    assert.ok(uniqueArtists.includes('artist-cur-A'), 'artist A qualifies');
    assert.ok(!uniqueArtists.includes('artist-cur-B'), 'artist B filtered out');
  });

  it('getTopRecommendations returns list', () => {
    const engine = new CuratorEngine(db, silent);

    // Seed some discovery scores for getTopRecommendations to return
    const discovery = new DiscoveryEngine(db, silent);
    discovery.cacheScore(
      { artworkId: 'aw-rec-1', artistId: 'artist-rec-1', visualQuality: 0.9, artistMomentum: 0.8, marketDemand: 0.7, collectorInterest: 0.6, rarity: 0.5 },
      0.75,
    );
    discovery.cacheScore(
      { artworkId: 'aw-rec-2', artistId: 'artist-rec-2', visualQuality: 0.5, artistMomentum: 0.4, marketDemand: 0.3, collectorInterest: 0.2, rarity: 0.1 },
      0.32,
    );

    const recs = engine.getTopRecommendations(10);
    assert.ok(Array.isArray(recs), 'returns array');
    assert.ok(recs.length >= 2, 'at least 2 recommendations');
    // Should be ranked by discovery_score descending
    assert.ok(recs[0].discovery_score >= recs[1].discovery_score, 'ranked descending');
  });
});
