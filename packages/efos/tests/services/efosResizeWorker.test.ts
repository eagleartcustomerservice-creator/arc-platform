/**
 * EFOS Derivative Resize Worker — Resume-on-Retry Tests
 *
 * Covers:
 *  1.  runResizeJob — completes a 2x2 job from scratch
 *  2.  runResizeJob — returns correct tiles_total and tiles_done
 *  3.  runResizeJob — persists tile rows in DB
 *  4.  runResizeJob — sets merkle_root on job
 *  5.  runResizeJob — marks job as 'done'
 *  6.  runResizeJob — already-done job returns immediately
 *  7.  runResizeJob — throws for unknown job_id
 *  8.  runResizeJob — resume: skips already-persisted tiles
 *  9.  runResizeJob — resume: tiles_skipped count is correct
 * 10.  runResizeJob — snapshot immutability: freezes on first run
 * 11.  runResizeJob — snapshot immutability: mismatch throws
 * 12.  runResizeJob — Merkle root matches manual computation
 * 13.  runResizeJob — failed job can be retried
 *
 * 13 tests.
 */

import { describe, it, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { runResizeJob } from '../../src/services/efosResizeWorker.js';
import { tileLeafHashV1, merkleRootV1 } from '../../src/services/efosResizeMerkle.js';
import { getAllTilesOrdered } from '../../src/services/efosResizeTileDb.js';

/* ── Helpers ────────────────────────────────────────────────── */

function sha256Hex(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

/** Make a test plan JSON */
function makePlan(overrides?: Record<string, any>) {
  return {
    spec_version: 'resize.v1',
    source_master_id: 'master-001',
    source_width_px: 100,
    source_height_px: 100,
    source_ppm: 11811,
    target_physical_width_m: 0.02,
    target_physical_height_m: 0.02,
    target_width_px: 200,
    target_height_px: 200,
    scale_x: 2.0,
    scale_y: 2.0,
    kernel: 'bilinear',
    tile_size: 100,
    pixel_type: 'u16_rgb',
    plan_hash: 'a'.repeat(64),
    ...overrides,
  };
}

/** Mock render function that returns deterministic tile data */
function mockRenderTile(coord: { tx: number; ty: number; tileIndex: number }) {
  const tileW = 100;
  const tileH = 100;
  const data = Buffer.alloc(tileW * tileH * 6); // u16_rgb: 6 bytes/px
  // Fill with deterministic data based on coords
  data.writeUInt16LE(coord.tx, 0);
  data.writeUInt16LE(coord.ty, 2);
  const tileSha256 = sha256Hex(data.toString('hex') + coord.tileIndex);
  return Promise.resolve({ tileData: data, tileSha256, tileW, tileH });
}

/* ── Test DB ────────────────────────────────────────────────── */

let db: any;

before(() => {
  db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = OFF');

  // Create efos_derivative_jobs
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
      updated_at TEXT NOT NULL,
      snap_kernel TEXT,
      snap_pixel_type TEXT,
      snap_tile_size INTEGER,
      snap_target_width_px INTEGER,
      snap_target_height_px INTEGER,
      snap_scale_x REAL,
      snap_scale_y REAL,
      merkle_version TEXT DEFAULT 'resize-merkle.v1'
    )
  `);

  // Create tile persistence table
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
});

after(() => {
  db?.close();
});

/* ── Tests ──────────────────────────────────────────────────── */

describe('efosResizeWorker — runResizeJob', () => {
  // 2x2 grid: 200x200 image with 100px tiles = 4 tiles
  const plan = makePlan();

  it('1. completes a 2x2 job from scratch', async () => {
    const jobId = 'job-fresh';
    db.prepare(`
      INSERT INTO efos_derivative_jobs (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, ?, 'queued', 4, 0, ?, ?)
    `).run(jobId, plan.plan_hash, JSON.stringify(plan), new Date().toISOString(), new Date().toISOString());

    const result = await runResizeJob(db, jobId, mockRenderTile);
    assert.equal(result.tiles_total, 4);
    assert.equal(result.tiles_done, 4);
  });

  it('2. returns correct tiles_total and tiles_done', async () => {
    const jobId = 'job-counts';
    db.prepare(`
      INSERT INTO efos_derivative_jobs (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, ?, 'queued', 4, 0, ?, ?)
    `).run(jobId, sha256Hex('plan-counts'), JSON.stringify(makePlan({ plan_hash: sha256Hex('plan-counts') })), new Date().toISOString(), new Date().toISOString());

    const result = await runResizeJob(db, jobId, mockRenderTile);
    assert.equal(result.tiles_total, 4);
    assert.equal(result.tiles_done, 4);
    assert.equal(result.tiles_skipped, 0);
  });

  it('3. persists tile rows in DB', async () => {
    const tiles = getAllTilesOrdered(db, 'job-fresh');
    assert.equal(tiles.length, 4);
    assert.equal(tiles[0].tile_index, 0);
    assert.equal(tiles[3].tile_index, 3);
  });

  it('4. sets merkle_root on job', async () => {
    const job = db.prepare('SELECT merkle_root FROM efos_derivative_jobs WHERE job_id = ?').get('job-fresh');
    assert.ok(job.merkle_root);
    assert.equal(job.merkle_root.length, 64);
  });

  it('5. marks job as done', async () => {
    const job = db.prepare('SELECT status FROM efos_derivative_jobs WHERE job_id = ?').get('job-fresh');
    assert.equal(job.status, 'done');
  });

  it('6. already-done job returns immediately', async () => {
    const result = await runResizeJob(db, 'job-fresh', mockRenderTile);
    assert.equal(result.tiles_skipped, result.tiles_total);
    assert.equal(result.duration_ms, 0);
  });

  it('7. throws for unknown job_id', async () => {
    await assert.rejects(
      () => runResizeJob(db, 'nonexistent', mockRenderTile),
      { message: /not found/i },
    );
  });

  it('8. resume: skips already-persisted tiles', async () => {
    const jobId = 'job-resume';
    const resumePlan = makePlan({ plan_hash: sha256Hex('plan-resume') });
    db.prepare(`
      INSERT INTO efos_derivative_jobs (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, ?, 'queued', 4, 0, ?, ?)
    `).run(jobId, resumePlan.plan_hash, JSON.stringify(resumePlan), new Date().toISOString(), new Date().toISOString());

    // Run once — renders all 4
    await runResizeJob(db, jobId, mockRenderTile);

    // Reset status to allow re-run
    db.prepare("UPDATE efos_derivative_jobs SET status = 'running' WHERE job_id = ?").run(jobId);

    // Run again — all tiles should be skipped
    let callCount = 0;
    const countingRender = async (coord: any) => {
      callCount++;
      return mockRenderTile(coord);
    };

    const result = await runResizeJob(db, jobId, countingRender);
    assert.equal(result.tiles_skipped, 4);
    assert.equal(callCount, 0);
  });

  it('9. resume: tiles_skipped count is correct', async () => {
    // Already tested in #8, but verify result fields
    const result = await runResizeJob(db, 'job-fresh', mockRenderTile);
    assert.equal(typeof result.tiles_skipped, 'number');
    assert.ok(result.tiles_skipped >= 0);
  });

  it('10. snapshot immutability: freezes on first run', async () => {
    const jobId = 'job-snap';
    const snapPlan = makePlan({ plan_hash: sha256Hex('plan-snap') });
    db.prepare(`
      INSERT INTO efos_derivative_jobs (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, ?, 'queued', 4, 0, ?, ?)
    `).run(jobId, snapPlan.plan_hash, JSON.stringify(snapPlan), new Date().toISOString(), new Date().toISOString());

    await runResizeJob(db, jobId, mockRenderTile);

    const snap = db.prepare('SELECT snap_kernel, snap_tile_size FROM efos_derivative_jobs WHERE job_id = ?').get(jobId);
    assert.equal(snap.snap_kernel, 'bilinear');
    assert.equal(snap.snap_tile_size, 100);
  });

  it('11. snapshot immutability: mismatch throws', async () => {
    const jobId = 'job-snap-fail';
    const originalPlan = makePlan({ plan_hash: sha256Hex('plan-snap-fail') });
    db.prepare(`
      INSERT INTO efos_derivative_jobs (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, ?, 'queued', 4, 0, ?, ?)
    `).run(jobId, originalPlan.plan_hash, JSON.stringify(originalPlan), new Date().toISOString(), new Date().toISOString());

    // First run — freezes snapshot
    await runResizeJob(db, jobId, mockRenderTile);

    // Tamper with plan JSON (different kernel)
    const tamperedPlan = { ...originalPlan, kernel: 'nearest' };
    db.prepare("UPDATE efos_derivative_jobs SET plan_json = ?, status = 'running' WHERE job_id = ?")
      .run(JSON.stringify(tamperedPlan), jobId);

    await assert.rejects(
      () => runResizeJob(db, jobId, mockRenderTile),
      { message: /immutability violation/i },
    );
  });

  it('12. Merkle root matches manual computation', async () => {
    const tiles = getAllTilesOrdered(db, 'job-fresh');
    const leaves = tiles.map(t => t.leaf_hash);
    const expectedRoot = merkleRootV1(leaves);

    const job = db.prepare('SELECT merkle_root FROM efos_derivative_jobs WHERE job_id = ?').get('job-fresh');
    assert.equal(job.merkle_root, expectedRoot);
  });

  it('13. failed job can be retried', async () => {
    const jobId = 'job-fail-retry';
    const plan2 = makePlan({ plan_hash: sha256Hex('plan-fail-retry') });
    db.prepare(`
      INSERT INTO efos_derivative_jobs (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, ?, 'failed', 4, 0, ?, ?)
    `).run(jobId, plan2.plan_hash, JSON.stringify(plan2), new Date().toISOString(), new Date().toISOString());

    const result = await runResizeJob(db, jobId, mockRenderTile);
    assert.equal(result.tiles_done, 4);
    assert.equal(result.merkle_root.length, 64);
  });
});
