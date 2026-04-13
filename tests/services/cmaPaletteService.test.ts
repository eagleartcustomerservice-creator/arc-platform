// tests/services/cmaPaletteService.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import type { CmaPaletteService } from '../../src/services/cmaPaletteService.js';

describe('CmaPaletteService', () => {
  let db: InstanceType<typeof Database>;
  let svc: CmaPaletteService;

  before(async () => {
    db = new Database(':memory:');
    db.pragma('journal_mode = WAL');
    db.exec(`
      CREATE TABLE IF NOT EXISTS cma_palette_groups (
        group_id        TEXT PRIMARY KEY,
        name            TEXT NOT NULL,
        owner_person_id TEXT NOT NULL,
        sort_order      INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX IF NOT EXISTS idx_cma_palette_groups_owner
        ON cma_palette_groups (owner_person_id, sort_order ASC);
      CREATE TABLE IF NOT EXISTS cma_palette_swatches (
        swatch_id   TEXT PRIMARY KEY,
        group_id    TEXT NOT NULL REFERENCES cma_palette_groups(group_id) ON DELETE CASCADE,
        hex         TEXT NOT NULL,
        name        TEXT DEFAULT NULL,
        sort_order  INTEGER NOT NULL DEFAULT 0,
        created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX IF NOT EXISTS idx_cma_palette_swatches_group
        ON cma_palette_swatches (group_id, sort_order ASC);
    `);
    const { CmaPaletteService } = await import('../../dist-app/services/cmaPaletteService.js');
    svc = new CmaPaletteService(db);
  });

  after(() => db.close());

  it('creates a palette group', () => {
    const g = svc.createGroup({ name: 'My Palette', owner_person_id: 'person_001' });
    assert.ok(g.group_id.startsWith('pg_'), `group_id should start with pg_, got: ${g.group_id}`);
    assert.equal(g.name, 'My Palette');
    assert.equal(g.owner_person_id, 'person_001');
    assert.equal(g.sort_order, 0);
  });

  it('lists groups for owner', () => {
    const owner = 'person_list_test';
    svc.createGroup({ name: 'Warm', owner_person_id: owner });
    svc.createGroup({ name: 'Cool', owner_person_id: owner });
    const groups = svc.listGroups(owner);
    assert.equal(groups.length, 2);
    const names = groups.map((g) => g.name).sort();
    assert.deepEqual(names, ['Cool', 'Warm']);
  });

  it('updates group name', () => {
    const g = svc.createGroup({ name: 'Original', owner_person_id: 'person_002' });
    const updated = svc.updateGroup(g.group_id, { name: 'Renamed' });
    assert.equal(updated!.name, 'Renamed');
    assert.equal(updated!.group_id, g.group_id);
  });

  it('returns null updating nonexistent group', () => {
    assert.equal(svc.updateGroup('pg_nonexistent', { name: 'X' }), null);
  });

  it('deletes a group and cascades swatches', () => {
    const g = svc.createGroup({ name: 'To Delete', owner_person_id: 'person_003' });
    svc.addSwatch({ group_id: g.group_id, hex: '#ff0000' });
    const deleted = svc.deleteGroup(g.group_id);
    assert.equal(deleted, true);
    assert.equal(db.prepare('SELECT * FROM cma_palette_swatches WHERE group_id = ?').get(g.group_id), undefined);
  });

  it('adds swatches to a group', () => {
    const g = svc.createGroup({ name: 'Swatches', owner_person_id: 'person_004' });
    const sw = svc.addSwatch({ group_id: g.group_id, hex: '#00ff00', name: 'Green' });
    assert.ok(sw.swatch_id.startsWith('sw_'), `swatch_id should start with sw_, got: ${sw.swatch_id}`);
    assert.equal(sw.hex, '#00ff00');
    assert.equal(sw.name, 'Green');
    assert.equal(sw.group_id, g.group_id);
  });

  it('lists swatches for a group in sort order', () => {
    const g = svc.createGroup({ name: 'Ordered', owner_person_id: 'person_005' });
    svc.addSwatch({ group_id: g.group_id, hex: '#aaaaaa', sort_order: 2 });
    svc.addSwatch({ group_id: g.group_id, hex: '#bbbbbb', sort_order: 1 });
    svc.addSwatch({ group_id: g.group_id, hex: '#cccccc', sort_order: 0 });
    const swatches = svc.listSwatches(g.group_id);
    assert.equal(swatches.length, 3);
    assert.equal(swatches[0].hex, '#cccccc');
    assert.equal(swatches[1].hex, '#bbbbbb');
    assert.equal(swatches[2].hex, '#aaaaaa');
  });

  it('removes a swatch', () => {
    const g = svc.createGroup({ name: 'Remove Test', owner_person_id: 'person_006' });
    const sw = svc.addSwatch({ group_id: g.group_id, hex: '#123456' });
    const removed = svc.removeSwatch(sw.swatch_id);
    assert.equal(removed, true);
    assert.equal(svc.listSwatches(g.group_id).length, 0);
  });

  it('returns false removing nonexistent swatch', () => {
    assert.equal(svc.removeSwatch('sw_nonexistent'), false);
  });
});
