import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { MarketTrendEngine } from '../../../dist-app/src/services/amie/marketTrendEngine.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => { db?.close(); });

describe('MarketTrendEngine', () => {
  it('rising prices -> direction rising', () => {
    const engine = new MarketTrendEngine(db, silent);
    // Clearly increasing prices
    const result = engine.detectTrend([100, 200, 300, 400, 500]);

    assert.equal(result.direction, 'rising');
    assert.ok(result.slope > 0.01, 'positive slope');
    assert.equal(result.dataPoints, 5);
  });

  it('falling prices -> direction falling', () => {
    const engine = new MarketTrendEngine(db, silent);
    const result = engine.detectTrend([500, 400, 300, 200, 100]);

    assert.equal(result.direction, 'falling');
    assert.ok(result.slope < -0.01, 'negative slope');
    assert.equal(result.dataPoints, 5);
  });

  it('flat prices -> direction stable', () => {
    const engine = new MarketTrendEngine(db, silent);
    const result = engine.detectTrend([100, 100, 100, 100, 100]);

    assert.equal(result.direction, 'stable');
    assert.equal(result.slope, 0);
    assert.equal(result.dataPoints, 5);
  });

  it('empty data -> stable with 0 data points', () => {
    const engine = new MarketTrendEngine(db, silent);
    const result = engine.detectTrend([]);

    assert.equal(result.direction, 'stable');
    assert.equal(result.slope, 0);
    assert.equal(result.dataPoints, 0);
  });
});
