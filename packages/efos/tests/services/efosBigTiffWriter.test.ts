/**
 * EFOS BigTIFF Tiled Writer — Tests
 *
 * Covers:
 *  1.  Constructor — validates image dims > 0
 *  2.  Constructor — validates tile dims > 0
 *  3.  Constructor — validates lockedDpi > 0
 *  4.  Constructor — rejects non-'none' compression
 *  5.  Constructor — computes tileGridW/tileGridH correctly
 *  6.  Constructor — computes tileCount correctly
 *  7.  open — creates file and writes BigTIFF header
 *  8.  writeTile — writes valid tile data
 *  9.  writeTile — rejects tile with wrong byte count
 * 10.  writeTile — rejects tile coords out of range
 * 11.  writeTile — silently skips duplicate tile write (resume)
 * 12.  finalize — produces valid BigTIFF file
 * 13.  finalize — returns correct tiffSha256 (64-char hex)
 * 14.  finalize — returns iccSha256 when ICC provided
 * 15.  finalize — returns null iccSha256 when no ICC
 * 16.  finalize — file starts with BigTIFF header (II + 43)
 * 17.  finalize — blocks if tiles missing
 * 18.  End-to-end: 2x2 tile grid produces valid output
 *
 * 18 tests.
 */

import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import {
  BigTiffTiledWriter,
} from '../../src/efos/io/tiff/BigTiffTiledWriter.js';

/* ── Helpers ────────────────────────────────────────────────── */

let tmpDir: string;

before(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'bigtiff-test-'));
});

after(async () => {
  try {
    await fs.rm(tmpDir, { recursive: true, force: true });
  } catch { /* best-effort cleanup */ }
});

/** Create a tile buffer of w*h*3*2 bytes (u16 RGB) with deterministic data */
function makeTileBuffer(w: number, h: number, seed = 0): ArrayBuffer {
  const bytes = w * h * 3 * 2;
  const buf = Buffer.alloc(bytes);
  for (let i = 0; i < bytes; i++) {
    buf[i] = (seed + i) & 0xff;
  }
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

/** A small ICC profile (fake, just for testing embed + hash) */
function fakeIccProfile(): Buffer {
  const buf = Buffer.alloc(128);
  buf.write('acsp', 36); // ICC signature
  return buf;
}

/* ── Constructor Tests ──────────────────────────────────────── */

describe('BigTiffTiledWriter — constructor', () => {
  it('1. validates image dims > 0', () => {
    assert.throws(() => new BigTiffTiledWriter({
      outPath: '/tmp/test.tiff',
      imageWidthPx: 0,
      imageHeightPx: 100,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    }), { message: /bad image dims/ });
  });

  it('2. validates tile dims > 0', () => {
    assert.throws(() => new BigTiffTiledWriter({
      outPath: '/tmp/test.tiff',
      imageWidthPx: 100,
      imageHeightPx: 100,
      tileWidthPx: 0,
      tileHeightPx: 64,
      lockedDpi: 300,
    }), { message: /bad tile dims/ });
  });

  it('3. validates lockedDpi > 0', () => {
    assert.throws(() => new BigTiffTiledWriter({
      outPath: '/tmp/test.tiff',
      imageWidthPx: 100,
      imageHeightPx: 100,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 0,
    }), { message: /bad dpi/ });
  });

  it('4. rejects non-none compression', () => {
    assert.throws(() => new BigTiffTiledWriter({
      outPath: '/tmp/test.tiff',
      imageWidthPx: 100,
      imageHeightPx: 100,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
      compression: 'deflate' as any,
    }), { message: /v1 supports compression=none only/ });
  });

  it('5. computes tileGridW/tileGridH correctly', () => {
    const w = new BigTiffTiledWriter({
      outPath: '/tmp/test.tiff',
      imageWidthPx: 200,
      imageHeightPx: 150,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    // 200 / 64 = 3.125 → ceil = 4
    assert.equal(w.tileGridW, 4);
    // 150 / 64 = 2.34 → ceil = 3
    assert.equal(w.tileGridH, 3);
  });

  it('6. computes tileCount correctly', () => {
    const w = new BigTiffTiledWriter({
      outPath: '/tmp/test.tiff',
      imageWidthPx: 128,
      imageHeightPx: 128,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    assert.equal(w.tileCount, 4); // 2x2
  });
});

/* ── open + writeTile Tests ──────────────────────────────────── */

describe('BigTiffTiledWriter — open + writeTile', () => {
  it('7. open creates file and writes BigTIFF header', async () => {
    const outPath = path.join(tmpDir, 'header-test.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();

    // Read the first 16 bytes
    const fd = await fs.open(outPath, 'r');
    const buf = Buffer.alloc(16);
    await fd.read(buf, 0, 16, 0);
    await fd.close();

    // Check byte order mark: "II" (0x49 0x49)
    assert.equal(buf[0], 0x49);
    assert.equal(buf[1], 0x49);
    // Check version: 43 (BigTIFF)
    assert.equal(buf.readUInt16LE(2), 43);
    // Offset size: 8
    assert.equal(buf.readUInt16LE(4), 8);

    // Write the single tile and finalize to prevent dangling fd
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: makeTileBuffer(64, 64) });
    await w.finalize();
  });

  it('8. writeTile writes valid tile data', async () => {
    const outPath = path.join(tmpDir, 'write-tile-test.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();

    // Should not throw
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: makeTileBuffer(64, 64) });

    const stat = await fs.stat(outPath);
    assert.ok(stat.size > 16); // File has data beyond header

    await w.finalize();
  });

  it('9. writeTile rejects tile with wrong byte count', async () => {
    const outPath = path.join(tmpDir, 'wrong-bytes.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();

    await assert.rejects(
      () => w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: new ArrayBuffer(100) }),
      { message: /byteLength mismatch/ },
    );

    // Cleanup: can't finalize (missing tile), just leave
  });

  it('10. writeTile rejects tile coords out of range', async () => {
    const outPath = path.join(tmpDir, 'out-of-range.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();

    await assert.rejects(
      () => w.writeTile({ tx: 1, ty: 0, w: 64, h: 64, bytes: makeTileBuffer(64, 64) }),
      { message: /out of range/ },
    );
  });

  it('11. silently skips duplicate tile write (resume)', async () => {
    const outPath = path.join(tmpDir, 'dup-tile.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();

    const tileBytes = makeTileBuffer(64, 64, 42);
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: tileBytes });
    // Second write should not throw
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: tileBytes });

    await w.finalize();
  });
});

