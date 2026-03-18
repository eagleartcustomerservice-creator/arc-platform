/**
 * RipTileSourceCached — test suite
 *
 * Covers:
 *   - Tile count and canonical order for various image sizes
 *   - Tile rect correctness (tx, ty, x0, y0, w, h)
 *   - Tile byte length verification
 *   - Disk persistence and DB record creation
 *   - Checkpoint tracking
 *   - Determinism (identical SHA-256 across runs)
 *   - Resume from partially cached state
 *   - Cache-only replay (no decode calls)
 *   - Event emission (strip_cache_status, strip_decoded, strip_done)
 *   - Edge tiles (non-divisible image dimensions)
 *   - Single tile (image == tile size)
 *   - Tile byte content validity
 *   - Cache integrity (corruption detection)
 *   - Idem key determinism
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { migrate } from '../../../../src/db/migrate.js';
import { Rgb8ToRgb16StripAdapter } from '../../src/services/efosDecoder.js';
import { SqliteTileCacheStore } from '../../src/services/efosTileCacheSqlite.js';
import { RipTileSourceCached } from '../../src/services/efosRipTileSource.js';
import type { DecodedImage, EventSink, RipTileSourceConfig, TileRgb8 } from '../../src/types/efosRip.js';

// ── Helpers ────────────────────────────────────────────────────────────────

let db: any;
let tmpDir: string;

/** Build a deterministic RGB8 test image buffer. */
function buildTestImage(width: number, height: number): DecodedImage {
  const channels = 3;
  const pixels = Buffer.alloc(width * height * channels);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const idx = (row * width + col) * channels;
      const v = (row * width + col) % 256;
      pixels[idx] = v;           // R
      pixels[idx + 1] = v;       // G
      pixels[idx + 2] = v;       // B
    }
  }
  return { pixels, width, height, channels: 3, bitDepth: 8, format: 'raw-rgb8' };
}

function makeConfig(overrides: Partial<RipTileSourceConfig> = {}): RipTileSourceConfig {
  return {
    job_id: 'test-job-001',
    job_hash: 'test-hash:test-spec:engine-001:error_diffusion_v1',
    input_sha256: 'test-input-sha',
    job_spec_hash: 'test-spec-hash',
    engine_build_id: 'engine-001',
    screening_version: 'error_diffusion_v1',
    cache_dir: tmpDir,
    tile_w: 10,
    tile_h: 10,
    color_mode: 'identity' as const,
    policy_hash: 'test-policy',
    ...overrides,
  };
}

/** Collect all tiles from async generator. */
async function collectTiles(source: RipTileSourceCached): Promise<TileRgb8[]> {
  const tiles: TileRgb8[] = [];
  for await (const tile of source.tiles()) {
    tiles.push(tile);
  }
  return tiles;
}

/** SHA-256 hex of bytes. */
function sha256Bytes(buf: Uint8Array): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/** SHA-256 hex of string (matches sha256HexString in efosCryptoUtil). */
function sha256Str(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

/** Simple event collector implementing EventSink. */
function createEventCollector(): { sink: EventSink; events: Array<{ type: string; details: Record<string, unknown> }> } {
  const events: Array<{ type: string; details: Record<string, unknown> }> = [];
  const sink: EventSink = {
    async emit(type: string, details: Record<string, unknown>) {
      events.push({ type, details });
    },
  };
  return { sink, events };
}

// ── Setup / Teardown ──────────────────────────────────────────────────────

before(() => {
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => db.close());

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-tile-src-'));
  db.prepare('DELETE FROM efos_job_tile_checkpoint').run();
  db.prepare('DELETE FROM efos_job_tiles').run();
});

// ── Tests ──────────────────────────────────────────────────────────────────

