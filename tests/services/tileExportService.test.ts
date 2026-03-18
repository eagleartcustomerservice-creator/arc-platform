/**
 * Tile Export Service — Tests
 *
 *  1.  exportTile writes a TIFF file
 *  2.  exportAllTiles segments and writes all tiles
 *  3.  getTileManifest lists exported tiles
 *  4.  getTileManifest returns empty for nonexistent job
 *
 * 4 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { TileExportService } from '../../dist-app/src/services/tileExportService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let svc: TileExportService;
const testDir = join(tmpdir(), `tile-exports-test-${Date.now()}`);

before(() => {
  svc = new TileExportService(silent);
  mkdirSync(testDir, { recursive: true });
});

after(() => {
  // Clean up test directory
  try { rmSync(testDir, { recursive: true, force: true }); } catch { /* ok */ }
});

/**
 * Create a test RGB buffer (3 channels) with gradient content.
 */
function createTestBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      buf[idx] = Math.floor((x / width) * 255);     // R: horizontal gradient
      buf[idx + 1] = Math.floor((y / height) * 255); // G: vertical gradient
      buf[idx + 2] = 128;                             // B: constant
    }
  }
  return buf;
}

describe('TileExportService', () => {
  it('1. exportTile writes a TIFF file', async () => {
    const buf = createTestBuffer(16, 16);
    const outPath = join(testDir, 'single_tile.tiff');
    const result = await svc.exportTile(buf, 16, 16, outPath, 'tiff');
    assert.equal(result, outPath);
    assert.ok(existsSync(outPath), 'TIFF file should exist');
  });

  it('2. exportAllTiles segments and writes all tiles', async () => {
    const width = 32;
    const height = 32;
    const tileSize = 16;
    const buf = createTestBuffer(width, height);

    const paths = await svc.exportAllTiles(buf, width, height, tileSize, testDir, 'job-tiles-001', 'tiff');

    // 32/16 = 2 tiles per axis = 4 tiles total
    assert.equal(paths.length, 4);
    for (const p of paths) {
      assert.ok(existsSync(p), `Tile file should exist: ${p}`);
    }
  });

  it('3. getTileManifest lists exported tiles', () => {
    const manifest = svc.getTileManifest('job-tiles-001', testDir);
    assert.equal(manifest.length, 4);
    assert.equal(manifest[0].tileIndex, 0);
    assert.ok(manifest[0].fileName.startsWith('tile_'));
    assert.ok(manifest[0].sizeBytes > 0);
  });

  it('4. getTileManifest returns empty for nonexistent job', () => {
    const manifest = svc.getTileManifest('nonexistent-job', testDir);
    assert.equal(manifest.length, 0);
  });
});
