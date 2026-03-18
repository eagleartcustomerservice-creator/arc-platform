/**
 * EFOS RIP Tile Source — Cached + Resumable + Instrumented
 *
 * Yields TileRgb8 tiles in canonical row-major order with per-tile
 * caching, resume support, and per-strip instrumentation.
 *
 * Per-strip pipeline:
 *   1. Cache scan: check all tiles in strip row via cache.get(idemKey)
 *   2. Strip skip: if ALL tiles cached → read from disk, yield, skip decode
 *   3. Decode: decoder.readRgb16Strip(y0, h) for cache misses
 *   4. Color: applyColorStageRgb16(strip, W, h, colorConfig)
 *   5. Dither: ditherRgb16ToRgb8Ordered(strip, W, h, 0, y0) → RGB8
 *   6. Split + cache: extract per-tile bytes, atomicWriteFile → cache.put
 *   7. Yield: yield each tile as TileRgb8
 *
 * Resume guarantee:
 *   • File written atomically before DB insert (no dangling DB records)
 *   • Checkpoint updated after each tile
 *   • On cache hit: SHA-256 integrity verification before yielding
 *
 * Instrumentation (per strip):
 *   • strip_cache_status: hits, misses, hit_ratio, EMA
 *   • strip_decoded: RGB16 bytes, decode throughput (MiB/s)
 *   • strip_color_done: color mode, duration
 *   • strip_dither_done: pixels, dither throughput (MPix/s)
 *   • strip_tiles_cached: new tiles, cache write throughput
 *   • strip_done: total strip time, mode (cache_replay | decoded)
 *   • tile_sample: optional per-tile event (every N tiles)
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  TileRgb8,
  TileRect,
  TileCacheStore,
  Rgb16StripDecoder,
  RipTileSourceConfig,
  EventSink,
} from '../types/efosRip.js';
import { sha256HexBytes, sha256HexString } from './efosCryptoUtil.js';
import { applyColorStageRgb16, applyColorStageRgb16Async } from './efosColorStage.js';
import { ditherRgb16ToRgb8Ordered } from './efosDitherStage.js';
import { atomicWriteFile } from './efosAtomicWrite.js';
import { EmaRate, nsToMs, bytesToMiB, pixelsToMPix, ratePerSec } from './efosRate.js';

function ceilDiv(a: number, b: number): number {
  return Math.ceil(a / b);
}

export class RipTileSourceCached {
  private decoder: Rgb16StripDecoder;
  private cache: TileCacheStore;
  private cfg: RipTileSourceConfig;
  private events?: EventSink;

  // Rolling EMA rates
  private emaDecodeMiBps = new EmaRate(0.2);
  private emaDitherMPixps = new EmaRate(0.2);
  private emaCacheHit = new EmaRate(0.2);

  constructor(
    decoder: Rgb16StripDecoder,
    cache: TileCacheStore,
    cfg: RipTileSourceConfig,
    events?: EventSink,
  ) {
    this.decoder = decoder;
    this.cache = cache;
    this.cfg = cfg;
    this.events = events;
  }

  private async emit(eventType: string, details: Record<string, unknown>): Promise<void> {
    if (!this.events) return;
    await this.events.emit(eventType, { job_id: this.cfg.job_id, ...details });
  }

  /**
   * Yield tiles in canonical row-major order (ty ascending, tx ascending).
   * For each strip row: check cache → decode if needed → color → dither →
   * split into tiles → cache misses → yield all.
   */
  async *tiles(): AsyncGenerator<TileRgb8, void, undefined> {
    const meta = this.decoder.meta();
    const W = meta.width_px;
    const H = meta.height_px;
    const tileW = this.cfg.tile_w;
    const tileH = this.cfg.tile_h;

    const tilesX = ceilDiv(W, tileW);
    const tilesY = ceilDiv(H, tileH);
    const totalTiles = tilesX * tilesY;

    // Ensure cache directory exists
    fs.mkdirSync(this.cfg.cache_dir, { recursive: true });

    let tileIndexBase = 0;
    let tileSampleCounter = 0;
    const tileSampleEvery = this.cfg.emit_tile_samples_every_n ?? 0;

    for (let ty = 0; ty < tilesY; ty++) {
      const stripStartNs = process.hrtime.bigint();
      const y0 = ty * tileH;
      const h = Math.min(tileH, H - y0);

      // ── Stage A: cache scan ──────────────────────────────
      const scanStartNs = process.hrtime.bigint();

      type CacheHit = { idemKey: string; rec: ReturnType<TileCacheStore['get']> };
      const stripCache: CacheHit[] = [];
      let hits = 0;

      for (let tx = 0; tx < tilesX; tx++) {
        const tileIndex = tileIndexBase + tx;
        const idemKey = sha256HexString(`${this.cfg.job_hash}:${tileIndex}`);
        const rec = this.cache.get(idemKey);
        stripCache.push({ idemKey, rec });
        if (rec) hits++;
      }

      const scanMs = nsToMs(process.hrtime.bigint() - scanStartNs);
      const misses = tilesX - hits;
      const hitRatio = tilesX === 0 ? 1 : hits / tilesX;
      const hitEma = this.emaCacheHit.push(hitRatio);

      await this.emit('strip_cache_status', {
        ty, y0, h, tilesX, hits, misses,
        hit_ratio: hitRatio, hit_ratio_ema: hitEma, scan_ms: scanMs,
      });

      // ── All cached → replay from disk (no decode) ────────
      if (misses === 0) {
        for (let tx = 0; tx < tilesX; tx++) {
          const { rec } = stripCache[tx];
          const tileIndex = tileIndexBase + tx;
          const tileRec = rec!;
          const filePath = tileRec.uri.replace('file://', '');
          const bytes = new Uint8Array(fs.readFileSync(filePath));

          // Integrity check
          const sha = sha256HexBytes(bytes);
          if (sha !== tileRec.tile_sha256) {
            throw new Error(
              `Tile cache corruption at index=${tileRec.tile_index}. expected=${tileRec.tile_sha256} got=${sha}`,
            );
          }

          // Optional tile sample
          if (tileSampleEvery > 0 && (tileSampleCounter++ % tileSampleEvery) === 0) {
            await this.emit('tile_sample', {
              ty, tx, tile_index: tileRec.tile_index,
              bytes: bytes.length, tile_sha256: tileRec.tile_sha256, source: 'cache',
            });
          }

          const rect: TileRect = {
            tx: tileRec.tx, ty: tileRec.ty,
            x0: tx * tileW, y0, w: tileRec.tile_w, h: tileRec.tile_h,
          };
          yield { rect, bytes };
          this.cache.checkpoint(this.cfg.job_id, tileIndex + 1, totalTiles, this.cfg.cache_dir);
        }

        const stripMs = nsToMs(process.hrtime.bigint() - stripStartNs);
        await this.emit('strip_done', { ty, mode: 'cache_replay', strip_ms: stripMs });
        tileIndexBase += tilesX;
        continue;
      }

      // ── Stage B: decode RGB16 strip (full width) ─────────
      const decodeStartNs = process.hrtime.bigint();
      const rgb16 = await this.decoder.readRgb16Strip(y0, h);
      const decodeMs = nsToMs(process.hrtime.bigint() - decodeStartNs);

      const rgb16Bytes = rgb16.length * 2;
      const decodeMiBps = ratePerSec(bytesToMiB(rgb16Bytes), decodeMs);
      const decodeMiBpsEma = this.emaDecodeMiBps.push(decodeMiBps);

      await this.emit('strip_decoded', {
        ty, y0, h, rgb16_bytes: rgb16Bytes,
        decode_ms: decodeMs, decode_mib_per_s: decodeMiBps, decode_mib_per_s_ema: decodeMiBpsEma,
      });

      // ── Stage C: color stage ─────────────────────────────
      const colorStartNs = process.hrtime.bigint();
      let rgb16c: Uint16Array;
      if (this.cfg.color_mode === 'icc_v1' && this.cfg.lcmsEngine) {
        // Three-layer ICC transform via LittleCMS (async)
        rgb16c = await applyColorStageRgb16Async(rgb16, W, h, {
          mode: 'icc_v1',
          policy_hash: this.cfg.policy_hash,
          lcmsEngine: this.cfg.lcmsEngine,
          sourceIcc: this.cfg.sourceIcc,
          sourceColorSpace: this.cfg.sourceColorSpace,
        });
      } else {
        // Identity or matrix_v1 (sync)
        rgb16c = applyColorStageRgb16(rgb16, W, h, {
          mode: this.cfg.color_mode === 'icc_v1' ? 'identity' : this.cfg.color_mode,
          policy_hash: this.cfg.policy_hash,
        });
      }
      const colorMs = nsToMs(process.hrtime.bigint() - colorStartNs);

      await this.emit('strip_color_done', {
        ty, y0, h, color_mode: this.cfg.color_mode, color_ms: colorMs,
      });

      // ── Stage D: dither RGB16 → RGB8 ─────────────────────
      const ditherStartNs = process.hrtime.bigint();
      const stripRgb8 = ditherRgb16ToRgb8Ordered(rgb16c, W, h, 0, y0);
      const ditherMs = nsToMs(process.hrtime.bigint() - ditherStartNs);

      const pixels = W * h;
      const mpixps = ratePerSec(pixelsToMPix(pixels), ditherMs);
      const mpixpsEma = this.emaDitherMPixps.push(mpixps);
      const rgb8Bytes = stripRgb8.length;
      const rgb8MiBps = ratePerSec(bytesToMiB(rgb8Bytes), ditherMs);

      await this.emit('strip_dither_done', {
        ty, y0, h, pixels, rgb8_bytes: rgb8Bytes,
        dither_ms: ditherMs, dither_mpix_per_s: mpixps,
        dither_mpix_per_s_ema: mpixpsEma, dither_mib_per_s: rgb8MiBps,
      });

      // ── Stage E: split + cache missing tiles + yield all ─
      const cacheStartNs = process.hrtime.bigint();
      let newTiles = 0;
      let cacheBytesWritten = 0;
      const channels = 3;

      for (let tx = 0; tx < tilesX; tx++) {
        const x0 = tx * tileW;
        const w = Math.min(tileW, W - x0);
        const rect: TileRect = { tx, ty, x0, y0, w, h };
        const tileIndex = tileIndexBase + tx;

        const { idemKey, rec } = stripCache[tx];

        if (rec) {
          // Cached tile replay (within a partially-cached strip)
          const filePath = rec.uri.replace('file://', '');
          const bytes = new Uint8Array(fs.readFileSync(filePath));
          const sha = sha256HexBytes(bytes);
          if (sha !== rec.tile_sha256) {
            throw new Error(
              `Tile cache corruption at index=${rec.tile_index}. expected=${rec.tile_sha256} got=${sha}`,
            );
          }

          if (tileSampleEvery > 0 && (tileSampleCounter++ % tileSampleEvery) === 0) {
            await this.emit('tile_sample', {
              ty, tx, tile_index: rec.tile_index,
              bytes: bytes.length, tile_sha256: rec.tile_sha256, source: 'cache',
            });
          }

          yield { rect: { tx: rec.tx, ty: rec.ty, x0, y0, w: rec.tile_w, h: rec.tile_h }, bytes };
          this.cache.checkpoint(this.cfg.job_id, tileIndex + 1, totalTiles, this.cfg.cache_dir);
          continue;
        }

        // Build tile bytes from full-width strip (copy only needed columns)
        const tileBytes = new Uint8Array(w * h * channels);
        for (let row = 0; row < h; row++) {
          const srcRowStart = (row * W + x0) * channels;
          const dstRowStart = row * w * channels;
          tileBytes.set(
            stripRgb8.subarray(srcRowStart, srcRowStart + w * channels),
            dstRowStart,
          );
        }

        const tileSha = sha256HexBytes(tileBytes);
        const tilePath = path.join(
          this.cfg.cache_dir,
          `${tileIndex.toString().padStart(8, '0')}_${tileSha.substring(0, 12)}.rgb8.bin`,
        );

        // Persist tile bytes atomically BEFORE DB insert (resume-safe)
        atomicWriteFile(tilePath, tileBytes);

        this.cache.put({
          job_id: this.cfg.job_id,
          idem_key: idemKey,
          tile_index: tileIndex,
          tx,
          ty,
          tile_w: w,
          tile_h: h,
          tile_sha256: tileSha,
          uri: `file://${tilePath}`,
          size_bytes: tileBytes.length,
        });

        this.cache.checkpoint(this.cfg.job_id, tileIndex + 1, totalTiles, this.cfg.cache_dir);

        newTiles++;
        cacheBytesWritten += tileBytes.length;

        if (tileSampleEvery > 0 && (tileSampleCounter++ % tileSampleEvery) === 0) {
          await this.emit('tile_sample', {
            ty, tx, tile_index: tileIndex,
            bytes: tileBytes.length, tile_sha256: tileSha, source: 'computed',
          });
        }

        yield { rect, bytes: tileBytes };
      }

      const cacheMs = nsToMs(process.hrtime.bigint() - cacheStartNs);
      const cacheMiBps = ratePerSec(bytesToMiB(cacheBytesWritten), cacheMs);

      await this.emit('strip_tiles_cached', {
        ty, y0, h, new_tiles: newTiles,
        cache_bytes_written: cacheBytesWritten, cache_ms: cacheMs, cache_mib_per_s: cacheMiBps,
      });

      const stripMs = nsToMs(process.hrtime.bigint() - stripStartNs);
      await this.emit('strip_done', {
        ty, strip_ms: stripMs, mode: 'decoded', hits, misses, new_tiles: newTiles,
      });

      tileIndexBase += tilesX;
    }
  }
}