describe('RipTileSourceCached', () => {
  it('generates correct number of tiles (20x20 image, 10x10 tiles = 4)', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);

    const tiles = await collectTiles(src);
    assert.equal(tiles.length, 4);
  });

  it('tiles are yielded in canonical order (ty=0/tx=0, ty=0/tx=1, ty=1/tx=0, ty=1/tx=1)', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);

    const tiles = await collectTiles(src);
    const order = tiles.map(t => [t.rect.ty, t.rect.tx]);
    assert.deepEqual(order, [[0, 0], [0, 1], [1, 0], [1, 1]]);
  });

  it('each tile has correct rect (tx, ty, x0, y0, w, h)', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);

    const tiles = await collectTiles(src);
    // Tile 0: (tx=0, ty=0, x0=0, y0=0, w=10, h=10)
    assert.deepEqual(tiles[0].rect, { tx: 0, ty: 0, x0: 0, y0: 0, w: 10, h: 10 });
    // Tile 1: (tx=1, ty=0, x0=10, y0=0, w=10, h=10)
    assert.deepEqual(tiles[1].rect, { tx: 1, ty: 0, x0: 10, y0: 0, w: 10, h: 10 });
    // Tile 2: (tx=0, ty=1, x0=0, y0=10, w=10, h=10)
    assert.deepEqual(tiles[2].rect, { tx: 0, ty: 1, x0: 0, y0: 10, w: 10, h: 10 });
    // Tile 3: (tx=1, ty=1, x0=10, y0=10, w=10, h=10)
    assert.deepEqual(tiles[3].rect, { tx: 1, ty: 1, x0: 10, y0: 10, w: 10, h: 10 });
  });

  it('each tile has bytes of correct length (tile_w * tile_h * 3)', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);

    const tiles = await collectTiles(src);
    for (const tile of tiles) {
      assert.equal(tile.bytes.length, tile.rect.w * tile.rect.h * 3);
    }
  });

  it('after generation, tile files exist on disk in cache_dir', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);

    await collectTiles(src);

    const files = fs.readdirSync(tmpDir).filter(f => f.endsWith('.rgb8.bin'));
    assert.equal(files.length, 4, 'should have 4 tile files on disk');
  });

  it('after generation, DB has 4 tile records (getTilesForJob)', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);

    await collectTiles(src);

    const records = cache.getTilesForJob('test-job-001');
    assert.equal(records.length, 4);
  });

  it('after generation, checkpoint shows next_tile_index = 4', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);

    await collectTiles(src);

    const cp = cache.getCheckpoint('test-job-001');
    assert.ok(cp);
    assert.equal(cp.next_tile_index, 4);
    assert.equal(cp.total_tiles, 4);
  });

  it('determinism: generating tiles twice with same config produces identical SHA-256 hashes', async () => {
    const img1 = buildTestImage(20, 20);
    const decoder1 = new Rgb8ToRgb16StripAdapter(img1);
    const cache1 = new SqliteTileCacheStore(db);
    const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-det1-'));
    const cfg1 = makeConfig({ job_id: 'det-job-1', cache_dir: dir1 });
    const src1 = new RipTileSourceCached(decoder1, cache1, cfg1);
    const tiles1 = await collectTiles(src1);
    const hashes1 = tiles1.map(t => sha256Bytes(t.bytes));

    // Clear DB for second run
    db.prepare('DELETE FROM efos_job_tile_checkpoint').run();
    db.prepare('DELETE FROM efos_job_tiles').run();

    const img2 = buildTestImage(20, 20);
    const decoder2 = new Rgb8ToRgb16StripAdapter(img2);
    const cache2 = new SqliteTileCacheStore(db);
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-det2-'));
    const cfg2 = makeConfig({ job_id: 'det-job-2', cache_dir: dir2 });
    const src2 = new RipTileSourceCached(decoder2, cache2, cfg2);
    const tiles2 = await collectTiles(src2);
    const hashes2 = tiles2.map(t => sha256Bytes(t.bytes));

    assert.deepEqual(hashes1, hashes2, 'same input should produce identical tile hashes');
  });

  it('resume: pre-populate cache with first 2 tiles, verify all 4 tiles yield correctly', async () => {
    // First: generate all 4 tiles to get the reference data
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);
    const allTiles = await collectTiles(src);
    assert.equal(allTiles.length, 4);

    // Collect reference hashes and DB records
    const refHashes = allTiles.map(t => sha256Bytes(t.bytes));
    const dbRecords = cache.getTilesForJob('test-job-001');

    // Clear DB, keep only first 2 tiles
    db.prepare('DELETE FROM efos_job_tile_checkpoint').run();
    db.prepare('DELETE FROM efos_job_tiles').run();

    // Remove all tile files from the original cache_dir
    const oldFiles = fs.readdirSync(tmpDir).filter(f => f.endsWith('.rgb8.bin'));
    for (const f of oldFiles) fs.unlinkSync(path.join(tmpDir, f));

    // Write first 2 tiles back to a new cache dir and insert DB records
    const resumeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-resume-'));
    for (let i = 0; i < 2; i++) {
      const rec = dbRecords[i];
      const tileBytes = allTiles[i].bytes;
      const filePath = path.join(resumeDir, `${i.toString().padStart(8, '0')}_${rec.tile_sha256.substring(0, 12)}.rgb8.bin`);
      fs.writeFileSync(filePath, tileBytes);

      cache.put({
        job_id: 'test-job-001',
        idem_key: rec.idem_key,
        tile_index: rec.tile_index,
        tx: rec.tx,
        ty: rec.ty,
        tile_w: rec.tile_w,
        tile_h: rec.tile_h,
        tile_sha256: rec.tile_sha256,
        uri: `file://${filePath}`,
        size_bytes: tileBytes.length,
      });
    }
    cache.checkpoint('test-job-001', 2, 4, resumeDir);

    // Resume: create new source with same config pointing to new dir
    const img2 = buildTestImage(20, 20);
    const decoder2 = new Rgb8ToRgb16StripAdapter(img2);
    const cfg2 = makeConfig({ cache_dir: resumeDir });
    const src2 = new RipTileSourceCached(decoder2, cache, cfg2);
    const resumedTiles = await collectTiles(src2);

    assert.equal(resumedTiles.length, 4, 'should yield all 4 tiles');
    const resumedHashes = resumedTiles.map(t => sha256Bytes(t.bytes));
    assert.deepEqual(resumedHashes, refHashes, 'resumed tiles should match original hashes');
  });

  it('resume: when all tiles cached, no strip decode happens', async () => {
    // First pass: generate all tiles
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);
    await collectTiles(src);

    // Second pass with counting decoder wrapper
    let decodeCallCount = 0;
    const img2 = buildTestImage(20, 20);
    const innerDecoder = new Rgb8ToRgb16StripAdapter(img2);
    const countingDecoder = {
      meta: () => innerDecoder.meta(),
      readRgb16Strip: async (y0: number, h: number) => {
        decodeCallCount++;
        return innerDecoder.readRgb16Strip(y0, h);
      },
    };

    const src2 = new RipTileSourceCached(countingDecoder as any, cache, cfg);
    await collectTiles(src2);

    assert.equal(decodeCallCount, 0, 'no decode calls should happen when all tiles are cached');
  });

  it('event emission: strip_cache_status emitted for each strip row', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const { sink, events } = createEventCollector();
    const src = new RipTileSourceCached(decoder, cache, cfg, sink);

    await collectTiles(src);

    const cacheStatusEvents = events.filter(e => e.type === 'strip_cache_status');
    // 20x20 with tile_h=10 = 2 strip rows
    assert.equal(cacheStatusEvents.length, 2, 'one strip_cache_status per strip row');
  });

  it('event emission: strip_decoded emitted for uncached strips', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const { sink, events } = createEventCollector();
    const src = new RipTileSourceCached(decoder, cache, cfg, sink);

    await collectTiles(src);

    const decodedEvents = events.filter(e => e.type === 'strip_decoded');
    assert.equal(decodedEvents.length, 2, 'strip_decoded emitted for each strip row (all uncached)');
  });

  it('event emission: strip_done emitted', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const { sink, events } = createEventCollector();
    const src = new RipTileSourceCached(decoder, cache, cfg, sink);

    await collectTiles(src);

    const doneEvents = events.filter(e => e.type === 'strip_done');
    assert.equal(doneEvents.length, 2, 'strip_done emitted for each strip row');
    // First strip should be 'decoded' mode (not cached)
    assert.equal(doneEvents[0].details.mode, 'decoded');
  });

  it('edge tile: 15x15 image with tile_w=10 yields tiles at tx=1 with w=5', async () => {
    const img = buildTestImage(15, 15);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const edgeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-edge-'));
    const cfg = makeConfig({ tile_w: 10, tile_h: 10, cache_dir: edgeDir, job_id: 'edge-job' });
    const src = new RipTileSourceCached(decoder, cache, cfg);

    const tiles = await collectTiles(src);
    // ceil(15/10) = 2 columns, ceil(15/10) = 2 rows = 4 tiles
    assert.equal(tiles.length, 4);

    // Top-right tile (tx=1, ty=0): w should be 5 (15-10=5), h=10
    const topRight = tiles.find(t => t.rect.tx === 1 && t.rect.ty === 0)!;
    assert.equal(topRight.rect.w, 5);
    assert.equal(topRight.rect.h, 10);

    // Bottom-right tile (tx=1, ty=1): w=5, h=5
    const bottomRight = tiles.find(t => t.rect.tx === 1 && t.rect.ty === 1)!;
    assert.equal(bottomRight.rect.w, 5);
    assert.equal(bottomRight.rect.h, 5);

    // Verify byte lengths match edge dimensions
    assert.equal(topRight.bytes.length, 5 * 10 * 3);
    assert.equal(bottomRight.bytes.length, 5 * 5 * 3);
  });

  it('handles single tile (image same size as tile)', async () => {
    const img = buildTestImage(10, 10);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const singleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-single-'));
    const cfg = makeConfig({ tile_w: 10, tile_h: 10, cache_dir: singleDir, job_id: 'single-job' });
    const src = new RipTileSourceCached(decoder, cache, cfg);

    const tiles = await collectTiles(src);
    assert.equal(tiles.length, 1);
    assert.deepEqual(tiles[0].rect, { tx: 0, ty: 0, x0: 0, y0: 0, w: 10, h: 10 });
    assert.equal(tiles[0].bytes.length, 10 * 10 * 3);
  });

  it('tile bytes contain valid RGB8 data (non-zero for non-zero input)', async () => {
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);

    const tiles = await collectTiles(src);
    // Tile at (tx=1, ty=1) starts at pixel (10,10), which has non-zero input
    // Input pixel value = (row*20+col) % 256, so pixel (10,10) = (10*20+10)%256 = 210
    // After promote to 16-bit (x257) then dither back to 8-bit, values should be non-zero
    const bottomRight = tiles.find(t => t.rect.tx === 1 && t.rect.ty === 1)!;
    let nonZeroCount = 0;
    for (const b of bottomRight.bytes) {
      if (b !== 0) nonZeroCount++;
    }
    assert.ok(nonZeroCount > 0, 'tile bytes should contain non-zero values for non-zero input');
  });

  it('cache integrity: corrupt a cached file triggers error on re-read', async () => {
    // Generate all tiles
    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const intDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-integrity-'));
    const cfg = makeConfig({ cache_dir: intDir });
    const src = new RipTileSourceCached(decoder, cache, cfg);
    await collectTiles(src);

    // Find and corrupt a cached tile file
    const records = cache.getTilesForJob('test-job-001');
    assert.ok(records.length > 0);
    const firstRec = records[0];
    const filePath = firstRec.uri.replace('file://', '');
    assert.ok(fs.existsSync(filePath));

    // Corrupt: overwrite first 10 bytes
    const fd = fs.openSync(filePath, 'r+');
    fs.writeSync(fd, Buffer.from('CORRUPTED!'), 0, 10, 0);
    fs.closeSync(fd);

    // Second pass: should detect SHA mismatch and throw
    const img2 = buildTestImage(20, 20);
    const decoder2 = new Rgb8ToRgb16StripAdapter(img2);
    const src2 = new RipTileSourceCached(decoder2, cache, cfg);

    await assert.rejects(
      async () => { await collectTiles(src2); },
      (err: any) => {
        assert.ok(err.message.includes('Tile cache corruption'), `Expected corruption error, got: ${err.message}`);
        return true;
      },
    );
  });

  it('tile idem_key is deterministic (same config = same idem_key per tile)', async () => {
    // The tile source computes idem_key = sha256(job_hash + ":" + tileIndex)
    const jobHash = 'test-hash:test-spec:engine-001:error_diffusion_v1';

    const img = buildTestImage(20, 20);
    const decoder = new Rgb8ToRgb16StripAdapter(img);
    const cache = new SqliteTileCacheStore(db);
    const cfg = makeConfig();
    const src = new RipTileSourceCached(decoder, cache, cfg);
    await collectTiles(src);

    const records = cache.getTilesForJob('test-job-001');
    assert.equal(records.length, 4);

    // Verify each idem_key matches the expected deterministic computation
    for (let i = 0; i < 4; i++) {
      const expected = sha256Str(`${jobHash}:${i}`);
      assert.equal(records[i].idem_key, expected, `idem_key for tile ${i} should be deterministic`);
    }
  });
});
