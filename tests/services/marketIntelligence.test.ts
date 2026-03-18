/**
 * Market Intelligence — Tests
 *  1. getMarketMultiplier returns 1.0 for default seed
 *  2. updateMultiplier changes effective multiplier
 *  3. getMarketOverview returns all active multipliers
 *  4. seed data: 4 market multiplier records exist
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { MarketIntelligenceService } from '../../dist-app/src/services/marketIntelligenceService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let service: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  service = new MarketIntelligenceService(db, silent);
});

after(() => { db?.close(); });

describe('MarketIntelligenceService', () => {
  it('1. getMarketMultiplier returns 1.0 for default seed', () => {
    const mult = service.getMarketMultiplier('sub_mat_gloss_white');
    assert.equal(mult, 1.0);
  });

  it('2. updateMultiplier changes effective multiplier', () => {
    service.updateMultiplier('sub_mat_gloss_white', 1.2, 1.1);
    const mult = service.getMarketMultiplier('sub_mat_gloss_white');
    assert.ok(Math.abs(mult - 1.32) < 0.01, `Expected ~1.32, got ${mult}`);
  });

  it('3. getMarketOverview returns all active multipliers', () => {
    const overview = service.getMarketOverview();
    assert.ok(Array.isArray(overview));
    assert.ok(overview.length >= 4);
  });

  it('4. seed data: 4 market multiplier records exist', () => {
    const count = db.prepare('SELECT COUNT(*) as c FROM efos_market_multipliers').get().c;
    assert.equal(count, 4);
  });
});
