// tests/services/cmaBrushPresetService.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import type { CmaBrushPresetService } from '../../src/services/cmaBrushPresetService.js';

describe('CmaBrushPresetService', () => {
  let db: InstanceType<typeof Database>;
  let svc: CmaBrushPresetService;

  before(async () => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS cma_texture_assets (
        asset_id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
        file_path TEXT NOT NULL, is_builtin INTEGER NOT NULL DEFAULT 1,
        owner_person_id TEXT DEFAULT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE TABLE IF NOT EXISTS cma_brush_presets (
        preset_id       TEXT PRIMARY KEY,
        name            TEXT NOT NULL,
        category        TEXT NOT NULL CHECK(category IN ('pencils','inking','painting','airbrushing','textures')),
        tip_shape       TEXT NOT NULL,
        grain_asset_id  TEXT DEFAULT NULL REFERENCES cma_texture_assets(asset_id),
        params          JSON NOT NULL DEFAULT '{}',
        is_builtin      INTEGER NOT NULL DEFAULT 1,
        owner_person_id TEXT DEFAULT NULL,
        created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX IF NOT EXISTS idx_cma_brush_presets_category
        ON cma_brush_presets (category);
    `);
    const { CmaBrushPresetService } = await import('../../dist-app/services/cmaBrushPresetService.js');
    svc = new CmaBrushPresetService(db);
  });

  after(() => db.close());

  it('creates a custom preset', () => {
    const p = svc.createPreset({
      name: 'My Brush',
      category: 'painting',
      tip_shape: 'circle',
      params: { size: 20, opacity: 80 },
      owner_person_id: 'person_001',
    });
    assert.ok(p.preset_id.startsWith('bp_'), `preset_id should start with bp_, got: ${p.preset_id}`);
    assert.equal(p.name, 'My Brush');
    assert.equal(p.category, 'painting');
    assert.equal(p.is_builtin, 0);
    assert.equal(p.grain_asset_id, null);
    assert.equal(typeof p.params, 'string');
  });

  it('lists all presets', () => {
    const presets = svc.listPresets();
    assert.ok(Array.isArray(presets));
    assert.ok(presets.length >= 1);
  });

  it('filters presets by category', () => {
    svc.createPreset({ name: 'Pencil A', category: 'pencils', tip_shape: 'circle', params: {} });
    svc.createPreset({ name: 'Pencil B', category: 'pencils', tip_shape: 'ellipse', params: {} });
    const pencils = svc.listPresets({ category: 'pencils' });
    assert.ok(pencils.length >= 2);
    assert.ok(pencils.every((p: any) => p.category === 'pencils'));
  });

  it('gets preset by id', () => {
    const created = svc.createPreset({ name: 'Lookup', category: 'inking', tip_shape: 'circle', params: { size: 5 } });
    const fetched = svc.getPreset(created.preset_id);
    assert.equal(fetched.preset_id, created.preset_id);
    assert.equal(fetched.name, 'Lookup');
  });

  it('returns null for missing preset', () => {
    assert.equal(svc.getPreset('bp_nonexistent'), null);
  });

  it('deletes a custom preset', () => {
    const p = svc.createPreset({ name: 'Temp', category: 'textures', tip_shape: 'ellipse', params: {} });
    const deleted = svc.deletePreset(p.preset_id);
    assert.equal(deleted, true);
    assert.equal(svc.getPreset(p.preset_id), null);
  });

  it('cannot delete a builtin preset', () => {
    db.prepare(`
      INSERT INTO cma_brush_presets (preset_id, name, category, tip_shape, params, is_builtin, created_at)
      VALUES ('bp_builtin_test', 'Builtin', 'painting', 'circle', '{}', 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    `).run();
    const deleted = svc.deletePreset('bp_builtin_test');
    assert.equal(deleted, false);
    assert.ok(svc.getPreset('bp_builtin_test') !== null);
  });
});
