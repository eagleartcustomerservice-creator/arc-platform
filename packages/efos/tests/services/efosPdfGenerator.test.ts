import assert from 'node:assert/strict';
import { describe, it, before, after } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

import {
  PdfByteWriter,
  rgbRasterBinToPdfExactStreamed,
  tileStreamToPdfExact,
} from '../../src/services/efosPdfGenerator.js';

// ── Helpers ─────────────────────────────────────────────────────

/**
 * Create an async generator that yields TileRgb8 objects
 * in canonical row-major (ty ascending, tx ascending) order.
 */
async function* makeTileGenerator(
  widthPx: number,
  heightPx: number,
  tileW: number,
  tileH: number,
): AsyncGenerator<{ rect: { tx: number; ty: number; x0: number; y0: number; w: number; h: number }; bytes: Uint8Array }, void, undefined> {
  const tilesX = Math.ceil(widthPx / tileW);
  const tilesY = Math.ceil(heightPx / tileH);
  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      const x0 = tx * tileW;
      const y0 = ty * tileH;
      const w = Math.min(tileW, widthPx - x0);
      const h = Math.min(tileH, heightPx - y0);
      const bytes = new Uint8Array(w * h * 3);
      for (let i = 0; i < bytes.length; i++) bytes[i] = (ty * tilesX + tx + i) % 256;
      yield { rect: { tx, ty, x0, y0, w, h }, bytes };
    }
  }
}

/**
 * Build a raw RGB8 raster buffer (width * height * 3) with deterministic data.
 */
function buildRasterBuffer(widthPx: number, heightPx: number): Buffer {
  const size = widthPx * heightPx * 3;
  const buf = Buffer.alloc(size);
  for (let i = 0; i < size; i++) buf[i] = i % 256;
  return buf;
}

/**
 * Write a raster buffer to a temp file and return the path.
 */
function writeRasterFile(tmpDir: string, name: string, buf: Buffer): string {
  const filePath = path.join(tmpDir, name);
  fs.writeFileSync(filePath, buf);
  return filePath;
}

/**
 * Compute SHA-256 of a Buffer and return lowercase hex.
 */
function sha256Buf(data: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// ── PdfByteWriter ───────────────────────────────────────────────

describe('PdfByteWriter', () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-pdf-writer-'));
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('tracks byte offset after write', async () => {
    const outPath = path.join(tmpDir, 'offset-test.bin');
    const writer = new PdfByteWriter(outPath);

    assert.equal(writer.offset, 0);

    await writer.write('Hello');
    assert.equal(writer.offset, 5);

    await writer.write(' World!');
    assert.equal(writer.offset, 12);

    await writer.write(Buffer.from([0x00, 0x01, 0x02]));
    assert.equal(writer.offset, 15);

    await writer.end();
  });

  it('markObj records object positions', async () => {
    const outPath = path.join(tmpDir, 'markobj-test.bin');
    const writer = new PdfByteWriter(outPath);

    await writer.write('AAAA'); // offset 0..3
    writer.markObj(1);          // obj 1 at offset 4
    await writer.write('BBBB');
    writer.markObj(2);          // obj 2 at offset 8
    await writer.write('CC');
    writer.markObj(3);          // obj 3 at offset 10

    assert.equal(writer.objOffsets.get(1), 4);
    assert.equal(writer.objOffsets.get(2), 8);
    assert.equal(writer.objOffsets.get(3), 10);

    await writer.end();
  });

  it('end() resolves the stream', async () => {
    const outPath = path.join(tmpDir, 'end-test.bin');
    const writer = new PdfByteWriter(outPath);

    await writer.write('test data');
    await writer.end();

    // File should exist and contain what we wrote
    const content = fs.readFileSync(outPath, 'utf8');
    assert.equal(content, 'test data');
  });
});

// ── rgbRasterBinToPdfExactStreamed ───────────────────────────────

