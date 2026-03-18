/**
 * EFOS Derivative TIFF Writer — Integration Tests
 *
 * Covers:
 *  1.  writeDerivativeTiffAndFinalizeManifest — produces output TIFF
 *  2.  writeDerivativeTiffAndFinalizeManifest — produces manifest JSON
 *  3.  writeDerivativeTiffAndFinalizeManifest — manifest has correct version
 *  4.  writeDerivativeTiffAndFinalizeManifest — manifest records tiff_sha256
 *  5.  writeDerivativeTiffAndFinalizeManifest — manifest records merkle_root
 *  6.  writeDerivativeTiffAndFinalizeManifest — tiles persisted in DB
 *  7.  writeDerivativeTiffAndFinalizeManifest — job updated to 'done'
 *  8.  writeDerivativeTiffAndFinalizeManifest — job has out_path set
 *  9.  writeDerivativeTiffAndFinalizeManifest — job has manifest_sha256 set
 * 10.  writeDerivativeTiffAndFinalizeManifest — ICC sha256 in manifest
 * 11.  writeDerivativeTiffAndFinalizeManifest — idempotent (resume skips tiles)
 *
 * 11 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';
import { createHash, randomBytes } from 'node:crypto';
import {
  writeDerivativeTiffAndFinalizeManifest,
} from '../../src/efos/derivatives/writeDerivativeTiff.js';

/* ── Helpers ────────────────────────────────────────────────── */

let tmpDir: string;
let db: any;

