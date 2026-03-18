/**
 * EFOS Tile-Stream Resampler — ResizingTileSource
 *
 * Wraps an upstream TileSourceU16 and resamples tiles using the resize
 * plan's scale factors. Supports nearest-neighbor and bilinear kernels.
 *
 * Key contracts:
 * - Canonical coordinate mapping: x_in = (x_out + 0.5) / scale_x - 0.5
 * - Deterministic: same input + same plan + same kernel = same output bytes
 * - No whole-image RAM: tile-streamed with LRU cache for adjacent tiles
 * - u16_rgb format: 6 bytes/pixel, big-endian interleaved
 * - Edge clamping: boundary pixels use clamped source coordinates
 * - Deterministic tile order: (ty ASC, tx ASC) for Merkle root computation
 */

import type {
  TileSourceU16,
  TileGeometryU16,
  TileCoordU16,
  TileU16,
  DerivativeResizeSpecV1,
  ResampleKernel,
} from '../types/efosDerivativeResize.js';
import { BYTES_PER_PIXEL_U16 } from '../types/efosDerivativeResize.js';

// ── LRU Tile Cache ───────────────────────────────────────────

/** Simple LRU cache for upstream tiles. Keyed by "tx:ty". */
class TileLRU {
  private readonly capacity: number;
  private readonly map = new Map<string, TileU16>();

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  private key(coord: TileCoordU16): string {
    return `${coord.tx}:${coord.ty}`;
  }

  get(coord: TileCoordU16): TileU16 | undefined {
    const k = this.key(coord);
    const tile = this.map.get(k);
    if (tile) {
      // Move to end (most recently used)
      this.map.delete(k);
      this.map.set(k, tile);
    }
    return tile;
  }

  set(coord: TileCoordU16, tile: TileU16): void {
    const k = this.key(coord);
    if (this.map.has(k)) {
      this.map.delete(k);
    }
    this.map.set(k, tile);

    // Evict oldest if over capacity
    if (this.map.size > this.capacity) {
      const first = this.map.keys().next().value;
      if (first !== undefined) {
        this.map.delete(first);
      }
    }
  }
}

// ── ResizingTileSource ───────────────────────────────────────

export class ResizingTileSource implements TileSourceU16 {
  private readonly upstream: TileSourceU16;
  private readonly plan: DerivativeResizeSpecV1;
  private readonly kernel: ResampleKernel;
  private readonly srcGeom: TileGeometryU16;
  private readonly outGeom: TileGeometryU16;
  private readonly cache: TileLRU;

  constructor(
    upstream: TileSourceU16,
    plan: DerivativeResizeSpecV1,
    kernel: ResampleKernel,
  ) {
    this.upstream = upstream;
    this.plan = plan;
    this.kernel = kernel;
    this.srcGeom = upstream.geometry();
    this.cache = new TileLRU(8);

    // Compute output geometry from plan
    const cols = Math.ceil(plan.target_width_px / plan.tile_size);
    const rows = Math.ceil(plan.target_height_px / plan.tile_size);

    this.outGeom = {
      width_px: plan.target_width_px,
      height_px: plan.target_height_px,
      tile_w: plan.tile_size,
      tile_h: plan.tile_size,
      cols,
      rows,
    };
  }

  geometry(): TileGeometryU16 {
    return this.outGeom;
  }

  async tile(coord: TileCoordU16): Promise<TileU16> {
    const { tx, ty } = coord;
    const { tile_w, tile_h, width_px, height_px } = this.outGeom;
    const { scale_x, scale_y } = this.plan;

    // Compute actual tile dimensions (edge tiles may be smaller)
    const x0_out = tx * tile_w;
    const y0_out = ty * tile_h;
    const actualW = Math.min(tile_w, width_px - x0_out);
    const actualH = Math.min(tile_h, height_px - y0_out);

    // Allocate output buffer: actualW × actualH × 6 bytes
    const buf = Buffer.alloc(actualW * actualH * BYTES_PER_PIXEL_U16);

    if (this.kernel === 'nearest') {
      await this._resampleNearest(buf, x0_out, y0_out, actualW, actualH, scale_x, scale_y);
    } else {
      await this._resampleBilinear(buf, x0_out, y0_out, actualW, actualH, scale_x, scale_y);
    }

    return {
      coord,
      data: buf,
      pixel_type: 'u16_rgb',
    };
  }

  // ── Nearest-Neighbor ─────────────────────────────────────