describe('rgbRasterBinToPdfExactStreamed', () => {
  let tmpDir: string;
  const widthPx = 16;
  const heightPx = 16;
  const dpiX = 300;
  const dpiY = 300;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-pdf-raster-'));
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('produces valid PDF (starts with %PDF-1.4)', async () => {
    const rasterBuf = buildRasterBuffer(widthPx, heightPx);
    const inputPath = writeRasterFile(tmpDir, 'valid-header.rgb', rasterBuf);
    const outputPath = path.join(tmpDir, 'valid-header.pdf');

    await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath,
      widthPx,
      heightPx,
      dpiX,
      dpiY,
    });

    const pdfBytes = fs.readFileSync(outputPath);
    const header = pdfBytes.subarray(0, 9).toString('ascii');
    assert.equal(header, '%PDF-1.4\n');
  });

  it('MediaBox matches expected dimensions (widthPx*72/dpiX x heightPx*72/dpiY)', async () => {
    const w = 24;
    const h = 36;
    const dX = 300;
    const dY = 600;
    const rasterBuf = buildRasterBuffer(w, h);
    const inputPath = writeRasterFile(tmpDir, 'mediabox.rgb', rasterBuf);
    const outputPath = path.join(tmpDir, 'mediabox.pdf');

    await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath,
      widthPx: w,
      heightPx: h,
      dpiX: dX,
      dpiY: dY,
    });

    const pdfContent = fs.readFileSync(outputPath, 'ascii');
    const expectedW = ((w * 72) / dX).toFixed(6); // 5.760000
    const expectedH = ((h * 72) / dY).toFixed(6); // 4.320000
    const mediaBoxPattern = `/MediaBox [0 0 ${expectedW} ${expectedH}]`;
    assert.ok(
      pdfContent.includes(mediaBoxPattern),
      `PDF should contain MediaBox ${mediaBoxPattern}`,
    );
  });

  it('rasterSha256 matches manual SHA-256 of input file', async () => {
    const rasterBuf = buildRasterBuffer(widthPx, heightPx);
    const inputPath = writeRasterFile(tmpDir, 'sha-match.rgb', rasterBuf);
    const outputPath = path.join(tmpDir, 'sha-match.pdf');

    const result = await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath,
      widthPx,
      heightPx,
      dpiX,
      dpiY,
    });

    const manualHash = sha256Buf(rasterBuf);
    assert.equal(result.rasterSha256, manualHash);
  });

  it('pdfSha256 is 64-char hex', async () => {
    const rasterBuf = buildRasterBuffer(widthPx, heightPx);
    const inputPath = writeRasterFile(tmpDir, 'pdfsha.rgb', rasterBuf);
    const outputPath = path.join(tmpDir, 'pdfsha.pdf');

    const result = await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath,
      widthPx,
      heightPx,
      dpiX,
      dpiY,
    });

    assert.equal(result.pdfSha256.length, 64);
    assert.match(result.pdfSha256, /^[0-9a-f]{64}$/);
  });

  it('output contains FlateDecode', async () => {
    const rasterBuf = buildRasterBuffer(widthPx, heightPx);
    const inputPath = writeRasterFile(tmpDir, 'flate.rgb', rasterBuf);
    const outputPath = path.join(tmpDir, 'flate.pdf');

    await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath,
      widthPx,
      heightPx,
      dpiX,
      dpiY,
    });

    const pdfContent = fs.readFileSync(outputPath, 'ascii');
    assert.ok(
      pdfContent.includes('/FlateDecode'),
      'PDF should contain /FlateDecode filter reference',
    );
  });

  it('output contains DeviceRGB', async () => {
    const rasterBuf = buildRasterBuffer(widthPx, heightPx);
    const inputPath = writeRasterFile(tmpDir, 'devicergb.rgb', rasterBuf);
    const outputPath = path.join(tmpDir, 'devicergb.pdf');

    await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath,
      widthPx,
      heightPx,
      dpiX,
      dpiY,
    });

    const pdfContent = fs.readFileSync(outputPath, 'ascii');
    assert.ok(
      pdfContent.includes('/DeviceRGB'),
      'PDF should contain /DeviceRGB color space reference',
    );
  });

  it('determinism: same input produces same pdfSha256 on two runs', async () => {
    const rasterBuf = buildRasterBuffer(widthPx, heightPx);
    const inputPath = writeRasterFile(tmpDir, 'determ.rgb', rasterBuf);
    const outputPathA = path.join(tmpDir, 'determ-a.pdf');
    const outputPathB = path.join(tmpDir, 'determ-b.pdf');

    const resultA = await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath: outputPathA,
      widthPx,
      heightPx,
      dpiX,
      dpiY,
    });

    const resultB = await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath: outputPathB,
      widthPx,
      heightPx,
      dpiX,
      dpiY,
    });

    assert.equal(resultA.pdfSha256, resultB.pdfSha256);
    assert.equal(resultA.rasterSha256, resultB.rasterSha256);
    assert.equal(resultA.compressedBytes, resultB.compressedBytes);
  });

  it('compressedBytes > 0', async () => {
    const rasterBuf = buildRasterBuffer(widthPx, heightPx);
    const inputPath = writeRasterFile(tmpDir, 'compressed.rgb', rasterBuf);
    const outputPath = path.join(tmpDir, 'compressed.pdf');

    const result = await rgbRasterBinToPdfExactStreamed({
      inputPath,
      outputPath,
      widthPx,
      heightPx,
      dpiX,
      dpiY,
    });

    assert.ok(result.compressedBytes > 0, 'compressedBytes should be > 0');
  });
});

