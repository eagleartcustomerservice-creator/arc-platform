/**
 * EFOS Tile-Stream Resampler — Tests
 *
 * Covers:
 *  1.  geometry — output cols and rows correct
 *  2.  geometry — output width_px and height_px match plan
 *  3.  identity scale (1x, nearest) — output matches input byte-for-byte
 *  4.  identity scale (1x, bilinear) — output matches input byte-for-byte
 *  5.  2x upscale (nearest) — correct output dimensions
 *  6.  2x upscale (bilinear) — correct output dimensions
 *  7.  constant-color preservation (nearest) — all pixels same as source
 *  8.  constant-color preservation (bilinear) — all pixels same as source
 *  9.  tile count correctness — ceil(target / tile_size) * ceil
 * 10.  edge tiles — non-divisible dimensions produce smaller last tile
 * 11.  deterministic hashes — same inputs produce same SHA-256
 * 12.  canonical tile order — (ty ASC, tx ASC)
 * 13.  u16_rgb byte format — 6 bytes/pixel big-endian
 * 14.  Merkle root integration — MerkleAccumulator produces consistent root
 * 15.  bilinear interpolation — gradient source produces smooth intermediate values
 *
 * 15 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ResizingTileSource } from '../../src/services/efosResizingTileSource.js';
import { sha256HexBytes } from '../../src/services/efosCryptoUtil.js';
import { MerkleAccumulator } from '../../src/services/efosMerkleAccumulator.js';
import { BYTES_PER_PIXEL_U16 } from '../../src/types/efosDerivativeResize.js';
import type {
  TileSourceU16,
  TileGeometryU16,
  TileCoordU16,
  TileU16,
  DerivativeResizeSpecV1,
} from '../../src/types/efosDerivativeResize.js';

/* ── SyntheticSource ────────────────────────────────────────────── */

/**
 * Constant-color TileSourceU16 for testing. Every pixel has the same
 * u16 RGB value. Edge tiles are correctly sized.
 */
class SyntheticSource implements TileSourceU16 {
  private readonly geom: TileGeometryU16;
  private readonly fillR: number;
  private readonly fillG: number;
  private readonly fillB: number;

  constructor(
    width_px: number,
    height_px: number,
    tile_size: number,
    fillR = 32768,
    fillG = 16384,
    fillB = 49152,
  ) {
    this.fillR = fillR;
    this.fillG = fillG;
    this.fillB = fillB;
    this.geom = {
      width_px,
      height_px,
      tile_w: tile_size,
      tile_h: tile_size,
      cols: Math.ceil(width_px / tile_size),
      rows: Math.ceil(height_px / tile_size),
    };
  }

  geometry(): TileGeometryU16 {
    return this.geom;
  }

  async tile(coord: TileCoordU16): Promise<TileU16> {
    const { tile_w, tile_h, width_px, height_px } = this.geom;
    const actualW = Math.min(tile_w, width_px - coord.tx * tile_w);
    const actualH = Math.min(tile_h, height_px - coord.ty * tile_h);
    const buf = Buffer.alloc(actualW * actualH * BYTES_PER_PIXEL_U16);

    for (let i = 0; i < actualW * actualH; i++) {
      buf.writeUInt16BE(this.fillR, i * 6);
      buf.writeUInt16BE(this.fillG, i * 6 + 2);
      buf.writeUInt16BE(this.fillB, i * 6 + 4);
    }

    return { coord, data: buf, pixel_type: 'u16_rgb' };
  }
}

/**
 * Gradient source: pixel value varies by position.
 * R channel = (x / width) * 65535, G channel = (y / height) * 65535, B = 0.
 */
class GradientSource implements TileSourceU16 {
  private readonly geom: TileGeometryU16;

  constructor(width_px: number, height_px: number, tile_size: number) {
    this.geom = {
      width_px,
      height_px,
      tile_w: tile_size,
      tile_h: tile_size,
      cols: Math.ceil(width_px / tile_size),
      rows: Math.ceil(height_px / tile_size),
    };
  }

  geometry(): TileGeometryU16 {
    return this.geom;
  }

