import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { DiscoveryEngine } from '../../../dist-app/src/services/ace/discoveryEngine.js';
import type { DiscoveryInputs } from '../../../dist-app/src/services/ace/discoveryEngine.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('DiscoveryEngine', () => {
  const baseInputs: DiscoveryInputs = {
    artworkId: 'aw-disc-001',
    artistId: 'artist-disc-001',
    visualQuality: 0.8,
    artistMomentum: 0.7,
    marketDemand: 0.6,
    collectorInterest: 0.5,
    rarity: 0.9,
  };

  it('compute discovery score with known inputs', () => {
    const engine = new DiscoveryEngine(db, silent);
    const result = engine.computeDiscoveryScore(baseInputs);

    // Expected: 0.8*0.30 + 0.7*0.25 + 0.6*0.20 + 0.5*0.15 + 0.9*0.10
    //         = 0.24 + 0.175 + 0.12 + 0.075 + 0.09 = 0.7
    assert.equal(result.artworkId, 'aw-disc-001');
    assert.ok(Math.abs(result.discoveryScore - 0.7) < 0.001, `expected ~0.7, got ${result.discoveryScore}`);
    assert.ok(result.breakdown.visualQuality > 0);
    assert.ok(result.breakdown.rarity > 0);
  });

  it('all-zero inputs -> score 0', () => {
    const engine = new DiscoveryEngine(db, silent);
    const zeroInputs: DiscoveryInputs = {
      artworkId: 'aw-disc-zero',
      artistId: 'artist-disc-zero',
      visualQuality: 0,
      artistMomentum: 0,
      marketDemand: 0,
      collectorInterest: 0,
      rarity: 0,
    };
    const result = engine.computeDiscoveryScore(zeroInputs);

    assert.equal(result.discoveryScore, 0);
  });

  it('cache stores score record', () => {
    const engine = new DiscoveryEngine(db, silent);
    const result = engine.computeDiscoveryScore(baseInputs);
    engine.cacheScore(baseInputs, result.discoveryScore);

    const top = engine.getTopDiscoveries(10);
    const found = top.find((r: any) => r.artwork_id === baseInputs.artworkId);
    assert.ok(found, 'cached score found in DB');
    assert.ok(Math.abs(found.discovery_score - result.discoveryScore) < 0.001);
  });

  it('getTopDiscoveries returns ranked list', () => {
    const engine = new DiscoveryEngine(db, silent);

    // Cache a second score with higher value
    const highInputs: DiscoveryInputs = {
      artworkId: 'aw-disc-high',
      artistId: 'artist-disc-high',
      visualQuality: 1.0,
      artistMomentum: 1.0,
      marketDemand: 1.0,
      collectorInterest: 1.0,
      rarity: 1.0,
    };
    const highResult = engine.computeDiscoveryScore(highInputs);
    engine.cacheScore(highInputs, highResult.discoveryScore);

    const top = engine.getTopDiscoveries(10);
    assert.ok(Array.isArray(top), 'returns array');
    assert.ok(top.length >= 2, 'at least 2 entries');
    // Highest score first
    assert.ok(top[0].discovery_score >= top[1].discovery_score, 'ranked descending');
  });
});
