/**
 * EFOS Derivative Resize — Tile DB Helpers Tests
 *
 * Covers:
 *  1.  tileIdempotencyKeyV1 — returns 64-char hex
 *  2.  tileIdempotencyKeyV1 — deterministic
 *  3.  tileIdempotencyKeyV1 — different planHash = different key
 *  4.  tileIdempotencyKeyV1 — different coords = different key
 *  5.  tileExists — returns false when no row
 *  6.  tileExists — returns true after insert
 *  7.  insertTileResult — inserts and returns true
 *  8.  insertTileResult — duplicate idem_key returns false (idempotent)
 *  9.  getAllTilesOrdered — returns tiles in tile_index order
 * 10.  countTilesForJob — returns correct count
 * 11.  getCompletedTileIndices — returns correct Set
 * 12.  getCompletedTileIndices — empty for unknown job
 *
 * 12 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import {
  tileIdempotencyKeyV1,
  tileExists,
  insertTileResult,
  getAllTilesOrdered,
  countTilesForJob,
  getCompletedTileIndices,
} from '../../src/services/efosResizeTileDb.js';

/* ── Helpers ────────────────────────────────────────────────── */

function sha256Hex(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

function fakeTileHash(n: number): string {
  return sha256Hex(`tile-content-${n}`);
}

function fakeLeafHash(n: number): string {
  return sha256Hex(`leaf-${n}`);
}

/* ── Test DB ────────────────────────────────────────────────── */

let db: any;

before(() => {
  db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = OFF');

  // Create efos_derivative_jobs table
  db.exec(`
    CREATE TABLE IF NOT EXISTS efos_derivative_jobs (
      job_id TEXT PRIMARY KEY,
      plan_hash TEXT NOT NULL,
      plan_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      tiles_total INTEGER NOT NULL DEFAULT 0,
      tiles_done INTEGER NOT NULL DEFAULT 0,
      merkle_root TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `);

  // Create tile persistence table (migration 142)
  db.exec(`
    CREATE TABLE IF NOT EXISTS efos_derivative_resize_tiles (
      tile_id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      idem_key TEXT NOT NULL,
      tile_index INTEGER NOT NULL,
      tx INTEGER NOT NULL,
      ty INTEGER NOT NULL,
      tile_w INTEGER NOT NULL,
      tile_h INTEGER NOT NULL,
      tile_sha256 TEXT NOT NULL CHECK(length(tile_sha256) = 64),
      leaf_hash TEXT NOT NULL CHECK(length(leaf_hash) = 64),
      size_bytes INTEGER NOT NULL CHECK(size_bytes >= 0),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_efos_resize_tiles_idem
      ON efos_derivative_resize_tiles(idem_key);
    CREATE INDEX IF NOT EXISTS idx_efos_resize_tiles_job
      ON efos_derivative_resize_tiles(job_id);
    CREATE INDEX IF NOT EXISTS idx_efos_resize_tiles_job_index
      ON efos_derivative_resize_tiles(job_id, tile_index);
  `);

  // Seed a test job
  db.prepare(`
    INSERT INTO efos_derivative_jobs (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
    VALUES ('job-1', 'plan-hash-1', '{}', 'running', 4, 0, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')
  `).run();
});

after(() => {
  db?.close();
});

/* ── tileIdempotencyKeyV1 ──────────────────────────────────── */

describe('efosResizeTileDb — tileIdempotencyKeyV1', () => {
  it('1. returns 64-char hex', () => {
    const key = tileIdempotencyKeyV1('plan123', 'bilinear', 'u16_rgb', 0, 0);
    assert.equal(key.length, 64);
    assert.match(key, /^[0-9a-f]{64}$/);
  });

  it('2. deterministic', () => {
    const k1 = tileIdempotencyKeyV1('plan123', 'bilinear', 'u16_rgb', 3, 7);
    const k2 = tileIdempotencyKeyV1('plan123', 'bilinear', 'u16_rgb', 3, 7);
    assert.equal(k1, k2);
  });

  it('3. different planHash = different key', () => {
    const k1 = tileIdempotencyKeyV1('plan-A', 'bilinear', 'u16_rgb', 0, 0);
    const k2 = tileIdempotencyKeyV1('plan-B', 'bilinear', 'u16_rgb', 0, 0);
    assert.notEqual(k1, k2);
  });

  it('4. different coords = different key', () => {
    const k1 = tileIdempotencyKeyV1('plan123', 'bilinear', 'u16_rgb', 0, 0);
    const k2 = tileIdempotencyKeyV1('plan123', 'bilinear', 'u16_rgb', 1, 0);
    assert.notEqual(k1, k2);
  });
});

/* ── DB Operations ─────────────────────────────────────────── */

describe('efosResizeTileDb — tileExists', () => {
  it('5. returns false when no row', () => {
    assert.equal(tileExists(db, 'nonexistent-idem-key'), false);
  });

  it('6. returns true after insert', () => {
    const idem = tileIdempotencyKeyV1('plan-hash-1', 'bilinear', 'u16_rgb', 0, 0);
    insertTileResult(db, {
      job_id: 'job-1',
      idem_key: idem,
      tile_index: 0,
      tx: 0,
      ty: 0,
      tile_w: 512,
      tile_h: 512,
      tile_sha256: fakeTileHash(0),
      leaf_hash: fakeLeafHash(0),
      size_bytes: 512 * 512 * 6,
    });
    assert.equal(tileExists(db, idem), true);
  });
});

describe('efosResizeTileDb — insertTileResult', () => {
  it('7. inserts and returns true', () => {
    const idem = tileIdempotencyKeyV1('plan-hash-1', 'bilinear', 'u16_rgb', 1, 0);
    const result = insertTileResult(db, {
      job_id: 'job-1',
      idem_key: idem,
      tile_index: 1,
      tx: 1,
      ty: 0,
      tile_w: 512,
      tile_h: 512,
      tile_sha256: fakeTileHash(1),
      leaf_hash: fakeLeafHash(1),
      size_bytes: 512 * 512 * 6,
    });
    assert.equal(result, true);
  });

  it('8. duplicate idem_key returns false (idempotent)', () => {
    const idem = tileIdempotencyKeyV1('plan-hash-1', 'bilinear', 'u16_rgb', 1, 0);
    const result = insertTileResult(db, {
      job_id: 'job-1',
      idem_key: idem,
      tile_index: 1,
      tx: 1,
      ty: 0,
      tile_w: 512,
      tile_h: 512,
      tile_sha256: fakeTileHash(1),
      leaf_hash: fakeLeafHash(1),
      size_bytes: 512 * 512 * 6,
    });
    assert.equal(result, false);
  });
});

describe('efosResizeTileDb — getAllTilesOrdered', () => {
  before(() => {
    // Insert tiles 2 and 3 in reverse order to test ordering
    insertTileResult(db, {
      job_id: 'job-1',
      idem_key: tileIdempotencyKeyV1('plan-hash-1', 'bilinear', 'u16_rgb', 1, 1),
      tile_index: 3,
      tx: 1,
      ty: 1,
      tile_w: 512,
      tile_h: 512,
      tile_sha256: fakeTileHash(3),
      leaf_hash: fakeLeafHash(3),
      size_bytes: 512 * 512 * 6,
    });
    insertTileResult(db, {
      job_id: 'job-1',
      idem_key: tileIdempotencyKeyV1('plan-hash-1', 'bilinear', 'u16_rgb', 0, 1),
      tile_index: 2,
      tx: 0,
      ty: 1,
      tile_w: 512,
      tile_h: 512,
      tile_sha256: fakeTileHash(2),
      leaf_hash: fakeLeafHash(2),
      size_bytes: 512 * 512 * 6,
    });
  });

  it('9. returns tiles in tile_index order', () => {
    const tiles = getAllTilesOrdered(db, 'job-1');
    assert.equal(tiles.length, 4);
    assert.equal(tiles[0].tile_index, 0);
    assert.equal(tiles[1].tile_index, 1);
    assert.equal(tiles[2].tile_index, 2);
    assert.equal(tiles[3].tile_index, 3);
  });
});

describe('efosResizeTileDb — countTilesForJob', () => {
  it('10. returns correct count', () => {
    assert.equal(countTilesForJob(db, 'job-1'), 4);
  });
});

describe('efosResizeTileDb — getCompletedTileIndices', () => {
  it('11. returns correct Set', () => {
    const indices = getCompletedTileIndices(db, 'job-1');
    assert.equal(indices.size, 4);
    assert.ok(indices.has(0));
    assert.ok(indices.has(1));
    assert.ok(indices.has(2));
    assert.ok(indices.has(3));
  });

  it('12. empty for unknown job', () => {
    const indices = getCompletedTileIndices(db, 'nonexistent-job');
    assert.equal(indices.size, 0);
  });
});