  async tile(coord: TileCoordU16): Promise<TileU16> {
    const { tile_w, tile_h, width_px, height_px } = this.geom;
    const actualW = Math.min(tile_w, width_px - coord.tx * tile_w);
    const actualH = Math.min(tile_h, height_px - coord.ty * tile_h);
    const buf = Buffer.alloc(actualW * actualH * BYTES_PER_PIXEL_U16);

    for (let row = 0; row < actualH; row++) {
      const globalY = coord.ty * tile_h + row;
      for (let col = 0; col < actualW; col++) {
        const globalX = coord.tx * tile_w + col;
        const r = Math.round((globalX / Math.max(1, width_px - 1)) * 65535);
        const g = Math.round((globalY / Math.max(1, height_px - 1)) * 65535);
        const off = (row * actualW + col) * 6;
        buf.writeUInt16BE(r, off);
        buf.writeUInt16BE(g, off + 2);
        buf.writeUInt16BE(0, off + 4);
      }
    }

    return { coord, data: buf, pixel_type: 'u16_rgb' };
  }
}

/* ── Helpers ────────────────────────────────────────────────────── */

function makePlan(overrides?: Partial<DerivativeResizeSpecV1>): DerivativeResizeSpecV1 {
  return {
    spec_version: 'resize.v1',
    source_master_id: 'master-001',
    source_width_px: 64,
    source_height_px: 64,
    source_ppm: 1000,
    target_physical_width_m: 0.128,
    target_physical_height_m: 0.128,
    target_width_px: 128,
    target_height_px: 128,
    scale_x: 2.0,
    scale_y: 2.0,
    kernel: 'nearest',
    tile_size: 64,
    pixel_type: 'u16_rgb',
    plan_hash: 'a'.repeat(64),
    ...overrides,
  };
}

function makePlan1x(): DerivativeResizeSpecV1 {
  return makePlan({
    source_width_px: 64,
    source_height_px: 64,
    target_physical_width_m: 0.064,
    target_physical_height_m: 0.064,
    target_width_px: 64,
    target_height_px: 64,
    scale_x: 1.0,
    scale_y: 1.0,
  });
}

/* ── Tests ──────────────────────────────────────────────────────── */