function sha256Hex(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

/** Create a mock tile source with a simple 2x2 grid */
function mockTileSource(tileW = 64, tileH = 64) {
  const gridW = 2;
  const gridH = 2;
  const pxW = gridW * tileW;
  const pxH = gridH * tileH;

  return {
    async getMeta() {
      return {
        geom: {
          px_w: pxW,
          px_h: pxH,
          tile_w: tileW,
          tile_h: tileH,
          grid_w: gridW,
          grid_h: gridH,
          pixel_type: 'u16_rgb',
        },
      };
    },
    async getTile(coord: { tx: number; ty: number }) {
      const bytes = tileW * tileH * 6; // u16_rgb: 6 bytes/px
      const buf = Buffer.alloc(bytes);
      // Deterministic fill based on coords
      for (let i = 0; i < bytes; i++) {
        buf[i] = (coord.tx + coord.ty * gridW + i) & 0xff;
      }
      return { data: buf, w: tileW, h: tileH };
    },
  };
}

before(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'deriv-tiff-test-'));

  db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = OFF');

  // Create tables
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
      merkle_version TEXT DEFAULT 'resize-merkle.v1',
      out_path TEXT,
      out_sha256 TEXT,
      tiles_finalized_at TEXT,
      manifest_sha256 TEXT,
      manifest_path TEXT,
      finalized_at TEXT
    )
  `);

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

after(async () => {
  db?.close();
  try {
    await fs.rm(tmpDir, { recursive: true, force: true });
  } catch { /* best-effort */ }
});

/* ── Tests ──────────────────────────────────────────────────── */

describe('writeDerivativeTiffAndFinalizeManifest', () => {
  const planHash = sha256Hex('test-plan-1');
  const jobId = 'deriv-job-1';

  before(() => {
    db.prepare(`
      INSERT INTO efos_derivative_jobs
      (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, '{}', 'running', 4, 0, ?, ?)
    `).run(jobId, planHash, new Date().toISOString(), new Date().toISOString());
  });

  let result: any;

  it('1. produces output TIFF', async () => {
    const outPath = path.join(tmpDir, 'deriv-1.tiff');
    result = await writeDerivativeTiffAndFinalizeManifest(db, {
      derivative_job_id: jobId,
      out_path: outPath,
      resizingTileSource: mockTileSource(),
      resize_plan_sha256: planHash,
      kernel: 'bilinear',
      locked_dpi: 300,
    });

    const stat = await fs.stat(outPath);
    assert.ok(stat.size > 0);
  });

  it('2. produces manifest JSON', async () => {
    const manifestPath = result.manifest.path;
    const text = await fs.readFile(manifestPath, 'utf8');
    const manifest = JSON.parse(text);
    assert.ok(manifest);
    assert.equal(manifest.manifest_version, 'efos.derivative.manifest.v1');
  });

  it('3. manifest has correct version', async () => {
    const text = await fs.readFile(result.manifest.path, 'utf8');
    const manifest = JSON.parse(text);
    assert.equal(manifest.manifest_version, 'efos.derivative.manifest.v1');
  });

  it('4. manifest records tiff_sha256', async () => {
    const text = await fs.readFile(result.manifest.path, 'utf8');
    const manifest = JSON.parse(text);
    assert.ok(manifest.output.tiff_sha256);
    assert.equal(manifest.output.tiff_sha256.length, 64);
    assert.equal(manifest.output.tiff_sha256, result.tiff.tiffSha256);
  });

  it('5. manifest records merkle_root', async () => {
    const text = await fs.readFile(result.manifest.path, 'utf8');
    const manifest = JSON.parse(text);
    assert.ok(manifest.tiles.merkle_root_sha256);
    assert.equal(manifest.tiles.merkle_root_sha256.length, 64);
  });

  it('6. tiles persisted in DB', () => {
    const count = db.prepare(
      'SELECT COUNT(*) as cnt FROM efos_derivative_resize_tiles WHERE job_id = ?',
    ).get(jobId).cnt;
    assert.equal(count, 4);
  });

  it('7. job updated to done', () => {
    const job = db.prepare('SELECT status FROM efos_derivative_jobs WHERE job_id = ?').get(jobId);
    assert.equal(job.status, 'done');
  });

  it('8. job has out_path set', () => {
    const job = db.prepare('SELECT out_path FROM efos_derivative_jobs WHERE job_id = ?').get(jobId);
    assert.ok(job.out_path);
    assert.ok(job.out_path.endsWith('.tiff'));
  });

  it('9. job has manifest_sha256 set', () => {
    const job = db.prepare('SELECT manifest_sha256 FROM efos_derivative_jobs WHERE job_id = ?').get(jobId);
    assert.ok(job.manifest_sha256);
    assert.equal(job.manifest_sha256.length, 64);
    assert.equal(job.manifest_sha256, result.manifest.sha256);
  });

  it('10. ICC sha256 in manifest when provided', async () => {
    const jobId2 = 'deriv-job-icc';
    db.prepare(`
      INSERT INTO efos_derivative_jobs
      (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, '{}', 'running', 4, 0, ?, ?)
    `).run(jobId2, sha256Hex('plan-icc'), new Date().toISOString(), new Date().toISOString());

    const outPath = path.join(tmpDir, 'deriv-icc.tiff');
    const icc = Buffer.alloc(128);
    icc.write('acsp', 36);

    const res = await writeDerivativeTiffAndFinalizeManifest(db, {
      derivative_job_id: jobId2,
      out_path: outPath,
      resizingTileSource: mockTileSource(),
      resize_plan_sha256: sha256Hex('plan-icc'),
      kernel: 'bilinear',
      locked_dpi: 300,
      icc_profile_bytes: icc,
    });

    assert.ok(res.tiff.iccSha256);
    assert.equal(res.tiff.iccSha256!.length, 64);

    const text = await fs.readFile(res.manifest.path, 'utf8');
    const manifest = JSON.parse(text);
    assert.equal(manifest.output.icc_sha256, res.tiff.iccSha256);
  });

  it('11. idempotent: resume skips existing tiles in DB', async () => {
    const jobId3 = 'deriv-job-resume';
    db.prepare(`
      INSERT INTO efos_derivative_jobs
      (job_id, plan_hash, plan_json, status, tiles_total, tiles_done, created_at, updated_at)
      VALUES (?, ?, '{}', 'running', 4, 0, ?, ?)
    `).run(jobId3, sha256Hex('plan-resume'), new Date().toISOString(), new Date().toISOString());

    const outPath = path.join(tmpDir, 'deriv-resume.tiff');

    // First run
    const res1 = await writeDerivativeTiffAndFinalizeManifest(db, {
      derivative_job_id: jobId3,
      out_path: outPath,
      resizingTileSource: mockTileSource(),
      resize_plan_sha256: sha256Hex('plan-resume'),
      kernel: 'bilinear',
      locked_dpi: 300,
    });

    // Reset job status (simulate retry)
    db.prepare("UPDATE efos_derivative_jobs SET status = 'running' WHERE job_id = ?").run(jobId3);

    // Second run — tiles already in DB, should skip inserts
    const outPath2 = path.join(tmpDir, 'deriv-resume-2.tiff');
    const res2 = await writeDerivativeTiffAndFinalizeManifest(db, {
      derivative_job_id: jobId3,
      out_path: outPath2,
      resizingTileSource: mockTileSource(),
      resize_plan_sha256: sha256Hex('plan-resume'),
      kernel: 'bilinear',
      locked_dpi: 300,
    });

    // Merkle root should be same since tiles are same
    assert.equal(res1.manifest.merkle_root_sha256, res2.manifest.merkle_root_sha256);

    // Tile count still 4 (not 8 — no duplicates)
    const cnt = db.prepare(
      'SELECT COUNT(*) as cnt FROM efos_derivative_resize_tiles WHERE job_id = ?',
    ).get(jobId3).cnt;
    assert.equal(cnt, 4);
  });
});
