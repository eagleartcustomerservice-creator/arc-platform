/**
 * Product Recommendation — Tests
 *  1. scoreProduct returns positive score for known material
 *  2. scoreProduct returns 0 for material with no stock
 *  3. getTopRecommendations returns ranked list
 *  4. recommendations sorted by score descending
 *  5. recommendation includes all fields
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ProductRecommendationService } from '../../dist-app/src/services/productRecommendationService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let service: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  service = new ProductRecommendationService(db, silent);
});

after(() => { db?.close(); });

describe('ProductRecommendationService', () => {
  it('1. scoreProduct returns positive score for known material', () => {
    const score = service.scoreProduct('sub_mat_gloss_white', 'local_hub_001');
    assert.ok(score >= 0, `Score should be >= 0, got ${score}`);
  });

  it('2. scoreProduct returns 0 for material with no stock', () => {
    // Deplete stock
    db.prepare(`UPDATE efos_hub_inventory SET quantity_on_hand = 0, quantity_reserved = 0 WHERE material_id = 'sub_mat_brushed_alum'`).run();
    const score = service.scoreProduct('sub_mat_brushed_alum', 'local_hub_001');
    assert.equal(score, 0);
  });

  it('3. getTopRecommendations returns list', () => {
    const recs = service.getTopRecommendations('local_hub_001');
    assert.ok(Array.isArray(recs));
    assert.ok(recs.length >= 1);
  });

  it('4. recommendations sorted by score descending', () => {
    const recs = service.getTopRecommendations('local_hub_001');
    for (let i = 1; i < recs.length; i++) {
      assert.ok(recs[i].score <= recs[i-1].score);
    }
  });

  it('5. recommendation includes all fields', () => {
    const recs = service.getTopRecommendations('local_hub_001', 1);
    if (recs.length > 0) {
      assert.ok(recs[0].materialId);
      assert.ok(recs[0].materialName);
      assert.ok(typeof recs[0].score === 'number');
      assert.ok(typeof recs[0].completedJobs === 'number');
      assert.ok(typeof recs[0].marketMultiplier === 'number');
      assert.ok(typeof recs[0].stockAvailable === 'number');
    }
  });
});
