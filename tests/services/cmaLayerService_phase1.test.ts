// tests/services/cmaLayerService_phase1.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CmaLayerService } from '../../src/services/cmaLayerService.ts';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

function buildTestDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = OFF');
  // Run all CMA-related migrations in order
  const migDir = join(process.cwd(), 'db/migrations');
  const files = readdirSync(migDir)
    .filter(f => /^4[34]\d_cma|^44[0-9]_cma|^4[45]\d_cma/.test(f))
    .sort();
  for (const f of files) {
    db.exec(readFileSync(join(migDir, f), 'utf8'));
  }
  return db;
}

describe('CmaLayerService — Phase 1 layer_type fields', () => {
  let db: ReturnType<typeof buildTestDb>;
  let svc: CmaLayerService;

  before(() => {
    db = buildTestDb();
    svc = new CmaLayerService(db);
    // Insert a parent document so FK constraints don't fire
    db.prepare(`INSERT INTO cma_documents (doc_id, title, owner_person_id, canvas_width_px, canvas_height_px, canvas_dpi, status, created_at, updated_at)
      VALUES ('doc1','Test','person1',3000,3000,300,'active', datetime('now'), datetime('now'))`).run();
  });

  after(() => db.close());

  it('upserts a raster layer (default type)', () => {
    const row = svc.upsertLayer({ layer_id: 'lyr1', doc_id: 'doc1' });
    assert.equal(row.layer_type, 'raster');
    assert.equal(row.animation_enabled, 0);
    assert.equal(row.animation_timeline, null);
  });

  it('upserts a vector layer with vector_objects JSON', () => {
    const objects = JSON.stringify([{ id: 'obj1', type: 'rect', x: 0, y: 0 }]);
    const row = svc.upsertLayer({
      layer_id: 'lyr2', doc_id: 'doc1',
      layer_type: 'vector',
      vector_objects: objects,
    });
    assert.equal(row.layer_type, 'vector');
    assert.equal(row.vector_objects, objects);
  });

  it('upserts a texture layer with asset config', () => {
    const row = svc.upsertLayer({
      layer_id: 'lyr3', doc_id: 'doc1',
      layer_type: 'texture',
      texture_asset_id: 'asset-canvas-weave',
      texture_scale: 2.0,
      texture_offset_x: 0.1,
      texture_offset_y: 0.2,
    });
    assert.equal(row.layer_type, 'texture');
    assert.equal(row.texture_asset_id, 'asset-canvas-weave');
    assert.equal(row.texture_scale, 2.0);
  });

  it('upserts an adjustment layer with type + params', () => {
    const params = JSON.stringify({ blackPoint: 0, whitePoint: 255, gamma: 1.0 });
    const row = svc.upsertLayer({
      layer_id: 'lyr4', doc_id: 'doc1',
      layer_type: 'adjustment',
      adjustment_type: 'levels',
      adjustment_params: params,
    });
    assert.equal(row.layer_type, 'adjustment');
    assert.equal(row.adjustment_type, 'levels');
    assert.equal(row.adjustment_params, params);
  });

  it('sets animation_enabled and animation_timeline', () => {
    const timeline = JSON.stringify({ duration_ms: 8000, loop: true, keyframes: [] });
    const row = svc.upsertLayer({
      layer_id: 'lyr5', doc_id: 'doc1',
      animation_enabled: 1,
      animation_timeline: timeline,
    });
    assert.equal(row.animation_enabled, 1);
    assert.equal(row.animation_timeline, timeline);
  });
});