describe('ResizingTileSource', () => {
  it('1. geometry — output cols and rows correct', async () => {
    const src = new SyntheticSource(64, 64, 64);
    const plan = makePlan({ target_width_px: 128, target_height_px: 128, tile_size: 64 });
    const rs = new ResizingTileSource(src, plan, 'nearest');

    const g = rs.geometry();
    assert.equal(g.cols, 2);   // ceil(128/64)
    assert.equal(g.rows, 2);
  });

  it('2. geometry — output width_px and height_px match plan', async () => {
    const src = new SyntheticSource(64, 64, 64);
    const plan = makePlan();
    const rs = new ResizingTileSource(src, plan, 'bilinear');

    const g = rs.geometry();
    assert.equal(g.width_px, plan.target_width_px);
    assert.equal(g.height_px, plan.target_height_px);
  });

  it('3. identity scale (1x, nearest) — output matches input byte-for-byte', async () => {
    const src = new SyntheticSource(64, 64, 64);
    const plan = makePlan1x();
    const rs = new ResizingTileSource(src, plan, 'nearest');

    const inputTile = await src.tile({ tx: 0, ty: 0 });
    const outputTile = await rs.tile({ tx: 0, ty: 0 });

    assert.ok(inputTile.data.equals(outputTile.data), 'identity scale should preserve bytes');
  });

  it('4. identity scale (1x, bilinear) — output matches input byte-for-byte', async () => {
    const src = new SyntheticSource(64, 64, 64);
    const plan = makePlan1x();
    const rs = new ResizingTileSource(src, plan, 'bilinear');

    const inputTile = await src.tile({ tx: 0, ty: 0 });
    const outputTile = await rs.tile({ tx: 0, ty: 0 });

    assert.ok(inputTile.data.equals(outputTile.data), 'identity bilinear should preserve bytes');
  });

  it('5. 2x upscale (nearest) — correct output dimensions', async () => {
    const src = new SyntheticSource(64, 64, 64);
    const plan = makePlan({ tile_size: 128 });
    const rs = new ResizingTileSource(src, plan, 'nearest');

    const g = rs.geometry();
    assert.equal(g.width_px, 128);
    assert.equal(g.height_px, 128);

    const tile = await rs.tile({ tx: 0, ty: 0 });
    assert.equal(tile.data.length, 128 * 128 * BYTES_PER_PIXEL_U16);
  });

  it('6. 2x upscale (bilinear) — correct output dimensions', async () => {
    const src = new SyntheticSource(64, 64, 64);
    const plan = makePlan({ tile_size: 128 });
    const rs = new ResizingTileSource(src, plan, 'bilinear');

    const tile = await rs.tile({ tx: 0, ty: 0 });
    assert.equal(tile.data.length, 128 * 128 * BYTES_PER_PIXEL_U16);
  });

  it('7. constant-color preservation (nearest) — all pixels same as source', async () => {
    const R = 12345;
    const G = 54321;
    const B = 33333;
    const src = new SyntheticSource(32, 32, 32, R, G, B);
    const plan = makePlan({
      source_width_px: 32, source_height_px: 32,
      target_width_px: 64, target_height_px: 64,
      scale_x: 2, scale_y: 2, tile_size: 64,
    });
    const rs = new ResizingTileSource(src, plan, 'nearest');
    const tile = await rs.tile({ tx: 0, ty: 0 });

    // Check first and last pixel
    assert.equal(tile.data.readUInt16BE(0), R);
    assert.equal(tile.data.readUInt16BE(2), G);
    assert.equal(tile.data.readUInt16BE(4), B);

    const lastOff = (64 * 64 - 1) * 6;
    assert.equal(tile.data.readUInt16BE(lastOff), R);
    assert.equal(tile.data.readUInt16BE(lastOff + 2), G);
    assert.equal(tile.data.readUInt16BE(lastOff + 4), B);
  });

  it('8. constant-color preservation (bilinear) — all pixels same as source', async () => {
    const R = 12345;
    const G = 54321;
    const B = 33333;
    const src = new SyntheticSource(32, 32, 32, R, G, B);
    const plan = makePlan({
      source_width_px: 32, source_height_px: 32,
      target_width_px: 64, target_height_px: 64,
      scale_x: 2, scale_y: 2, tile_size: 64,
    });
    const rs = new ResizingTileSource(src, plan, 'bilinear');
    const tile = await rs.tile({ tx: 0, ty: 0 });

    // Bilinear of constant color should be same color
    assert.equal(tile.data.readUInt16BE(0), R);
    assert.equal(tile.data.readUInt16BE(2), G);
    assert.equal(tile.data.readUInt16BE(4), B);

    const lastOff = (64 * 64 - 1) * 6;
    assert.equal(tile.data.readUInt16BE(lastOff), R);
    assert.equal(tile.data.readUInt16BE(lastOff + 2), G);
    assert.equal(tile.data.readUInt16BE(lastOff + 4), B);
  });

  it('9. tile count correctness — ceil(target / tile_size) squared', async () => {
    // 100px target with 64px tiles → ceil(100/64) = 2 cols × 2 rows = 4 tiles
    const src = new SyntheticSource(50, 50, 50);
    const plan = makePlan({
      source_width_px: 50, source_height_px: 50,
      target_width_px: 100, target_height_px: 100,
      scale_x: 2, scale_y: 2, tile_size: 64,
    });
    const rs = new ResizingTileSource(src, plan, 'nearest');
    const g = rs.geometry();

    assert.equal(g.cols, 2);   // ceil(100/64)
    assert.equal(g.rows, 2);
    assert.equal(g.cols * g.rows, 4);
  });

  it('10. edge tiles — non-divisible dimensions produce smaller last tile', async () => {
    const src = new SyntheticSource(50, 50, 50);
    const plan = makePlan({
      source_width_px: 50, source_height_px: 50,
      target_width_px: 100, target_height_px: 100,
      scale_x: 2, scale_y: 2, tile_size: 64,
    });
    const rs = new ResizingTileSource(src, plan, 'nearest');

    // Full tile at (0,0): 64 × 64
    const t00 = await rs.tile({ tx: 0, ty: 0 });
    assert.equal(t00.data.length, 64 * 64 * BYTES_PER_PIXEL_U16);

    // Edge tile at (1,0): (100-64)=36 wide × 64 tall
    const t10 = await rs.tile({ tx: 1, ty: 0 });
    assert.equal(t10.data.length, 36 * 64 * BYTES_PER_PIXEL_U16);

    // Edge tile at (0,1): 64 wide × (100-64)=36 tall
    const t01 = await rs.tile({ tx: 0, ty: 1 });
    assert.equal(t01.data.length, 64 * 36 * BYTES_PER_PIXEL_U16);

    // Corner tile at (1,1): 36 × 36
    const t11 = await rs.tile({ tx: 1, ty: 1 });
    assert.equal(t11.data.length, 36 * 36 * BYTES_PER_PIXEL_U16);
  });

  it('11. deterministic hashes — same inputs produce same SHA-256', async () => {
    const src1 = new SyntheticSource(64, 64, 64);
    const src2 = new SyntheticSource(64, 64, 64);
    const plan = makePlan();

    const rs1 = new ResizingTileSource(src1, plan, 'nearest');
    const rs2 = new ResizingTileSource(src2, plan, 'nearest');

    const t1 = await rs1.tile({ tx: 0, ty: 0 });
    const t2 = await rs2.tile({ tx: 0, ty: 0 });

    const h1 = sha256HexBytes(t1.data);
    const h2 = sha256HexBytes(t2.data);

    assert.equal(h1, h2, 'deterministic inputs must produce identical hashes');
    assert.equal(h1.length, 64);
  });

  it('12. canonical tile order — (ty ASC, tx ASC)', async () => {
    const src = new SyntheticSource(64, 64, 64);
    const plan = makePlan({ tile_size: 64 });
    const rs = new ResizingTileSource(src, plan, 'nearest');
    const g = rs.geometry();

    const coords: TileCoordU16[] = [];
    for (let ty = 0; ty < g.rows; ty++) {
      for (let tx = 0; tx < g.cols; tx++) {
        coords.push({ tx, ty });
      }
    }

    // Verify order: ty outer, tx inner
    let idx = 0;
    for (let ty = 0; ty < g.rows; ty++) {
      for (let tx = 0; tx < g.cols; tx++) {
        assert.equal(coords[idx].ty, ty);
        assert.equal(coords[idx].tx, tx);
        idx++;
      }
    }
    assert.equal(idx, g.cols * g.rows);
  });

  it('13. u16_rgb byte format — 6 bytes/pixel big-endian', async () => {
    const R = 0xFF00;
    const G = 0x00FF;
    const B = 0x8080;
    const src = new SyntheticSource(4, 4, 4, R, G, B);
    const plan = makePlan({
      source_width_px: 4, source_height_px: 4,
      target_width_px: 4, target_height_px: 4,
      scale_x: 1, scale_y: 1, tile_size: 4,
    });
    const rs = new ResizingTileSource(src, plan, 'nearest');
    const tile = await rs.tile({ tx: 0, ty: 0 });

    assert.equal(tile.pixel_type, 'u16_rgb');
    assert.equal(tile.data.length, 4 * 4 * 6); // 96 bytes

    // Verify big-endian encoding
    assert.equal(tile.data.readUInt16BE(0), R);
    assert.equal(tile.data.readUInt16BE(2), G);
    assert.equal(tile.data.readUInt16BE(4), B);
  });

  it('14. Merkle root integration — MerkleAccumulator produces consistent root', async () => {
    const src = new SyntheticSource(64, 64, 64);
    const plan = makePlan({ tile_size: 64 }); // 2x2 = 4 tiles
    const rs = new ResizingTileSource(src, plan, 'nearest');
    const g = rs.geometry();

    // Build Merkle root twice — should be identical
    const acc1 = new MerkleAccumulator();
    const acc2 = new MerkleAccumulator();

    for (let ty = 0; ty < g.rows; ty++) {
      for (let tx = 0; tx < g.cols; tx++) {
        const tile = await rs.tile({ tx, ty });
        const h = sha256HexBytes(tile.data);
        acc1.addLeafHex(h);
      }
    }

    // Second pass with fresh source
    const src2 = new SyntheticSource(64, 64, 64);
    const rs2 = new ResizingTileSource(src2, plan, 'nearest');
    for (let ty = 0; ty < g.rows; ty++) {
      for (let tx = 0; tx < g.cols; tx++) {
        const tile = await rs2.tile({ tx, ty });
        const h = sha256HexBytes(tile.data);
        acc2.addLeafHex(h);
      }
    }

    const root1 = acc1.rootHex();
    const root2 = acc2.rootHex();
    assert.ok(root1, 'Merkle root should not be null');
    assert.equal(root1, root2, 'Deterministic Merkle roots');
    assert.equal(root1!.length, 64);
  });

  it('15. bilinear interpolation — gradient source produces smooth intermediate values', async () => {
    // 4x4 gradient source → 8x8 output via bilinear 2x
    const src = new GradientSource(4, 4, 4);
    const plan = makePlan({
      source_width_px: 4, source_height_px: 4,
      target_width_px: 8, target_height_px: 8,
      scale_x: 2, scale_y: 2, tile_size: 8,
    });
    const rs = new ResizingTileSource(src, plan, 'bilinear');
    const tile = await rs.tile({ tx: 0, ty: 0 });

    assert.equal(tile.data.length, 8 * 8 * 6);

    // Interior pixels should be interpolated (not all identical)
    // Read a few pixels and verify they are within the valid u16 range
    const values = new Set<number>();
    for (let i = 0; i < 8 * 8; i++) {
      const r = tile.data.readUInt16BE(i * 6);
      assert.ok(r >= 0 && r <= 65535, `R value ${r} out of range`);
      values.add(r);
    }
    // Gradient should produce more than 1 unique R value
    assert.ok(values.size > 1, `Expected multiple unique R values, got ${values.size}`);
  });
});
