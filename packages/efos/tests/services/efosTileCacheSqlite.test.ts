/**
 * SqliteTileCacheStore — test suite
 *
 * Covers:
 *   - put() + get() round-trip
 *   - get() miss returns null
 *   - put() idempotency (INSERT OR IGNORE)
 *   - put() stores all fields correctly
 *   - checkpoint() create, upsert, field preservation
 *   - getCheckpoint() miss returns null
 *   - getTilesForJob() ordering, filtering, empty result
 *   - Multiple tiles, realistic URIs
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../../src/db/migrate.js';
import { SqliteTileCacheStore } from '../../src/services/efosTileCacheSqlite.js';

// ── Shared fixtures ────────────────────────────────────────────────────────

let db: any;
let cache: SqliteTileCacheStore;

function makeRecord(overrides: Record<string, unknown> = {}) {
  return {
    job_id: 'job-001',
    idem_key: 'idem-aaa',
    tile_index: 0,
    tx: 0,
    ty: 0,
    tile_w: 512,
    tile_h: 512,
    tile_sha256: 'a'.repeat(64),
    uri: 'file:///tmp/tiles/00000000_aaaaaaaaaaaa.rgb8.bin',
    size_bytes: 786432,
    ...overrides,
  };
}

before(() => {
  db = migrate();
  db.pragma('foreign_keys = OFF');
  cache = new SqliteTileCacheStore(db);
});

after(() => db.close());

beforeEach(() => {
  db.prepare('DELETE FROM efos_job_tile_checkpoint').run();
  db.prepare('DELETE FROM efos_job_tiles').run();
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('SqliteTileCacheStore', () => {
  it('put() + get() round-trip returns correct record', () => {
    const rec = makeRecord();
    cache.put(rec);
    const got = cache.get('idem-aaa');
    assert.ok(got, 'expected a record');
    assert.equal(got.idem_key, 'idem-aaa');
    assert.equal(got.job_id, 'job-001');
    assert.equal(got.tile_index, 0);
    assert.equal(got.tx, 0);
    assert.equal(got.ty, 0);
    assert.equal(got.tile_sha256, 'a'.repeat(64));
  });

  it('get() returns null for missing idem_key', () => {
    const got = cache.get('nonexistent-key');
    assert.equal(got, null);
  });

  it('put() with duplicate idem_key is idempotent (no error)', () => {
    const rec = makeRecord({ idem_key: 'idem-dup' });
    cache.put(rec);
    // Second insert with same idem_key should not throw
    assert.doesNotThrow(() => {
      cache.put(rec);
    });
    // Only one record should exist
    const tiles = cache.getTilesForJob('job-001');
    const dupes = tiles.filter((t: any) => t.idem_key === 'idem-dup');
    assert.equal(dupes.length, 1);
  });

  it('put() stores all fields correctly', () => {
    const rec = makeRecord({
      idem_key: 'idem-full',
      tx: 3,
      ty: 5,
      tile_w: 256,
      tile_h: 128,
      tile_sha256: 'b'.repeat(64),
      uri: 'file:///var/tiles/test.rgb8.bin',
      size_bytes: 98304,
      tile_index: 7,
    });
    cache.put(rec);
    const got = cache.get('idem-full')!;
    assert.equal(got.tx, 3);
    assert.equal(got.ty, 5);
    assert.equal(got.tile_w, 256);
    assert.equal(got.tile_h, 128);
    assert.equal(got.tile_sha256, 'b'.repeat(64));
    assert.equal(got.uri, 'file:///var/tiles/test.rgb8.bin');
    assert.equal(got.size_bytes, 98304);
    assert.equal(got.tile_index, 7);
    // tile_id and created_at should be auto-generated
    assert.ok(got.tile_id, 'tile_id should be auto-generated');
    assert.ok(got.created_at, 'created_at should be auto-generated');
  });

  it('checkpoint() creates new checkpoint', () => {
    cache.checkpoint('job-cp-1', 5, 16, '/tmp/cache/job-cp-1');
    const cp = cache.getCheckpoint('job-cp-1');
    assert.ok(cp);
    assert.equal(cp.next_tile_index, 5);
    assert.equal(cp.total_tiles, 16);
    assert.equal(cp.cache_dir, '/tmp/cache/job-cp-1');
  });

  it('checkpoint() updates existing checkpoint (upsert)', () => {
    cache.checkpoint('job-cp-2', 2, 10, '/tmp/cache/job-cp-2');
    cache.checkpoint('job-cp-2', 7, 10, '/tmp/cache/job-cp-2');
    const cp = cache.getCheckpoint('job-cp-2');
    assert.ok(cp);
    assert.equal(cp.next_tile_index, 7, 'should reflect updated value');
    assert.equal(cp.total_tiles, 10);
  });

  it('getCheckpoint() returns null for missing job', () => {
    const cp = cache.getCheckpoint('nonexistent-job');
    assert.equal(cp, null);
  });

  it('getCheckpoint() returns correct fields', () => {
    cache.checkpoint('job-cp-3', 12, 25, '/data/tiles/job-cp-3');
    const cp = cache.getCheckpoint('job-cp-3')!;
    assert.equal(typeof cp.next_tile_index, 'number');
    assert.equal(typeof cp.total_tiles, 'number');
    assert.equal(typeof cp.cache_dir, 'string');
    assert.equal(cp.next_tile_index, 12);
    assert.equal(cp.total_tiles, 25);
    assert.equal(cp.cache_dir, '/data/tiles/job-cp-3');
  });

  it('getTilesForJob() returns tiles ordered by tile_index ascending', () => {
    // Insert in reverse order
    cache.put(makeRecord({ idem_key: 'idem-ord-3', tile_index: 3 }));
    cache.put(makeRecord({ idem_key: 'idem-ord-1', tile_index: 1 }));
    cache.put(makeRecord({ idem_key: 'idem-ord-0', tile_index: 0 }));
    cache.put(makeRecord({ idem_key: 'idem-ord-2', tile_index: 2 }));

    const tiles = cache.getTilesForJob('job-001');
    assert.equal(tiles.length, 4);
    assert.deepEqual(
      tiles.map((t: any) => t.tile_index),
      [0, 1, 2, 3],
    );
  });

  it('getTilesForJob() returns empty array for unknown job', () => {
    const tiles = cache.getTilesForJob('no-such-job');
    assert.ok(Array.isArray(tiles));
    assert.equal(tiles.length, 0);
  });

  it('multiple tiles with different idem_keys all stored', () => {
    for (let i = 0; i < 6; i++) {
      cache.put(makeRecord({
        idem_key: `idem-multi-${i}`,
        tile_index: i,
        tx: i % 3,
        ty: Math.floor(i / 3),
      }));
    }
    const tiles = cache.getTilesForJob('job-001');
    assert.equal(tiles.length, 6);
  });

  it('getTilesForJob only returns tiles for the specified job_id', () => {
    cache.put(makeRecord({ job_id: 'job-A', idem_key: 'idem-A-0', tile_index: 0 }));
    cache.put(makeRecord({ job_id: 'job-A', idem_key: 'idem-A-1', tile_index: 1 }));
    cache.put(makeRecord({ job_id: 'job-B', idem_key: 'idem-B-0', tile_index: 0 }));

    const tilesA = cache.getTilesForJob('job-A');
    const tilesB = cache.getTilesForJob('job-B');
    assert.equal(tilesA.length, 2);
    assert.equal(tilesB.length, 1);
    assert.ok(tilesA.every((t: any) => t.job_id === 'job-A'));
    assert.ok(tilesB.every((t: any) => t.job_id === 'job-B'));
  });

  it('checkpoint preserves cache_dir and total_tiles on update', () => {
    cache.checkpoint('job-cp-4', 0, 100, '/mnt/data/cache');
    cache.checkpoint('job-cp-4', 50, 100, '/mnt/data/cache');
    const cp = cache.getCheckpoint('job-cp-4')!;
    assert.equal(cp.cache_dir, '/mnt/data/cache');
    assert.equal(cp.total_tiles, 100);
    assert.equal(cp.next_tile_index, 50);
  });

  it('put() and get() work with realistic file:// URIs', () => {
    const realisticUri = 'file:///var/efos/cache/job-xyz/00000042_a1b2c3d4e5f6.rgb8.bin';
    cache.put(makeRecord({
      idem_key: 'idem-uri-test',
      uri: realisticUri,
    }));
    const got = cache.get('idem-uri-test')!;
    assert.equal(got.uri, realisticUri);
  });
});