// ── tileStreamToPdfExact ────────────────────────────────────────

describe('tileStreamToPdfExact', () => {
  let tmpDir: string;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'efos-pdf-tile-'));
  });

  after(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('single tile (4x4) produces valid PDF', async () => {
    const outputPath = path.join(tmpDir, 'single-tile.pdf');
    const tiles = makeTileGenerator(4, 4, 4, 4);

    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx: 4,
      heightPx: 4,
      tileW: 4,
      tileH: 4,
      dpiX: 300,
      dpiY: 300,
    });

    const pdfBytes = fs.readFileSync(result.pdfPath);
    const header = pdfBytes.subarray(0, 9).toString('ascii');
    assert.equal(header, '%PDF-1.4\n');

    // Should end with %%EOF
    const tail = pdfBytes.subarray(pdfBytes.length - 6).toString('ascii');
    assert.ok(tail.includes('%%EOF'), 'PDF should end with %%EOF');
  });

  it('multi-tile (8x8 with tile_w=4, tile_h=4) produces valid PDF', async () => {
    const outputPath = path.join(tmpDir, 'multi-tile.pdf');
    const tiles = makeTileGenerator(8, 8, 4, 4);

    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx: 8,
      heightPx: 8,
      tileW: 4,
      tileH: 4,
      dpiX: 300,
      dpiY: 300,
    });

    const pdfBytes = fs.readFileSync(result.pdfPath);
    const header = pdfBytes.subarray(0, 9).toString('ascii');
    assert.equal(header, '%PDF-1.4\n');
    assert.ok(result.compressedBytes > 0);
  });

  it('out-of-order tile throws TILE_ORDER_VIOLATION (yield ty=1 before ty=0)', async () => {
    const outputPath = path.join(tmpDir, 'bad-order.pdf');

    // Generator that yields ty=1 first (should be ty=0)
    async function* badOrderTiles(): AsyncGenerator<{ rect: { tx: number; ty: number; x0: number; y0: number; w: number; h: number }; bytes: Uint8Array }, void, undefined> {
      yield {
        rect: { tx: 0, ty: 1, x0: 0, y0: 4, w: 4, h: 4 },
        bytes: new Uint8Array(4 * 4 * 3),
      };
    }

    await assert.rejects(
      () =>
        tileStreamToPdfExact({
          tiles: badOrderTiles(),
          outputPath,
          widthPx: 8,
          heightPx: 8,
          tileW: 4,
          tileH: 4,
          dpiX: 300,
          dpiY: 300,
        }),
      (err: Error) => {
        assert.ok(
          err.message.includes('TILE_ORDER_VIOLATION'),
          `Error message should contain TILE_ORDER_VIOLATION, got: ${err.message}`,
        );
        return true;
      },
    );
  });

  it('per-tile hashes in manifest are 64-char hex', async () => {
    const outputPath = path.join(tmpDir, 'tile-hashes.pdf');
    const tiles = makeTileGenerator(8, 8, 4, 4);

    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx: 8,
      heightPx: 8,
      tileW: 4,
      tileH: 4,
      dpiX: 300,
      dpiY: 300,
    });

    // 8x8 with 4x4 tiles = 2x2 = 4 tiles
    assert.equal(result.manifest.tile_hashes_sha256.length, 4);
    for (const hash of result.manifest.tile_hashes_sha256) {
      assert.equal(hash.length, 64, 'Each tile hash should be 64 chars');
      assert.match(hash, /^[0-9a-f]{64}$/, 'Each tile hash should be lowercase hex');
    }
  });

  it('manifest.tiles_x and tiles_y correct', async () => {
    const outputPath = path.join(tmpDir, 'tiles-xy.pdf');
    // 12x8 with 4x4 tiles: tilesX=3, tilesY=2
    const tiles = makeTileGenerator(12, 8, 4, 4);

    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx: 12,
      heightPx: 8,
      tileW: 4,
      tileH: 4,
      dpiX: 300,
      dpiY: 300,
    });

    assert.equal(result.manifest.tiles_x, 3);
    assert.equal(result.manifest.tiles_y, 2);
  });

  it('manifest.width_px and height_px match input', async () => {
    const outputPath = path.join(tmpDir, 'manifest-dims.pdf');
    const widthPx = 20;
    const heightPx = 10;
    const tiles = makeTileGenerator(widthPx, heightPx, 4, 4);

    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx,
      heightPx,
      tileW: 4,
      tileH: 4,
      dpiX: 300,
      dpiY: 300,
    });

    assert.equal(result.manifest.width_px, widthPx);
    assert.equal(result.manifest.height_px, heightPx);
  });

  it('manifest.raw_raster_sha256 matches manual SHA-256 of concatenated tile bytes', async () => {
    const outputPath = path.join(tmpDir, 'raw-hash.pdf');
    const widthPx = 8;
    const heightPx = 8;
    const tileW = 4;
    const tileH = 4;

    // Collect all tile bytes for manual hash computation
    const allTileBytes: Uint8Array[] = [];
    const tilesX = Math.ceil(widthPx / tileW);
    const tilesY = Math.ceil(heightPx / tileH);
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const x0 = tx * tileW;
        const y0 = ty * tileH;
        const w = Math.min(tileW, widthPx - x0);
        const h = Math.min(tileH, heightPx - y0);
        const bytes = new Uint8Array(w * h * 3);
        for (let i = 0; i < bytes.length; i++) bytes[i] = (ty * tilesX + tx + i) % 256;
        allTileBytes.push(bytes);
      }
    }

    // Manual hash of concatenated tile bytes
    const manualHash = crypto.createHash('sha256');
    for (const bytes of allTileBytes) {
      manualHash.update(bytes);
    }
    const expectedHash = manualHash.digest('hex');

    // Run tileStreamToPdfExact
    const tiles = makeTileGenerator(widthPx, heightPx, tileW, tileH);
    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx,
      heightPx,
      tileW,
      tileH,
      dpiX: 300,
      dpiY: 300,
    });

    assert.equal(result.manifest.raw_raster_sha256, expectedHash);
  });

  it('manifest.schema_version is 1.0.0', async () => {
    const outputPath = path.join(tmpDir, 'schema-ver.pdf');
    const tiles = makeTileGenerator(4, 4, 4, 4);

    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx: 4,
      heightPx: 4,
      tileW: 4,
      tileH: 4,
      dpiX: 300,
      dpiY: 300,
    });

    assert.equal(result.manifest.schema_version, '1.0.0');
  });

  it('manifest.format is rgb8_interleaved', async () => {
    const outputPath = path.join(tmpDir, 'format.pdf');
    const tiles = makeTileGenerator(4, 4, 4, 4);

    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx: 4,
      heightPx: 4,
      tileW: 4,
      tileH: 4,
      dpiX: 300,
      dpiY: 300,
    });

    assert.equal(result.manifest.format, 'rgb8_interleaved');
  });

  it('manifest.tile_bytes_total matches sum of all tile bytes', async () => {
    const outputPath = path.join(tmpDir, 'tile-total.pdf');
    const widthPx = 12;
    const heightPx = 8;
    const tileW = 4;
    const tileH = 4;

    const tiles = makeTileGenerator(widthPx, heightPx, tileW, tileH);
    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx,
      heightPx,
      tileW,
      tileH,
      dpiX: 300,
      dpiY: 300,
    });

    // Compute expected total: 3 x 2 = 6 tiles, each 4x4x3 = 48 bytes
    // Total = 6 * 48 = 288
    const expectedTotal = widthPx * heightPx * 3; // 12 * 8 * 3 = 288
    assert.equal(result.manifest.tile_bytes_total, expectedTotal);
  });

  it('edge tiles (non-multiple dimensions like 6x6 with tile_w=4) handled correctly', async () => {
    const outputPath = path.join(tmpDir, 'edge-tiles.pdf');
    const widthPx = 6;
    const heightPx = 6;
    const tileW = 4;
    const tileH = 4;

    // 6x6 with 4x4 tiles: tilesX=2, tilesY=2
    // Tile (0,0): 4x4, Tile (1,0): 2x4, Tile (0,1): 4x2, Tile (1,1): 2x2
    const tiles = makeTileGenerator(widthPx, heightPx, tileW, tileH);
    const result = await tileStreamToPdfExact({
      tiles,
      outputPath,
      widthPx,
      heightPx,
      tileW,
      tileH,
      dpiX: 300,
      dpiY: 300,
    });

    // Verify tile grid
    assert.equal(result.manifest.tiles_x, 2);
    assert.equal(result.manifest.tiles_y, 2);
    assert.equal(result.manifest.tile_hashes_sha256.length, 4);

    // Verify total bytes:
    // Tile (0,0): 4*4*3 = 48
    // Tile (1,0): 2*4*3 = 24
    // Tile (0,1): 4*2*3 = 24
    // Tile (1,1): 2*2*3 = 12
    // Total: 48 + 24 + 24 + 12 = 108
    const expectedTotal = (4 * 4 * 3) + (2 * 4 * 3) + (4 * 2 * 3) + (2 * 2 * 3);
    assert.equal(result.manifest.tile_bytes_total, expectedTotal);
    assert.equal(expectedTotal, 108);

    // Verify PDF is valid
    const pdfBytes = fs.readFileSync(result.pdfPath);
    const header = pdfBytes.subarray(0, 9).toString('ascii');
    assert.equal(header, '%PDF-1.4\n');

    // Verify manifest records the correct image dimensions
    assert.equal(result.manifest.width_px, 6);
    assert.equal(result.manifest.height_px, 6);

    // Each tile hash should be unique (different data per tile)
    const uniqueHashes = new Set(result.manifest.tile_hashes_sha256);
    assert.equal(uniqueHashes.size, 4, 'All 4 edge tiles should have unique hashes');
  });
});