/* ── finalize Tests ────────────────────────────────────────── */

describe('BigTiffTiledWriter — finalize', () => {
  it('12. produces valid BigTIFF file', async () => {
    const outPath = path.join(tmpDir, 'valid-bigtiff.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 128,
      imageHeightPx: 128,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();

    // Write all 4 tiles (2x2 grid)
    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        await w.writeTile({ tx, ty, w: 64, h: 64, bytes: makeTileBuffer(64, 64, ty * 2 + tx) });
      }
    }

    const result = await w.finalize();
    assert.equal(result.outPath, outPath);
    assert.ok(result.tiffSha256);
    assert.equal(result.tileCount, 4);
  });

  it('13. returns correct tiffSha256 (64-char hex)', async () => {
    const outPath = path.join(tmpDir, 'sha256-check.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: makeTileBuffer(64, 64) });
    const result = await w.finalize();

    assert.equal(result.tiffSha256.length, 64);
    assert.match(result.tiffSha256, /^[0-9a-f]{64}$/);
  });

  it('14. returns iccSha256 when ICC provided', async () => {
    const outPath = path.join(tmpDir, 'icc-test.tiff');
    const icc = fakeIccProfile();
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
      iccProfileBytes: icc,
    });
    await w.open();
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: makeTileBuffer(64, 64) });
    const result = await w.finalize();

    assert.ok(result.iccSha256);
    assert.equal(result.iccSha256!.length, 64);

    // Verify it matches the ICC profile hash
    const expected = createHash('sha256').update(icc).digest('hex');
    assert.equal(result.iccSha256, expected);
  });

  it('15. returns null iccSha256 when no ICC', async () => {
    const outPath = path.join(tmpDir, 'no-icc.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: makeTileBuffer(64, 64) });
    const result = await w.finalize();

    assert.equal(result.iccSha256, null);
  });

  it('16. file starts with BigTIFF header (II + 43)', async () => {
    const outPath = path.join(tmpDir, 'header-check.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 64,
      imageHeightPx: 64,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: makeTileBuffer(64, 64) });
    await w.finalize();

    const data = await fs.readFile(outPath);
    assert.equal(data[0], 0x49); // 'I'
    assert.equal(data[1], 0x49); // 'I'
    assert.equal(data.readUInt16LE(2), 43); // BigTIFF version
    assert.equal(data.readUInt16LE(4), 8);  // offset size
  });

  it('17. finalize blocks if tiles missing', async () => {
    const outPath = path.join(tmpDir, 'missing-tiles.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 128,
      imageHeightPx: 128,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
    });
    await w.open();

    // Only write 1 of 4 tiles
    await w.writeTile({ tx: 0, ty: 0, w: 64, h: 64, bytes: makeTileBuffer(64, 64) });

    await assert.rejects(
      () => w.finalize(),
      { message: /missing tile index/ },
    );
  });
});

/* ── End-to-End ──────────────────────────────────────────────── */

describe('BigTiffTiledWriter — end-to-end', () => {
  it('18. 2x2 tile grid with software tag produces valid output', async () => {
    const outPath = path.join(tmpDir, 'e2e-2x2.tiff');
    const w = new BigTiffTiledWriter({
      outPath,
      imageWidthPx: 128,
      imageHeightPx: 128,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
      softwareTag: 'EFOS BigTIFF Writer v1',
    });
    await w.open();

    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        await w.writeTile({
          tx, ty,
          w: 64, h: 64,
          bytes: makeTileBuffer(64, 64, ty * 100 + tx),
        });
      }
    }

    const result = await w.finalize();

    // Verify result fields
    assert.equal(result.outPath, outPath);
    assert.equal(result.tileCount, 4);
    assert.equal(result.tileGridW, 2);
    assert.equal(result.tileGridH, 2);
    assert.ok(result.tiffSha256);
    assert.equal(result.tiffSha256.length, 64);

    // Verify file exists and has reasonable size
    const stat = await fs.stat(outPath);
    // Each tile: 64 * 64 * 6 = 24576 bytes, 4 tiles = 98304 + header + IFD
    assert.ok(stat.size > 98304);

    // Verify file is deterministic (same output for same input)
    const outPath2 = path.join(tmpDir, 'e2e-2x2-dup.tiff');
    const w2 = new BigTiffTiledWriter({
      outPath: outPath2,
      imageWidthPx: 128,
      imageHeightPx: 128,
      tileWidthPx: 64,
      tileHeightPx: 64,
      lockedDpi: 300,
      softwareTag: 'EFOS BigTIFF Writer v1',
    });
    await w2.open();
    for (let ty = 0; ty < 2; ty++) {
      for (let tx = 0; tx < 2; tx++) {
        await w2.writeTile({
          tx, ty,
          w: 64, h: 64,
          bytes: makeTileBuffer(64, 64, ty * 100 + tx),
        });
      }
    }
    const result2 = await w2.finalize();
    assert.equal(result.tiffSha256, result2.tiffSha256);
  });
});
