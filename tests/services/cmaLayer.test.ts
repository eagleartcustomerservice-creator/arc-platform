// arc-core/tests/services/cmaLayer.test.ts
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CmaLayerService } from '../../src/services/cmaLayerService.ts';

function makeDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE cma_documents (
      doc_id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'Untitled',
      description TEXT,
      owner_person_id TEXT NOT NULL,
      color_spec_id TEXT,
      pipeline_version TEXT,
      canvas_width_px INTEGER NOT NULL DEFAULT 3000,
      canvas_height_px INTEGER NOT NULL DEFAULT 3000,
      canvas_dpi INTEGER NOT NULL DEFAULT 300,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE cma_layers (
      layer_id          TEXT PRIMARY KEY,
      doc_id            TEXT NOT NULL,
      name              TEXT NOT NULL DEFAULT 'Layer',
      opacity           INTEGER NOT NULL DEFAULT 100,
      blend_mode        TEXT NOT NULL DEFAULT 'normal',
      visible           INTEGER NOT NULL DEFAULT 1,
      sort_order        INTEGER NOT NULL DEFAULT 0,
      layer_type        TEXT NOT NULL DEFAULT 'raster',
      vector_objects    TEXT,
      texture_asset_id  TEXT,
      texture_scale     REAL NOT NULL DEFAULT 1.0,
      texture_offset_x  REAL NOT NULL DEFAULT 0,
      texture_offset_y  REAL NOT NULL DEFAULT 0,
      adjustment_type   TEXT,
      adjustment_params TEXT,
      animation_enabled INTEGER NOT NULL DEFAULT 0,
      animation_timeline TEXT,
      created_at        TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE cma_layer_pixels (
      layer_id   TEXT PRIMARY KEY,
      pixels     BLOB NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
    );
    INSERT INTO cma_documents (doc_id, owner_person_id) VALUES ('doc_1', 'person_1');
  `);
  return db;
}

describe('CmaLayerService', () => {
  let svc: CmaLayerService;
  before(() => { svc = new CmaLayerService(makeDb()); });

  it('upserts and lists layers', () => {
    svc.upsertLayer({ layer_id: 'lyr_1', doc_id: 'doc_1', name: 'Background', sort_order: 0 });
    svc.upsertLayer({ layer_id: 'lyr_2', doc_id: 'doc_1', name: 'Foreground', sort_order: 1 });
    const layers = svc.listLayers('doc_1');
    assert.equal(layers.length, 2);
    assert.equal(layers[0].layer_id, 'lyr_1');
    assert.equal(layers[0].name, 'Background');
  });

  it('updates layer metadata on re-upsert', () => {
    svc.upsertLayer({ layer_id: 'lyr_1', doc_id: 'doc_1', name: 'Background', sort_order: 0 });
    svc.upsertLayer({ layer_id: 'lyr_1', doc_id: 'doc_1', name: 'BG Renamed', opacity: 80, sort_order: 0 });
    const layers = svc.listLayers('doc_1');
    const bg = layers.find(l => l.layer_id === 'lyr_1');
    assert.equal(bg?.name, 'BG Renamed');
    assert.equal(bg?.opacity, 80);
  });

  it('deletes a layer', () => {
    svc.upsertLayer({ layer_id: 'lyr_del', doc_id: 'doc_1', name: 'Delete Me', sort_order: 99 });
    svc.deleteLayer('lyr_del');
    const layers = svc.listLayers('doc_1');
    assert.ok(!layers.find(l => l.layer_id === 'lyr_del'));
  });

  it('upserts and retrieves pixel blob', () => {
    const pixels = Buffer.from([255, 0, 0, 255, 0, 255, 0, 255]); // 2 pixels RGBA
    svc.upsertPixels('lyr_1', pixels);
    const retrieved = svc.getPixels('lyr_1');
    assert.ok(retrieved !== null);
    assert.deepEqual(Array.from(retrieved!), Array.from(pixels));
  });

  it('returns null for missing pixels', () => {
    assert.equal(svc.getPixels('nonexistent'), null);
  });
});