  private async _resampleNearest(
    buf: Buffer,
    x0_out: number,
    y0_out: number,
    tileW: number,
    tileH: number,
    scaleX: number,
    scaleY: number,
  ): Promise<void> {
    const srcW = this.srcGeom.width_px;
    const srcH = this.srcGeom.height_px;

    for (let row = 0; row < tileH; row++) {
      const y_out = y0_out + row;
      // Canonical mapping: y_in = (y_out + 0.5) / scale_y - 0.5
      const y_in_f = (y_out + 0.5) / scaleY - 0.5;
      const y_src = clamp(Math.round(y_in_f), 0, srcH - 1);

      for (let col = 0; col < tileW; col++) {
        const x_out = x0_out + col;
        const x_in_f = (x_out + 0.5) / scaleX - 0.5;
        const x_src = clamp(Math.round(x_in_f), 0, srcW - 1);

        const pixel = await this._readPixel(x_src, y_src);
        const outOff = (row * tileW + col) * BYTES_PER_PIXEL_U16;
        buf.writeUInt16BE(pixel[0], outOff);
        buf.writeUInt16BE(pixel[1], outOff + 2);
        buf.writeUInt16BE(pixel[2], outOff + 4);
      }
    }
  }

  // ── Bilinear 4-tap ───────────────────────────────────────

  private async _resampleBilinear(
    buf: Buffer,
    x0_out: number,
    y0_out: number,
    tileW: number,
    tileH: number,
    scaleX: number,
    scaleY: number,
  ): Promise<void> {
    const srcW = this.srcGeom.width_px;
    const srcH = this.srcGeom.height_px;

    for (let row = 0; row < tileH; row++) {
      const y_out = y0_out + row;
      const y_in_f = (y_out + 0.5) / scaleY - 0.5;

      const y0 = clamp(Math.floor(y_in_f), 0, srcH - 1);
      const y1 = clamp(y0 + 1, 0, srcH - 1);
      const fy = Math.max(0, Math.min(1, y_in_f - y0));

      for (let col = 0; col < tileW; col++) {
        const x_out = x0_out + col;
        const x_in_f = (x_out + 0.5) / scaleX - 0.5;

        const x0 = clamp(Math.floor(x_in_f), 0, srcW - 1);
        const x1 = clamp(x0 + 1, 0, srcW - 1);
        const fx = Math.max(0, Math.min(1, x_in_f - x0));

        // Fetch 4 neighboring pixels
        const p00 = await this._readPixel(x0, y0);
        const p10 = await this._readPixel(x1, y0);
        const p01 = await this._readPixel(x0, y1);
        const p11 = await this._readPixel(x1, y1);

        // Bilinear interpolation per channel
        const outOff = (row * tileW + col) * BYTES_PER_PIXEL_U16;
        for (let c = 0; c < 3; c++) {
          const top = (1 - fx) * p00[c] + fx * p10[c];
          const bot = (1 - fx) * p01[c] + fx * p11[c];
          const val = (1 - fy) * top + fy * bot;
          buf.writeUInt16BE(clampU16(Math.round(val)), outOff + c * 2);
        }
      }
    }
  }

  // ── Pixel Access ─────────────────────────────────────────

  /**
   * Read a single pixel at (px, py) from the upstream tile source.
   * Returns [r, g, b] as u16 values.
   */
  private async _readPixel(px: number, py: number): Promise<[number, number, number]> {
    const { tile_w, tile_h } = this.srcGeom;

    // Which upstream tile does this pixel belong to?
    const tileX = Math.floor(px / tile_w);
    const tileY = Math.floor(py / tile_h);

    const coord: TileCoordU16 = { tx: tileX, ty: tileY };
    let tile = this.cache.get(coord);
    if (!tile) {
      tile = await this.upstream.tile(coord);
      this.cache.set(coord, tile);
    }

    // Local pixel coordinates within the tile
    const localX = px - tileX * tile_w;
    const localY = py - tileY * tile_h;

    // Actual tile width (edge tiles may be smaller)
    const actualTileW = Math.min(tile_w, this.srcGeom.width_px - tileX * tile_w);

    const offset = (localY * actualTileW + localX) * BYTES_PER_PIXEL_U16;
    const r = tile.data.readUInt16BE(offset);
    const g = tile.data.readUInt16BE(offset + 2);
    const b = tile.data.readUInt16BE(offset + 4);

    return [r, g, b];
  }
}

// ── Utility ──────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampU16(value: number): number {
  return Math.max(0, Math.min(65535, value));
}
