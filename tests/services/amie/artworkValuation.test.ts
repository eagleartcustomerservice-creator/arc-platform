import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ArtworkValuationEngine } from '../../../dist-app/src/services/amie/artworkValuationEngine.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('ArtworkValuationEngine', () => {
  const artworkId = 'aw-val-001';

  it('estimate value with demand factor increases price', () => {
    const engine = new ArtworkValuationEngine(db, silent);
    const baseCents = 50000; // $500

    const noFactor = engine.estimateValue(artworkId, baseCents, 0, 0);
    const withDemand = engine.estimateValue(artworkId, baseCents, 0.5, 0);

    assert.equal(noFactor.estimatedValueCents, baseCents);
    assert.ok(withDemand.estimatedValueCents > baseCents, 'demand increases value');
    // 50000 * (1 + 0.5) = 75000
    assert.equal(withDemand.estimatedValueCents, 75000);
  });

  it('estimate with zero factors returns base price', () => {
    const engine = new ArtworkValuationEngine(db, silent);
    const val = engine.estimateValue('aw-val-002', 20000, 0, 0);

    assert.equal(val.estimatedValueCents, 20000);
    assert.equal(val.demandFactor, 0);
    assert.equal(val.artistGrowthFactor, 0);
  });

  it('cache stores valuation record', () => {
    const engine = new ArtworkValuationEngine(db, silent);
    const val = engine.estimateValue(artworkId, 30000, 0.2, 0.1);
    engine.cacheValuation(val);

    const cached = engine.getLatestValuation(artworkId);
    assert.ok(cached, 'cached record exists');
    assert.equal(cached.artwork_id, artworkId);
    assert.equal(cached.estimated_value_cents, val.estimatedValueCents);
    assert.equal(cached.demand_factor, 0.2);
  });

  it('liquidity score computed from provenance events', () => {
    const engine = new ArtworkValuationEngine(db, silent);
    const artId = 'aw-val-liq-001';

    // No events yet: liquidity = 0
    const liq0 = engine.computeLiquidityScore(artId);
    assert.equal(liq0, 0);

    // Insert 3 transfer events
    for (let i = 0; i < 3; i++) {
      db.prepare(`INSERT INTO ave_provenance_ledger (ledger_id, artwork_id, event_type, from_entity, to_entity)
        VALUES (?, ?, 'transfer', 'seller', 'buyer')`).run(`ledger-liq-${i}`, artId);
    }

    const liq3 = engine.computeLiquidityScore(artId);
    // 3 / 5 = 0.6
    assert.equal(liq3, 0.6);
  });
});
