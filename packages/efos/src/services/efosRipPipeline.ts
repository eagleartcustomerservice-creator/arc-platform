/**
 * EFOS RIP Pipeline — FEP Stub Implementations + Orchestrator
 *
 * This file contains the pluggable pipeline stage implementations for the
 * First Executable Print (FEP) milestone. All stages are functional but
 * use simplified algorithms:
 *
 * - TiffDecoderStub: accepts raw RGB buffers (real TIFF parsing in Stage 2)
 * - DefaultGeometryEngine: nearest-neighbor resampling (Lanczos in production)
 * - IdentityColorTransform: pass-through (ICC transforms in Stage 3)
 * - ErrorDiffusionV1: deterministic Floyd-Steinberg error diffusion
 * - PlanarPacker: wraps screened pixels with SHA-256 hash
 * - CupsTransportAdapterStub: writes PDF to disk (no actual lp call)
 * - RipOrchestrator: chains all stages with state machine transitions
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ImageDecoder,
  GeometryEngine,
  ColorTransformEngine,
  CalibrationLutEngine,
  ColorPipelineConfig,
  ScreeningEngine,
  RasterPacker,
  TransportAdapter,
  DecodedImage,
  RenderPlan,
  RasterPackage,
  EfosTransportProfile,
  PreflightResult,
  TileSourceRgb8,
  TileRgb8,
  RasterManifest,
  EventSink,
} from '../types/efosRip.js';
import type EfosRipService from './efosRipService.js';
import type EfosTransportService from './efosTransportService.js';
import { CupsTransportAdapter } from './efosCupsAdapter.js';
import { tileStreamToPdfExact, type PdfMeta } from './efosPdfGenerator.js';
// Stage 3 imports
import { Rgb8ToRgb16StripAdapter, SharpTiffDecoder } from './efosDecoder.js';
import { SqliteTileCacheStore } from './efosTileCacheSqlite.js';
import { RipTileSourceCached } from './efosRipTileSource.js';
// Stage 3.5 imports
import { EfosStripEventService } from './efosStripEventService.js';
import { sealOrAssertRenderSnapshotImmutable, RenderImmutabilityError } from './efosRenderSnapshot.js';
// Three-layer color engine (Stage 3 ICC)
import { LcmsColorEngine } from './efosLcmsColorEngine.js';

interface Logger {
  info(obj: Record<string, unknown>, msg?: string): void;
  warn(obj: Record<string, unknown>, msg?: string): void;
  error(obj: Record<string, unknown>, msg?: string): void;
}

// ── TiffDecoderStub ─────────────────────────────────────────────

export class TiffDecoderStub implements ImageDecoder {
  /**
   * FEP decoder: accepts raw RGB8 buffer with a minimal header.
   * Header format (16 bytes): width(4) + height(4) + channels(4) + bitDepth(4)
   * If no header is detected, treats the entire buffer as a 1x1 RGB8 pixel minimum.
   */
  async decode(input: Buffer): Promise<DecodedImage> {
    // Try to parse header: first 16 bytes = width(u32) + height(u32) + channels(u32) + bitDepth(u32)
    if (input.length >= 16) {
      const width = input.readUInt32LE(0);
      const height = input.readUInt32LE(4);
      const channels = input.readUInt32LE(8) as 3 | 4;
      const bitDepth = input.readUInt32LE(12) as 8 | 16;

      // Sanity check: if header values look reasonable, use them
      if (
        width > 0 && width <= 100000 &&
        height > 0 && height <= 100000 &&
        (channels === 3 || channels === 4) &&
        (bitDepth === 8 || bitDepth === 16)
      ) {
        const expectedSize = 16 + width * height * channels * (bitDepth / 8);
        if (input.length >= expectedSize) {
          return {
            pixels: input.subarray(16, expectedSize),
            width,
            height,
            channels,
            bitDepth,
            format: 'raw',
          };
        }
      }
    }

    // Fallback: treat as raw RGB8 data with dimensions inferred
    // This supports simple test buffers
    const channels = 3;
    const bytesPerPixel = channels;
    const totalPixels = Math.floor(input.length / bytesPerPixel);
    if (totalPixels === 0) {
      throw new Error('DECODE_EMPTY_INPUT: Input buffer is empty or too small');
    }

    // Try to make a square-ish image
    const side = Math.floor(Math.sqrt(totalPixels));
    const width = side > 0 ? side : 1;
    const height = Math.floor(totalPixels / width);
    const usableBytes = width * height * bytesPerPixel;

    return {
      pixels: input.subarray(0, usableBytes),
      width,
      height,
      channels,
      bitDepth: 8,
      format: 'raw',
    };
  }

  supportedFormats(): string[] {
    return ['tiff', 'raw'];
  }
}

// ── DefaultGeometryEngine ───────────────────────────────────────

export class DefaultGeometryEngine implements GeometryEngine {
  computeRenderPlan(
    decoded: DecodedImage,
    spec: { dpiX: number; dpiY: number; tileSize: number },
  ): RenderPlan {
    // For FEP: output dimensions = input dimensions (no DPI-based scaling)
    // In production this would compute from physical size + target DPI
    const outputWidthPx = decoded.width;
    const outputHeightPx = decoded.height;
    const tileSize = spec.tileSize;

    // Compute tile grid
    const tilesX = Math.ceil(outputWidthPx / tileSize);
    const tilesY = Math.ceil(outputHeightPx / tileSize);
    const tiles: Array<{ x: number; y: number; w: number; h: number }> = [];

    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const x = tx * tileSize;
        const y = ty * tileSize;
        const w = Math.min(tileSize, outputWidthPx - x);
        const h = Math.min(tileSize, outputHeightPx - y);
        tiles.push({ x, y, w, h });
      }
    }

    return {
      targetDpiX: spec.dpiX,
      targetDpiY: spec.dpiY,
      outputWidthPx,
      outputHeightPx,
      tileSize,
      scaleFactor: 1.0,
      tiles,
    };
  }

  async resample(decoded: DecodedImage, plan: RenderPlan): Promise<Buffer> {
    // FEP: pass-through (no resampling if dimensions match)
    if (decoded.width === plan.outputWidthPx && decoded.height === plan.outputHeightPx) {
      return Buffer.from(decoded.pixels);
    }

    // Nearest-neighbor resize for FEP
    const channels = decoded.channels;
    const bytesPerPixel = channels * (decoded.bitDepth / 8);
    const srcStride = decoded.width * bytesPerPixel;
    const dstStride = plan.outputWidthPx * bytesPerPixel;
    const output = Buffer.alloc(plan.outputWidthPx * plan.outputHeightPx * bytesPerPixel);

    for (let y = 0; y < plan.outputHeightPx; y++) {
      const srcY = Math.min(Math.floor(y * decoded.height / plan.outputHeightPx), decoded.height - 1);
      for (let x = 0; x < plan.outputWidthPx; x++) {
        const srcX = Math.min(Math.floor(x * decoded.width / plan.outputWidthPx), decoded.width - 1);
        const srcOffset = srcY * srcStride + srcX * bytesPerPixel;
        const dstOffset = y * dstStride + x * bytesPerPixel;
        decoded.pixels.copy(output, dstOffset, srcOffset, srcOffset + bytesPerPixel);
      }
    }

    return output;
  }
}

// ── CanonicalGeometryEngine (Option A) ─────────────────────────────────

export class CanonicalGeometryEngine implements GeometryEngine {
  /**
   * Option A canonical geometry engine.
   *
   * Rule: width_px = round(width_in × dpiX) — no fractional DPI, no OS scaling.
   * Fit modes (EFOS-owned, OS never touches):
   *   exact  — declared inches → exact pixel count
   *   fit    — preserve source aspect ratio, fit inside declared box
   *   fill   — crop source center to fill declared box exactly
   *
   * Falls back to dimension-passthrough when widthIn/heightIn not provided
   * (FEP compatibility — raw buffer test path).
   */
  computeRenderPlan(
    decoded: DecodedImage,
    spec: {
      dpiX: number;
      dpiY: number;
      tileSize: number;
      widthIn?: number;
      heightIn?: number;
      fitMode?: 'exact' | 'fit' | 'fill';
    },
  ): RenderPlan {
    const fitMode = spec.fitMode ?? 'exact';
    let targetW: number;
    let targetH: number;

    if (spec.widthIn && spec.heightIn) {
      // Canonical: round(inches × DPI) — no fractional dimensions
      targetW = Math.round(spec.widthIn * spec.dpiX);
      targetH = Math.round(spec.heightIn * spec.dpiY);

      if (fitMode === 'fit') {
        // Preserve source aspect ratio; fit inside declared box
        const srcAspect = decoded.width / decoded.height;
        const tgtAspect = targetW / targetH;
        if (srcAspect > tgtAspect) {
          // Width-limited — shrink height to match
          targetH = Math.round(targetW / srcAspect);
        } else {
          // Height-limited — shrink width to match
          targetW = Math.round(targetH * srcAspect);
        }
      }
      // 'exact': use declared dimensions
      // 'fill' : use declared dimensions; resample crops source to fill
    } else {
      // FEP compatibility: no physical dimensions — passthrough
      targetW = decoded.width;
      targetH = decoded.height;
    }

    const tileSize = spec.tileSize;
    const tilesX = Math.ceil(targetW / tileSize);
    const tilesY = Math.ceil(targetH / tileSize);
    const tiles: Array<{ x: number; y: number; w: number; h: number }> = [];

    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const x = tx * tileSize;
        const y = ty * tileSize;
        const w = Math.min(tileSize, targetW - x);
        const h = Math.min(tileSize, targetH - y);
        tiles.push({ x, y, w, h });
      }
    }

    return {
      targetDpiX: spec.dpiX,
      targetDpiY: spec.dpiY,
      outputWidthPx: targetW,
      outputHeightPx: targetH,
      tileSize,
      scaleFactor: decoded.width > 0 ? targetW / decoded.width : 1.0,
      fitMode,
      tiles,
    };
  }

  async resample(decoded: DecodedImage, plan: RenderPlan): Promise<Buffer> {
    // Passthrough if already the right size
    if (decoded.width === plan.outputWidthPx && decoded.height === plan.outputHeightPx) {
      return Buffer.from(decoded.pixels);
    }

    const fitMode = plan.fitMode ?? 'exact';
    const channels = decoded.channels;
    const bpc = decoded.bitDepth / 8; // bytes per channel
    const bytesPerPixel = channels * bpc;

    // For fill mode: first crop source to match target aspect ratio
    let srcPixels: Buffer = Buffer.from(decoded.pixels);
    let srcW = decoded.width;
    let srcH = decoded.height;

    if (fitMode === 'fill' && srcW > 0 && srcH > 0) {
      const targetAspect = plan.outputWidthPx / plan.outputHeightPx;
      const srcAspect = srcW / srcH;
      let cropW: number;
      let cropH: number;
      let cropX: number;
      let cropY: number;

      if (srcAspect > targetAspect) {
        // Source wider — crop left/right
        cropH = srcH;
        cropW = Math.round(srcH * targetAspect);
        cropX = Math.round((srcW - cropW) / 2);
        cropY = 0;
      } else {
        // Source taller — crop top/bottom
        cropW = srcW;
        cropH = Math.round(srcW / targetAspect);
        cropX = 0;
        cropY = Math.round((srcH - cropH) / 2);
      }

      const srcStride = srcW * bytesPerPixel;
      const dstStride = cropW * bytesPerPixel;
      const cropped = Buffer.alloc(cropW * cropH * bytesPerPixel);
      for (let row = 0; row < cropH; row++) {
        const s = (cropY + row) * srcStride + cropX * bytesPerPixel;
        cropped.copy(cropped, row * dstStride, 0, 0); // fix: copy from srcPixels
        srcPixels.copy(cropped, row * dstStride, s, s + dstStride);
      }
      srcPixels = cropped;
      srcW = cropW;
      srcH = cropH;
    }

    // Bilinear resample from (srcW×srcH) → (outputWidthPx×outputHeightPx)
    const output = Buffer.alloc(plan.outputWidthPx * plan.outputHeightPx * bytesPerPixel);
    const srcStride = srcW * bytesPerPixel;
    const dstStride = plan.outputWidthPx * bytesPerPixel;

    for (let y = 0; y < plan.outputHeightPx; y++) {
      const srcYf = y * (srcH - 1) / Math.max(1, plan.outputHeightPx - 1);
      const y0 = Math.min(Math.floor(srcYf), srcH - 1);
      const y1 = Math.min(y0 + 1, srcH - 1);
      const dy = srcYf - y0;

      for (let x = 0; x < plan.outputWidthPx; x++) {
        const srcXf = x * (srcW - 1) / Math.max(1, plan.outputWidthPx - 1);
        const x0 = Math.min(Math.floor(srcXf), srcW - 1);
        const x1 = Math.min(x0 + 1, srcW - 1);
        const dx = srcXf - x0;

        const dstBase = y * dstStride + x * bytesPerPixel;
        const s00 = y0 * srcStride + x0 * bytesPerPixel;
        const s10 = y0 * srcStride + x1 * bytesPerPixel;
        const s01 = y1 * srcStride + x0 * bytesPerPixel;
        const s11 = y1 * srcStride + x1 * bytesPerPixel;

        if (decoded.bitDepth === 8) {
          for (let c = 0; c < channels; c++) {
            const v = srcPixels[s00 + c] * (1 - dx) * (1 - dy)
                    + srcPixels[s10 + c] * dx       * (1 - dy)
                    + srcPixels[s01 + c] * (1 - dx) * dy
                    + srcPixels[s11 + c] * dx       * dy;
            output[dstBase + c] = Math.round(Math.max(0, Math.min(255, v)));
          }
        } else {
          // 16-bit: 2 bytes per channel, little-endian
          for (let c = 0; c < channels; c++) {
            const p00 = srcPixels.readUInt16LE(s00 + c * 2);
            const p10 = srcPixels.readUInt16LE(s10 + c * 2);
            const p01 = srcPixels.readUInt16LE(s01 + c * 2);
            const p11 = srcPixels.readUInt16LE(s11 + c * 2);
            const v = p00 * (1 - dx) * (1 - dy)
                    + p10 * dx       * (1 - dy)
                    + p01 * (1 - dx) * dy
                    + p11 * dx       * dy;
            output.writeUInt16LE(
              Math.round(Math.max(0, Math.min(65535, v))),
              dstBase + c * 2,
            );
          }
        }
      }
    }

    return output;
  }
}

// ── IdentityColorTransform ──────────────────────────────────────

export class IdentityColorTransform implements ColorTransformEngine {
  /**
   * FEP stub: returns input unchanged (identity transform).
   * Production will implement ICC profile-based PCS transforms.
   */
  async transform(
    pixels: Buffer,
    _width: number,
    _height: number,
    _channels: number,
    _context?: { iccProfile?: Buffer; sourceColorSpace?: 'rgb' | 'gray' },
  ): Promise<Buffer> {
    return Buffer.from(pixels);
  }
}

// ── ColorPipelineV2 (Option A §3 — Three-Layer Architecture) ─────

export class ColorPipelineV2 implements ColorTransformEngine {
  private config: ColorPipelineConfig;
  private lcmsEngine: LcmsColorEngine | null = null;

  constructor(
    config?: ColorPipelineConfig,
    lcmsEngine?: LcmsColorEngine,
  ) {
    this.config = config ?? { mode: 'identity', requireInputProfile: false };
    this.lcmsEngine = lcmsEngine ?? null;
  }

  /** Get the active rendering intents for this pipeline instance */
  getIntents(): { normalizationIntent: string; outputIntent: string } {
    return {
      normalizationIntent: this.config.normalizationIntent ?? 'relative_colorimetric',
      outputIntent: this.config.outputIntent ?? 'relative_colorimetric',
    };
  }

  /**
   * Three-layer color pipeline with lane assignment and policy enforcement.
   *
   * Three-layer architecture:
   *   Layer 1 — Working space: AdobeRGB (fixed, configured at engine init)
   *   Layer 2 — Normalization: source ICC → AdobeRGB (if source ≠ working space)
   *   Layer 3 — Output: AdobeRGB → device ICC (if media profile assigned)
   *
   * Lane assignment:
   *   S — Standard:    input ICC profile present; full three-layer transform
   *   P — Pass-through: no ICC profile; identity only (or quarantine if required)
   *
   * Modes:
   *   identity   — pass-through for both lanes (FEP default)
   *   matrix_v1  — placeholder for 3×3 matrix transform
   *   icc_v1     — full three-layer ICC transform via LittleCMS
   *
   * Policy: requireInputProfile=true → quarantine (hard fail) if no ICC profile.
   */
  async transform(
    pixels: Buffer,
    width: number,
    height: number,
    channels: number,
    context?: { iccProfile?: Buffer; sourceColorSpace?: 'rgb' | 'gray' },
  ): Promise<Buffer> {
    const hasProfile = !!(context?.iccProfile && context.iccProfile.length > 0);

    if (this.config.requireInputProfile && !hasProfile) {
      throw Object.assign(
        new Error(
          'Color pipeline: input ICC profile required by policy but not present in source file',
        ),
        { code: 'COLOR_QUARANTINE_NO_PROFILE' },
      );
    }

    // Identity mode — both lanes pass through unchanged
    if (this.config.mode === 'identity' || this.config.mode === 'matrix_v1') {
      return Buffer.from(pixels);
    }

    // ICC v1 mode — three-layer transform via LcmsColorEngine
    if (this.config.mode === 'icc_v1') {
      if (!this.lcmsEngine) {
        throw Object.assign(
          new Error('Color pipeline icc_v1: LcmsColorEngine not configured'),
          { code: 'COLOR_ENGINE_MISSING' },
        );
      }

      // The LcmsColorEngine handles all three layers internally:
      //   - If hasProfile: Layer 2 normalizes source → AdobeRGB (if needed)
      //   - For Gray ICC profiles: extracts R channel, Gray→AdobeRGB transform
      //   - If no profile and source was gray: uses default Gray Gamma 2.2
      //   - Layer 3 transforms AdobeRGB → device (if media profile assigned)
      //   - If !hasProfile and no device profile: identity pass-through
      return this.lcmsEngine.transform(pixels, width, height, channels, context);
    }

    return Buffer.from(pixels);
  }

  /**
   * Detect profile mismatch between source ICC and working space.
   * Delegates to the underlying LcmsColorEngine.
   */
  async detectProfileMismatch(
    sourceIccBytes: Buffer,
  ): Promise<import('./efosLcmsColorEngine.js').ProfileMismatchInfo | null> {
    if (!this.lcmsEngine || this.config.mode !== 'icc_v1') return null;
    return this.lcmsEngine.detectProfileMismatch(sourceIccBytes);
  }

  /**
   * Set or replace the device/media ICC profile (Layer 3).
   * Delegates to the underlying LcmsColorEngine.
   */
  async setDeviceProfile(deviceIccBytes: Buffer): Promise<void> {
    if (!this.lcmsEngine) {
      throw Object.assign(
        new Error('Color pipeline: cannot set device profile without LcmsColorEngine'),
        { code: 'COLOR_ENGINE_MISSING' },
      );
    }
    return this.lcmsEngine.setDeviceProfile(deviceIccBytes);
  }

  /** Get the LcmsColorEngine instance (for direct access) */
  getEngine(): LcmsColorEngine | null {
    return this.lcmsEngine;
  }

  /**
   * Destroy the underlying LittleCMS engine (release WASM handles).
   * Call this when the pipeline is being torn down.
   */
  destroy(): void {
    if (this.lcmsEngine) {
      this.lcmsEngine.destroy();
      this.lcmsEngine = null;
    }
  }

  version(): string {
    return `color_pipeline_v2_${this.config.mode}`;
  }
}

// ── IdentityCalibrationLut (Option A §4 slot) ────────────────────

export class IdentityCalibrationLut implements CalibrationLutEngine {
  /**
   * Identity calibration LUT — slot exists for future device-specific LUT.
   * Version string is recorded so the audit trail always shows which LUT ran.
   * Determinism: same input → same output (trivially, since it's identity).
   */
  async apply(
    pixels: Buffer,
    _width: number,
    _height: number,
    _channels: number,
  ): Promise<Buffer> {
    return Buffer.from(pixels);
  }

  version(): string {
    return 'identity_lut_v1';
  }
}

// ── ErrorDiffusionV1 ────────────────────────────────────────────

export class ErrorDiffusionV1 implements ScreeningEngine {
  /**
   * Deterministic Floyd-Steinberg error diffusion on RGB8 data.
   *
   * Determinism guarantee: same input bytes → same output bytes.
   * No random seed, no parallelism variance, purely sequential processing.
   */
  async screen(
    pixels: Buffer,
    width: number,
    height: number,
    _version: string,
  ): Promise<Buffer> {
    // Work on a copy to avoid mutating input
    const output = Buffer.from(pixels);
    const channels = 3; // RGB8

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * channels;

        for (let c = 0; c < channels; c++) {
          const oldVal = output[idx + c];
          // Quantize to nearest (simple 1-bit per channel for FEP demo)
          // In production, this quantizes to the printer's output levels
          const newVal = oldVal < 128 ? 0 : 255;
          output[idx + c] = newVal;

          const error = oldVal - newVal;

          // Floyd-Steinberg diffusion kernel:
          //        * 7/16
          // 3/16 5/16 1/16
          if (x + 1 < width) {
            output[idx + c + channels] = Math.max(0, Math.min(255,
              output[idx + c + channels] + Math.round(error * 7 / 16)));
          }
          if (y + 1 < height) {
            const belowIdx = ((y + 1) * width + x) * channels;
            if (x - 1 >= 0) {
              output[belowIdx + c - channels] = Math.max(0, Math.min(255,
                output[belowIdx + c - channels] + Math.round(error * 3 / 16)));
            }
            output[belowIdx + c] = Math.max(0, Math.min(255,
              output[belowIdx + c] + Math.round(error * 5 / 16)));
            if (x + 1 < width) {
              output[belowIdx + c + channels] = Math.max(0, Math.min(255,
                output[belowIdx + c + channels] + Math.round(error * 1 / 16)));
            }
          }
        }
      }
    }

    return output;
  }

  version(): string {
    return 'error_diffusion_v1';
  }
}

// ── PassThroughScreeningEngine ────────────────────────────────
/**
 * Pass-through screening — sends continuous-tone RGB data to the printer
 * driver without any quantization or dithering. Use this for inkjet printers
 * like the Epson SC-P9500 where the driver handles its own screening
 * (AMScreen). ErrorDiffusionV1 double-screens and causes visible grain.
 */
export class PassThroughScreeningEngine implements ScreeningEngine {
  async screen(
    pixels: Buffer,
    _width: number,
    _height: number,
    _version: string,
  ): Promise<Buffer> {
    return Buffer.from(pixels);
  }

  version(): string {
    return 'passthrough_v1';
  }
}

// ── PlanarPacker ────────────────────────────────────────────────

export class PlanarPacker implements RasterPacker {
  async pack(
    screenedPixels: Buffer,
    width: number,
    height: number,
    dpiX: number,
    dpiY: number,
  ): Promise<RasterPackage> {
    const sha256 = crypto.createHash('sha256').update(screenedPixels).digest('hex');

    return {
      rasterData: screenedPixels,
      width,
      height,
      dpiX,
      dpiY,
      sha256,
      screeningVersion: 'error_diffusion_v1',
      format: 'rgb8',
    };
  }
}

// ── CupsTransportAdapterStub ────────────────────────────────────

export class CupsTransportAdapterStub implements TransportAdapter {
  private transportService: EfosTransportService;

  constructor(transportService: EfosTransportService) {
    this.transportService = transportService;
  }

  /**
   * FEP stub: writes raster data as a raw file to the output directory.
   * Production will generate a PDF with exact MediaBox and invoke `lp`.
   */
  async spool(
    rasterPkg: RasterPackage,
    profile: EfosTransportProfile,
  ): Promise<{ spoolPath: string; sha256: string }> {
    // Determine output directory
    const outputDir = path.join(
      process.cwd(),
      'efos-spool',
      profile.transport_profile_id,
    );

    // Ensure output directory exists
    fs.mkdirSync(outputDir, { recursive: true });

    // Write raster data to file
    const filename = `raster_${rasterPkg.sha256.substring(0, 12)}_${rasterPkg.width}x${rasterPkg.height}.rgb8`;
    const spoolPath = path.join(outputDir, filename);
    fs.writeFileSync(spoolPath, rasterPkg.rasterData);

    // Compute SHA-256 of the written file
    const fileData = fs.readFileSync(spoolPath);
    const sha256 = crypto.createHash('sha256').update(fileData).digest('hex');

    return { spoolPath, sha256 };
  }

  preflight(
    rasterPkg: RasterPackage,
    profile: EfosTransportProfile,
  ): PreflightResult {
    return this.transportService.runPreflight(rasterPkg, profile);
  }
}

// ── Sidecar Writer (Option A §1.2 raster package contract) ───────

/**
 * Write job.sidecar.json alongside the raster output.
 *
 * Option A package layout:
 *   job.sidecar.json  — job ticket + plan + hashes
 *   job.raster.bin    — canonical RGB8 bytes
 *   job.manifest.json — tile hashes + geometry (from tileStreamToPdfExact)
 */
function writeSidecarJson(
  outputDir: string,
  jobId: string,
  rasterPkg: RasterPackage,
  plan: RenderPlan,
  iccProfilePresent: boolean,
): void {
  const sidecar = {
    schema: 'efos.sidecar.v1',
    job_id: jobId,
    format: 'rgb8_interleaved',
    width_px: rasterPkg.width,
    height_px: rasterPkg.height,
    dpi_x: rasterPkg.dpiX,
    dpi_y: rasterPkg.dpiY,
    raster_sha256: rasterPkg.sha256,
    raster_file: 'job.raster.bin',
    fit_mode: plan.fitMode ?? 'exact',
    scale_factor: plan.scaleFactor,
    screening_version: rasterPkg.screeningVersion,
    color_lane: iccProfilePresent ? 'S' : 'P',
    created_at: new Date().toISOString(),
  };
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, 'job.sidecar.json'),
    JSON.stringify(sidecar, null, 2),
  );
}

// ── Tile Stream Transport ────────────────────────────────────────

/**
 * Extended transport adapter that supports tile-stream → PDF spooling.
 * Used by processJobTileStream() for zero-file raster → PDF pipeline.
 */
export interface TileStreamTransportAdapter extends TransportAdapter {
  spoolTileStream(
    tiles: TileSourceRgb8,
    widthPx: number,
    heightPx: number,
    tileW: number,
    tileH: number,
    dpiX: number,
    dpiY: number,
    profile: EfosTransportProfile,
    outputPath: string,
  ): Promise<{ spoolPath: string; sha256: string; manifest: RasterManifest; pdfMeta: PdfMeta }>;
}

// ── RipOrchestrator ─────────────────────────────────────────────

export interface RipOrchestratorDeps {
  decoder: ImageDecoder;
  geometry: GeometryEngine;
  color: ColorTransformEngine;
  calibration?: CalibrationLutEngine; // Option A: LUT stage between color and screening
  screening: ScreeningEngine;
  packer: RasterPacker;
  transport: TransportAdapter;
  ripService: EfosRipService;
  transportService: EfosTransportService;
  tileStreamTransport?: TileStreamTransportAdapter;
  logger?: Logger;
  // Stage 3: tile cache support
  db?: import('better-sqlite3').Database;
  cacheBaseDir?: string;
}

export interface ProcessJobResult {
  success: boolean;
  jobHash?: string;
  rasterSha256?: string;
  error?: string;
  errorCode?: string;
}

export class RipOrchestrator {
  private deps: RipOrchestratorDeps;
  private log?: Logger;

  constructor(deps: RipOrchestratorDeps) {
    this.deps = deps;
    this.log = deps.logger;
  }

  async processJob(jobId: string): Promise<ProcessJobResult> {
    const { decoder, geometry, color, screening, packer, transport, ripService, transportService } = this.deps;

    try {
      // Get the job (must be in 'claimed' status)
      const job = ripService.getJob(jobId);
      if (!job) {
        return { success: false, error: 'Job not found', errorCode: 'JOB_NOT_FOUND' };
      }
      if (job.status !== 'claimed') {
        return { success: false, error: `Job must be in claimed status, got: ${job.status}`, errorCode: 'INVALID_STATUS' };
      }

      // Load transport profile
      const profile = job.transport_profile_id
        ? transportService.getProfile(job.transport_profile_id)
        : null;

      // ── Stage 1: Decode ─────────────────────────────────
      ripService.transitionJob(jobId, 'decoding');
      const decodeStart = Date.now();
      ripService.logEvent(jobId, 'decode', 'started');

      let sourceData: Buffer;
      try {
        sourceData = fs.readFileSync(job.source_file_path!);
      } catch {
        throw Object.assign(new Error(`Source file not found: ${job.source_file_path}`), { code: 'DECODE_FILE_NOT_FOUND' });
      }

      const decoded = await decoder.decode(sourceData);
      const decodeSha = crypto.createHash('sha256').update(decoded.pixels).digest('hex');

      // Update job dimensions from decoded image
      ripService.updateJobDimensions(jobId, decoded.width, decoded.height);

      ripService.logEvent(jobId, 'decode', 'completed', {
        sha256After: decodeSha,
        durationMs: Date.now() - decodeStart,
        metadata: { width: decoded.width, height: decoded.height, channels: decoded.channels, format: decoded.format },
      });

      // ── Stage 2: Geometry ───────────────────────────────
      ripService.transitionJob(jobId, 'geometry');
      const geoStart = Date.now();
      ripService.logEvent(jobId, 'geometry', 'started', { sha256Before: decodeSha });

      const plan = geometry.computeRenderPlan(decoded, {
        dpiX: job.dpi_x,
        dpiY: job.dpi_y,
        tileSize: job.tile_size,
        widthIn: job.width_in ?? undefined,
        heightIn: job.height_in ?? undefined,
        fitMode: (job.fit_mode as 'exact' | 'fit' | 'fill') ?? undefined,
      });
      const resampledPixels = await geometry.resample(decoded, plan);
      const geoSha = crypto.createHash('sha256').update(resampledPixels).digest('hex');

      ripService.logEvent(jobId, 'geometry', 'completed', {
        sha256Before: decodeSha,
        sha256After: geoSha,
        durationMs: Date.now() - geoStart,
        metadata: { outputWidth: plan.outputWidthPx, outputHeight: plan.outputHeightPx, tiles: plan.tiles.length, fitMode: plan.fitMode ?? 'exact' },
      });

      // ── Stage 3: Color ──────────────────────────────────
      ripService.transitionJob(jobId, 'color');
      const colorStart = Date.now();
      const iccProfilePresent = !!(decoded.iccProfile && decoded.iccProfile.length > 0);
      const colorLane = iccProfilePresent ? 'S' : 'P';
      // Resolve active rendering intents
      const colorV2 = color as ColorPipelineV2 | undefined;
      const activeIntents = colorV2?.getIntents?.() ?? {
        normalizationIntent: 'relative_colorimetric',
        outputIntent: 'relative_colorimetric',
      };
      ripService.logEvent(jobId, 'pcs_transform', 'started', {
        sha256Before: geoSha,
        metadata: {
          color_lane: colorLane,
          icc_profile_present: iccProfilePresent,
          normalization_intent: activeIntents.normalizationIntent,
          output_intent: activeIntents.outputIntent,
        },
      });

      // Pass embedded ICC profile and source color space for three-layer color transform
      // For grayscale sources: engine uses Gray→AdobeRGB normalization (gamma 2.2 linearization)
      const colorPixels = await color.transform(
        resampledPixels,
        plan.outputWidthPx,
        plan.outputHeightPx,
        decoded.channels,
        { iccProfile: decoded.iccProfile, sourceColorSpace: decoded.sourceColorSpace },
      );
      const colorSha = crypto.createHash('sha256').update(colorPixels).digest('hex');

      ripService.logEvent(jobId, 'pcs_transform', 'completed', {
        sha256Before: geoSha,
        sha256After: colorSha,
        durationMs: Date.now() - colorStart,
        metadata: {
          color_lane: colorLane,
          normalization_intent: activeIntents.normalizationIntent,
          output_intent: activeIntents.outputIntent,
        },
      });

      ripService.updateJobColorMeta(jobId, {
        input_color_profile_status: iccProfilePresent ? 'present' : 'missing',
        color_lane: colorLane,
        normalization_intent: activeIntents.normalizationIntent,
        output_intent: activeIntents.outputIntent,
      });

      // ── Stage 3.5: Calibration LUT (Option A) ──────────────────────
      ripService.transitionJob(jobId, 'calibration');
      const calibStart = Date.now();
      ripService.logEvent(jobId, 'calibration', 'started', { sha256Before: colorSha });

      const calibInst = this.deps.calibration;
      const calibratedPixels = calibInst
        ? await calibInst.apply(colorPixels, plan.outputWidthPx, plan.outputHeightPx, decoded.channels)
        : colorPixels;
      const calibSha = calibInst
        ? crypto.createHash('sha256').update(calibratedPixels).digest('hex')
        : colorSha;

      ripService.logEvent(jobId, 'calibration', 'completed', {
        sha256Before: colorSha,
        sha256After: calibSha,
        durationMs: Date.now() - calibStart,
        metadata: { version: calibInst?.version() ?? 'identity_lut_v1' },
      });

      ripService.updateJobColorMeta(jobId, { calibration_lut_version: calibInst?.version() ?? 'identity_lut_v1' });

      // ── Stage 4: Screening ──────────────────────────────
      ripService.transitionJob(jobId, 'screening');
      const screenStart = Date.now();
      ripService.logEvent(jobId, 'screening', 'started', { sha256Before: calibSha });

      const screenedPixels = await screening.screen(calibratedPixels, plan.outputWidthPx, plan.outputHeightPx, screening.version());
      const screenSha = crypto.createHash('sha256').update(screenedPixels).digest('hex');

      ripService.logEvent(jobId, 'screening', 'completed', {
        sha256Before: calibSha,
        sha256After: screenSha,
        durationMs: Date.now() - screenStart,
      });

      // ── Stage 5: Pack ───────────────────────────────────
      ripService.transitionJob(jobId, 'packing');
      const packStart = Date.now();
      ripService.logEvent(jobId, 'pack', 'started', { sha256Before: screenSha });

      const rasterPkg = await packer.pack(screenedPixels, plan.outputWidthPx, plan.outputHeightPx, job.dpi_x, job.dpi_y);

      ripService.logEvent(jobId, 'pack', 'completed', {
        sha256After: rasterPkg.sha256,
        durationMs: Date.now() - packStart,
      });

      // Register raster package artifact
      ripService.registerArtifact(jobId, 'raster_package', `memory://${rasterPkg.sha256}`, {
        sha256: rasterPkg.sha256,
        sizeBytes: rasterPkg.rasterData.length,
      });

      // Write Option A sidecar JSON (non-fatal)
      try {
        writeSidecarJson(path.join(process.cwd(), 'efos-spool', jobId), jobId, rasterPkg, plan, !!(decoded.iccProfile));
      } catch {
        this.log?.warn({ jobId }, 'writeSidecarJson failed — non-fatal');
      }

      // ── Stage 6: Spool ──────────────────────────────────
      ripService.transitionJob(jobId, 'spooling');
      const spoolStart = Date.now();

      // Preflight check (if transport profile exists)
      if (profile) {
        ripService.logEvent(jobId, 'preflight', 'started');
        const preflightResult = transport.preflight(rasterPkg, profile);

        if (!preflightResult.passed) {
          const failedGates = preflightResult.gates.filter((g) => !g.passed);
          const errorCode = failedGates[0]?.errorCode ?? 'PREFLIGHT_FAILED';
          const errorMessage = `Preflight failed: ${failedGates.map((g) => g.gate).join(', ')}`;

          ripService.logEvent(jobId, 'preflight', 'failed', {
            message: errorMessage,
            metadata: { gates: preflightResult.gates },
          });

          ripService.failJob(jobId, errorCode, errorMessage);
          return { success: false, error: errorMessage, errorCode };
        }

        ripService.logEvent(jobId, 'preflight', 'completed', {
          metadata: { gates: preflightResult.gates },
        });
      }

      // Spool
      ripService.logEvent(jobId, 'spool', 'started');

      let spoolResult: { spoolPath: string; sha256: string };
      if (profile) {
        spoolResult = await transport.spool(rasterPkg, profile);
      } else {
        // No transport profile — just record the raster hash
        spoolResult = { spoolPath: 'none', sha256: rasterPkg.sha256 };
      }

      ripService.logEvent(jobId, 'spool', 'completed', {
        sha256After: spoolResult.sha256,
        durationMs: Date.now() - spoolStart,
        metadata: { spoolPath: spoolResult.spoolPath },
      });

      // Register spool artifact
      if (spoolResult.spoolPath !== 'none') {
        ripService.registerArtifact(jobId, 'spool_file', spoolResult.spoolPath, {
          sha256: spoolResult.sha256,
        });
      }

      // ── Complete ────────────────────────────────────────
      const updatedJob = ripService.getJob(jobId)!;
      const jobHash = ripService.computeJobHash(
        updatedJob.input_sha256,
        rasterPkg.sha256,
        updatedJob.job_spec_hash,
        updatedJob.engine_build_id,
        updatedJob.screening_version,
      );

      ripService.completeJob(jobId, rasterPkg.sha256, jobHash);

      ripService.logEvent(jobId, 'complete', 'completed', {
        metadata: { rasterSha256: rasterPkg.sha256, jobHash },
      });

      this.log?.info({ jobId, jobHash, rasterSha256: rasterPkg.sha256 }, 'RIP job completed successfully');

      return {
        success: true,
        jobHash,
        rasterSha256: rasterPkg.sha256,
      };
    } catch (err: unknown) {
      const error = err as Error & { code?: string };
      const errorCode = error.code ?? 'PIPELINE_ERROR';
      const errorMessage = error.message ?? 'Unknown pipeline error';

      this.log?.error({ jobId, errorCode, error: errorMessage }, 'RIP pipeline error');

      try {
        ripService.failJob(jobId, errorCode, errorMessage);
        ripService.logEvent(jobId, 'complete', 'failed', { message: errorMessage });
      } catch {
        // Job may already be in terminal state
      }

      return { success: false, error: errorMessage, errorCode };
    }
  }

  /**
   * Tile-stream pipeline: processes a job using tile-based streaming.
   * Instead of materializing the full raster in memory, tiles are streamed
   * directly through screening → PDF generation.
   *
   * Flow: decode → geometry plan → generate tiles (color+screen per tile)
   *       → tileStreamToPdfExact → spool PDF → complete
   */
  async processJobTileStream(jobId: string): Promise<ProcessJobResult> {
    const { decoder, geometry, color, screening, ripService, transportService } = this.deps;
    const tileTransport = this.deps.tileStreamTransport;

    if (!tileTransport) {
      return { success: false, error: 'No tile stream transport adapter configured', errorCode: 'NO_TILE_TRANSPORT' };
    }

    try {
      const job = ripService.getJob(jobId);
      if (!job) {
        return { success: false, error: 'Job not found', errorCode: 'JOB_NOT_FOUND' };
      }
      if (job.status !== 'claimed') {
        return { success: false, error: `Job must be in claimed status, got: ${job.status}`, errorCode: 'INVALID_STATUS' };
      }

      const profile = job.transport_profile_id
        ? transportService.getProfile(job.transport_profile_id)
        : null;

      // ── Decode ──────────────────────────────────────────
      ripService.transitionJob(jobId, 'decoding');
      const decodeStart = Date.now();
      ripService.logEvent(jobId, 'decode', 'started');

      let sourceData: Buffer;
      try {
        sourceData = fs.readFileSync(job.source_file_path!);
      } catch {
        throw Object.assign(new Error(`Source file not found: ${job.source_file_path}`), { code: 'DECODE_FILE_NOT_FOUND' });
      }

      const decoded = await decoder.decode(sourceData);
      const decodeSha = crypto.createHash('sha256').update(decoded.pixels).digest('hex');
      ripService.updateJobDimensions(jobId, decoded.width, decoded.height);

      ripService.logEvent(jobId, 'decode', 'completed', {
        sha256After: decodeSha,
        durationMs: Date.now() - decodeStart,
        metadata: { width: decoded.width, height: decoded.height, channels: decoded.channels, format: decoded.format },
      });

      // ── Geometry ────────────────────────────────────────
      ripService.transitionJob(jobId, 'geometry');
      const geoStart = Date.now();
      ripService.logEvent(jobId, 'geometry', 'started', { sha256Before: decodeSha });

      const plan = geometry.computeRenderPlan(decoded, {
        dpiX: job.dpi_x,
        dpiY: job.dpi_y,
        tileSize: job.tile_size,
        widthIn: job.width_in ?? undefined,
        heightIn: job.height_in ?? undefined,
        fitMode: (job.fit_mode as 'exact' | 'fit' | 'fill') ?? undefined,
      });
      const resampledPixels = await geometry.resample(decoded, plan);
      const geoSha = crypto.createHash('sha256').update(resampledPixels).digest('hex');

      ripService.logEvent(jobId, 'geometry', 'completed', {
        sha256Before: decodeSha,
        sha256After: geoSha,
        durationMs: Date.now() - geoStart,
        metadata: { outputWidth: plan.outputWidthPx, outputHeight: plan.outputHeightPx, tiles: plan.tiles.length, fitMode: plan.fitMode ?? 'exact' },
      });

      // ── Color + Screening + Tile Generator ──────────────
      // Transition through color and screening stages
      ripService.transitionJob(jobId, 'color');
      const tileIccPresent = !!(decoded.iccProfile && decoded.iccProfile.length > 0);
      const tileColorLane = tileIccPresent ? 'S' : 'P';
      // Resolve active rendering intents for tile-stream pipeline
      const tileColorV2 = color as ColorPipelineV2 | undefined;
      const tileActiveIntents = tileColorV2?.getIntents?.() ?? {
        normalizationIntent: 'relative_colorimetric',
        outputIntent: 'relative_colorimetric',
      };
      ripService.logEvent(jobId, 'pcs_transform', 'started', {
        sha256Before: geoSha,
        metadata: {
          color_lane: tileColorLane,
          icc_profile_present: tileIccPresent,
          normalization_intent: tileActiveIntents.normalizationIntent,
          output_intent: tileActiveIntents.outputIntent,
        },
      });

      // Pass embedded ICC profile and source color space for three-layer color transform
      // For grayscale sources: engine uses Gray→AdobeRGB normalization (gamma 2.2 linearization)
      const colorPixels = await color.transform(
        resampledPixels,
        plan.outputWidthPx,
        plan.outputHeightPx,
        decoded.channels,
        { iccProfile: decoded.iccProfile, sourceColorSpace: decoded.sourceColorSpace },
      );
      const colorSha = crypto.createHash('sha256').update(colorPixels).digest('hex');

      ripService.logEvent(jobId, 'pcs_transform', 'completed', {
        sha256Before: geoSha,
        sha256After: colorSha,
        metadata: {
          color_lane: tileColorLane,
          normalization_intent: tileActiveIntents.normalizationIntent,
          output_intent: tileActiveIntents.outputIntent,
        },
      });

      ripService.updateJobColorMeta(jobId, {
        input_color_profile_status: tileIccPresent ? 'present' : 'missing',
        color_lane: tileColorLane,
        normalization_intent: tileActiveIntents.normalizationIntent,
        output_intent: tileActiveIntents.outputIntent,
      });

      ripService.transitionJob(jobId, 'calibration');
      ripService.logEvent(jobId, 'calibration', 'started', { sha256Before: colorSha });

      const calibInst2 = this.deps.calibration;
      const calibratedPixels2 = calibInst2
        ? await calibInst2.apply(colorPixels, plan.outputWidthPx, plan.outputHeightPx, decoded.channels)
        : colorPixels;
      const calibSha2 = calibInst2
        ? crypto.createHash('sha256').update(calibratedPixels2).digest('hex')
        : colorSha;

      ripService.logEvent(jobId, 'calibration', 'completed', {
        sha256Before: colorSha,
        sha256After: calibSha2,
        metadata: { version: calibInst2?.version() ?? 'identity_lut_v1' },
      });

      ripService.updateJobColorMeta(jobId, { calibration_lut_version: calibInst2?.version() ?? 'identity_lut_v1' });

      ripService.transitionJob(jobId, 'screening');
      const screenStart = Date.now();
      ripService.logEvent(jobId, 'screening', 'started', { sha256Before: calibSha2 });

      const screenedPixels = await screening.screen(calibratedPixels2, plan.outputWidthPx, plan.outputHeightPx, screening.version());
      const screenSha = crypto.createHash('sha256').update(screenedPixels).digest('hex');

      ripService.logEvent(jobId, 'screening', 'completed', {
        sha256Before: calibSha2,
        sha256After: screenSha,
        durationMs: Date.now() - screenStart,
      });

      // ── Pack as tiles (streaming generator) ─────────────
      ripService.transitionJob(jobId, 'packing');
      ripService.logEvent(jobId, 'pack', 'started', { sha256Before: screenSha });

      const tileW = job.tile_size;
      const tileH = job.tile_size;
      const tilesX = Math.ceil(plan.outputWidthPx / tileW);
      const tilesY = Math.ceil(plan.outputHeightPx / tileH);
      const channels = 3; // RGB8

      // Create an async generator that yields tiles from the screened pixel buffer
      const generateTiles = async function* (): AsyncGenerator<TileRgb8, void, undefined> {
        for (let ty = 0; ty < tilesY; ty++) {
          for (let tx = 0; tx < tilesX; tx++) {
            const x0 = tx * tileW;
            const y0 = ty * tileH;
            const w = Math.min(tileW, plan.outputWidthPx - x0);
            const h = Math.min(tileH, plan.outputHeightPx - y0);

            // Extract tile pixels from the full screened buffer
            const tileBytes = new Uint8Array(w * h * channels);
            for (let row = 0; row < h; row++) {
              const srcOffset = ((y0 + row) * plan.outputWidthPx + x0) * channels;
              const dstOffset = row * w * channels;
              tileBytes.set(
                screenedPixels.subarray(srcOffset, srcOffset + w * channels),
                dstOffset,
              );
            }

            yield {
              rect: { tx, ty, x0, y0, w, h },
              bytes: tileBytes,
            };
          }
        }
      };

      ripService.logEvent(jobId, 'pack', 'completed', {
        sha256After: screenSha,
        metadata: { tilesX, tilesY, tileW, tileH },
      });

      // ── Spool via tile-stream transport ─────────────────
      ripService.transitionJob(jobId, 'spooling');
      const spoolStart = Date.now();

      // Preflight with a synthetic raster package for gate checks
      if (profile) {
        ripService.logEvent(jobId, 'preflight', 'started');
        const syntheticPkg: RasterPackage = {
          rasterData: Buffer.alloc(0),
          width: plan.outputWidthPx,
          height: plan.outputHeightPx,
          dpiX: job.dpi_x,
          dpiY: job.dpi_y,
          sha256: screenSha,
          screeningVersion: screening.version(),
          format: 'rgb8',
        };

        const preflightResult = tileTransport.preflight(syntheticPkg, profile);

        if (!preflightResult.passed) {
          const failedGates = preflightResult.gates.filter((g) => !g.passed);
          const errorCode = failedGates[0]?.errorCode ?? 'PREFLIGHT_FAILED';
          const errorMessage = `Preflight failed: ${failedGates.map((g) => g.gate).join(', ')}`;

          ripService.logEvent(jobId, 'preflight', 'failed', {
            message: errorMessage,
            metadata: { gates: preflightResult.gates },
          });

          ripService.failJob(jobId, errorCode, errorMessage);
          return { success: false, error: errorMessage, errorCode };
        }

        ripService.logEvent(jobId, 'preflight', 'completed', {
          metadata: { gates: preflightResult.gates },
        });
      }

      // PDF generation via tile stream
      ripService.logEvent(jobId, 'pdf_generate', 'started');
      const outputDir = job.output_dir ?? path.join(process.cwd(), 'efos-spool', job.job_id);
      fs.mkdirSync(outputDir, { recursive: true });
      const pdfOutputPath = path.join(outputDir, `${job.job_id}.print.pdf`);

      const spoolResult = profile
        ? await tileTransport.spoolTileStream(
            generateTiles(),
            plan.outputWidthPx, plan.outputHeightPx,
            tileW, tileH,
            job.dpi_x, job.dpi_y,
            profile,
            pdfOutputPath,
          )
        : await (async () => {
            // No profile — still generate PDF + manifest via tileStreamToPdfExact
            const pdfResult = await tileStreamToPdfExact({
              tiles: generateTiles(),
              outputPath: pdfOutputPath,
              widthPx: plan.outputWidthPx,
              heightPx: plan.outputHeightPx,
              tileW,
              tileH,
              dpiX: job.dpi_x,
              dpiY: job.dpi_y,
            });
            return { spoolPath: pdfResult.pdfPath, sha256: pdfResult.pdfSha256, manifest: pdfResult.manifest };
          })();

      ripService.logEvent(jobId, 'pdf_generate', 'completed', {
        sha256After: spoolResult.sha256,
        durationMs: Date.now() - spoolStart,
        metadata: { spoolPath: spoolResult.spoolPath },
      });

      // Store manifest + pdf path
      ripService.updateJobManifest(jobId, JSON.stringify(spoolResult.manifest));
      ripService.updateJobPdfPath(jobId, spoolResult.spoolPath);

      // Register artifacts
      ripService.registerArtifact(jobId, 'pdf_wrapper', spoolResult.spoolPath, {
        sha256: spoolResult.sha256,
      });
      ripService.registerArtifact(jobId, 'raster_manifest', `json://${job.job_id}/manifest`, {
        sha256: crypto.createHash('sha256').update(JSON.stringify(spoolResult.manifest)).digest('hex'),
      });

      ripService.logEvent(jobId, 'spool', 'completed', {
        sha256After: spoolResult.sha256,
        durationMs: Date.now() - spoolStart,
      });

      // ── Complete ────────────────────────────────────────
      const updatedJob = ripService.getJob(jobId)!;
      const rasterSha256 = spoolResult.manifest.raw_raster_sha256;
      const jobHash = ripService.computeJobHash(
        updatedJob.input_sha256,
        rasterSha256,
        updatedJob.job_spec_hash,
        updatedJob.engine_build_id,
        updatedJob.screening_version,
      );

      ripService.completeJob(jobId, rasterSha256, jobHash);

      ripService.logEvent(jobId, 'complete', 'completed', {
        metadata: { rasterSha256, jobHash, manifestTiles: spoolResult.manifest.tile_hashes_sha256.length },
      });

      this.log?.info({ jobId, jobHash, rasterSha256 }, 'RIP tile-stream job completed successfully');

      return { success: true, jobHash, rasterSha256 };
    } catch (err: unknown) {
      const error = err as Error & { code?: string };
      const errorCode = error.code ?? 'PIPELINE_ERROR';
      const errorMessage = error.message ?? 'Unknown pipeline error';

      this.log?.error({ jobId, errorCode, error: errorMessage }, 'RIP tile-stream pipeline error');

      try {
        ripService.failJob(jobId, errorCode, errorMessage);
        ripService.logEvent(jobId, 'complete', 'failed', { message: errorMessage });
      } catch {
        // Job may already be in terminal state
      }

      return { success: false, error: errorMessage, errorCode };
    }
  }

  /**
   * Stage 3: Cached tile-stream pipeline with resume support.
   *
   * Uses RipTileSourceCached to decode → color → dither → cache tiles,
   * then feeds them into tileStreamToPdfExact for PDF generation.
   *
   * On retry: cached tiles are read from disk (no re-decode needed).
   * On crash: tile cache survives, partial PDF is rebuilt from scratch.
   *
   * Flow: decode source → wrap in strip adapter → RipTileSourceCached →
   *       tiles() generator → tileStreamToPdfExact → spool → complete
   */
  async processJobCachedTileStream(jobId: string): Promise<ProcessJobResult> {
    const { decoder, ripService, transportService } = this.deps;
    const tileTransport = this.deps.tileStreamTransport;
    const db = this.deps.db;
    const screening = this.deps.screening;

    if (!db) {
      return { success: false, error: 'No database configured for tile cache', errorCode: 'NO_DB' };
    }

    try {
      const job = ripService.getJob(jobId);
      if (!job) {
        return { success: false, error: 'Job not found', errorCode: 'JOB_NOT_FOUND' };
      }
      if (job.status !== 'claimed') {
        return { success: false, error: `Job must be in claimed status, got: ${job.status}`, errorCode: 'INVALID_STATUS' };
      }

      const profile = job.transport_profile_id
        ? transportService.getProfile(job.transport_profile_id)
        : null;

      // ── Decode ──────────────────────────────────────────
      ripService.transitionJob(jobId, 'decoding');
      ripService.markRipStarted(jobId);
      const decodeStart = Date.now();
      ripService.logEvent(jobId, 'decode', 'started');

      let sourceData: Buffer;
      try {
        sourceData = fs.readFileSync(job.source_file_path!);
      } catch {
        throw Object.assign(
          new Error(`Source file not found: ${job.source_file_path}`),
          { code: 'DECODE_FILE_NOT_FOUND' },
        );
      }

      const decoded = await decoder.decode(sourceData);
      const decodeSha = crypto.createHash('sha256').update(decoded.pixels).digest('hex');
      ripService.updateJobDimensions(jobId, decoded.width, decoded.height);

      ripService.logEvent(jobId, 'decode', 'completed', {
        sha256After: decodeSha,
        durationMs: Date.now() - decodeStart,
        metadata: { width: decoded.width, height: decoded.height, channels: decoded.channels, format: decoded.format },
      });

      // ── Render Snapshot v2: seal or verify immutability ──
      const updatedJobForSnapshot = ripService.getJob(jobId)!;
      const { snapshot, hash: snapshotHash, sealed } = sealOrAssertRenderSnapshotImmutable(
        updatedJobForSnapshot,
        'identity',
      );
      if (sealed) {
        ripService.sealRenderSnapshot(jobId, JSON.stringify(snapshot), snapshotHash);
        this.log?.info({ jobId, snapshotHash }, 'Render snapshot sealed');
      } else {
        this.log?.info({ jobId, snapshotHash }, 'Render snapshot verified (immutable)');
      }

      // ── Wrap in strip-based decoder ─────────────────────
      const stripDecoder = new Rgb8ToRgb16StripAdapter(decoded);
      const tileCache = new SqliteTileCacheStore(db);

      // Set up cache directory
      const cacheBaseDir = this.deps.cacheBaseDir ?? path.join(process.cwd(), 'efos-tile-cache');
      const cacheDir = job.cache_dir ?? path.join(cacheBaseDir, jobId);
      ripService.updateJobCacheDir(jobId, cacheDir);

      // ── Geometry (pass-through for strip-based pipeline) ─
      ripService.transitionJob(jobId, 'geometry');
      ripService.logEvent(jobId, 'geometry', 'started', { sha256Before: decodeSha });
      ripService.logEvent(jobId, 'geometry', 'completed', {
        sha256After: decodeSha,
        metadata: { width: decoded.width, height: decoded.height, mode: 'strip_passthrough' },
      });

      // ── Color + Dither via cached tile source ───────────
      // Resolve color mode and engine from the ColorPipelineV2
      const colorV2 = this.deps.color as ColorPipelineV2 | undefined;
      const lcmsEngine = colorV2?.getEngine?.() ?? undefined;
      const resolvedColorMode = (lcmsEngine ? 'icc_v1' : 'identity') as 'identity' | 'matrix_v1' | 'icc_v1';

      ripService.transitionJob(jobId, 'color');
      const iccProfilePresent = !!(decoded.iccProfile && decoded.iccProfile.length > 0);
      const colorLane = iccProfilePresent ? 'S' : 'P';
      const activeIntents = colorV2?.getIntents?.() ?? {
        normalizationIntent: 'relative_colorimetric',
        outputIntent: 'relative_colorimetric',
      };
      ripService.logEvent(jobId, 'pcs_transform', 'started', {
        sha256Before: decodeSha,
        metadata: {
          color_lane: colorLane,
          color_mode: resolvedColorMode,
          icc_profile_present: iccProfilePresent,
          normalization_intent: activeIntents.normalizationIntent,
          output_intent: activeIntents.outputIntent,
        },
      });
      ripService.logEvent(jobId, 'pcs_transform', 'completed', {
        sha256After: decodeSha,
        metadata: { color_mode: resolvedColorMode, note: 'per_strip_in_tile_source' },
      });

      // Persist color metadata to job row
      ripService.updateJobColorMeta(jobId, {
        input_color_profile_status: iccProfilePresent ? 'present' : 'missing',
        color_lane: colorLane,
        normalization_intent: activeIntents.normalizationIntent,
        output_intent: activeIntents.outputIntent,
      });

      // Calibration LUT passthrough (Option A — actual LUT applied inside tile source)
      ripService.transitionJob(jobId, 'calibration');
      ripService.logEvent(jobId, 'calibration', 'started', { sha256Before: decodeSha });
      ripService.logEvent(jobId, 'calibration', 'completed', {
        sha256After: decodeSha,
        metadata: { version: 'identity_lut_v1', mode: 'passthrough_in_tile_source' },
      });

      ripService.transitionJob(jobId, 'screening');
      ripService.logEvent(jobId, 'screening', 'started', { sha256Before: decodeSha });
      ripService.logEvent(jobId, 'screening', 'completed', { sha256After: decodeSha });

      // ── Pack as tiles (streaming via cached source) ─────
      ripService.transitionJob(jobId, 'packing');
      ripService.logEvent(jobId, 'pack', 'started', { sha256Before: decodeSha });

      const tileW = job.tile_size;
      const tileH = job.tile_size;

      // Build event sink for instrumentation (console + DB persistence)
      const stripEventService = db ? new EfosStripEventService(db) : null;
      const eventSink: EventSink = {
        emit: (eventType: string, details: Record<string, unknown>) => {
          this.log?.info({ ...details, eventType }, `tile_source: ${eventType}`);
          if (stripEventService) {
            stripEventService.insertStripEvent(jobId, eventType, details);
          }
        },
      };

      const tileSource = new RipTileSourceCached(
        stripDecoder,
        tileCache,
        {
          job_id: jobId,
          job_hash: `${job.input_sha256}:${job.job_spec_hash}:${job.engine_build_id}:${screening.version()}`,
          input_sha256: job.input_sha256,
          job_spec_hash: job.job_spec_hash,
          engine_build_id: job.engine_build_id,
          screening_version: screening.version(),
          cache_dir: cacheDir,
          tile_w: tileW,
          tile_h: tileH,
          color_mode: resolvedColorMode,
          policy_hash: job.policy_hash ?? '',
          // ICC color transform: pass engine + source ICC from decoded image
          lcmsEngine,
          sourceIcc: decoded.iccProfile,
          sourceColorSpace: decoded.sourceColorSpace as 'rgb' | 'gray' | undefined,
        },
        eventSink,
      );

      const tilesX = Math.ceil(decoded.width / tileW);
      const tilesY = Math.ceil(decoded.height / tileH);

      // ── Persist tile geometry (ETA v2) ──────────────────
      ripService.updateJobTileGeometry(jobId, {
        raster_width_px: decoded.width,
        raster_height_px: decoded.height,
        tile_w: tileW,
        tile_h: tileH,
        tiles_x: tilesX,
        tiles_y: tilesY,
      });

      ripService.logEvent(jobId, 'pack', 'completed', {
        metadata: { tilesX, tilesY, tileW, tileH, cacheDir },
      });

      // ── Mark RIP finished, spool via tile-stream transport ──
      ripService.markRipFinished(jobId);

      // ── Spool via tile-stream transport ─────────────────
      ripService.transitionJob(jobId, 'spooling');
      ripService.markTransportStarted(jobId);
      const spoolStart = Date.now();

      // Preflight with a synthetic raster package for gate checks
      if (profile) {
        ripService.logEvent(jobId, 'preflight', 'started');
        const syntheticPkg: RasterPackage = {
          rasterData: Buffer.alloc(0),
          width: decoded.width,
          height: decoded.height,
          dpiX: job.dpi_x,
          dpiY: job.dpi_y,
          sha256: decodeSha,
          screeningVersion: screening.version(),
          format: 'rgb8',
        };

        const preflightResult = tileTransport
          ? tileTransport.preflight(syntheticPkg, profile)
          : this.deps.transport.preflight(syntheticPkg, profile);

        if (!preflightResult.passed) {
          const failedGates = preflightResult.gates.filter((g) => !g.passed);
          const errorCode = failedGates[0]?.errorCode ?? 'PREFLIGHT_FAILED';
          const errorMessage = `Preflight failed: ${failedGates.map((g) => g.gate).join(', ')}`;

          ripService.logEvent(jobId, 'preflight', 'failed', {
            message: errorMessage,
            metadata: { gates: preflightResult.gates },
          });

          ripService.failJob(jobId, errorCode, errorMessage);
          return { success: false, error: errorMessage, errorCode };
        }

        ripService.logEvent(jobId, 'preflight', 'completed', {
          metadata: { gates: preflightResult.gates },
        });
      }

      // PDF generation via cached tile stream
      ripService.logEvent(jobId, 'pdf_generate', 'started');
      const outputDir = job.output_dir ?? path.join(process.cwd(), 'efos-spool', job.job_id);
      fs.mkdirSync(outputDir, { recursive: true });
      const pdfOutputPath = path.join(outputDir, `${job.job_id}.print.pdf`);

      const spoolResult = (profile && tileTransport)
        ? await tileTransport.spoolTileStream(
            tileSource.tiles(),
            decoded.width, decoded.height,
            tileW, tileH,
            job.dpi_x, job.dpi_y,
            profile,
            pdfOutputPath,
          )
        : await (async () => {
            const pdfResult = await tileStreamToPdfExact({
              tiles: tileSource.tiles(),
              outputPath: pdfOutputPath,
              widthPx: decoded.width,
              heightPx: decoded.height,
              tileW,
              tileH,
              dpiX: job.dpi_x,
              dpiY: job.dpi_y,
            });
            return { spoolPath: pdfResult.pdfPath, sha256: pdfResult.pdfSha256, manifest: pdfResult.manifest };
          })();

      ripService.logEvent(jobId, 'pdf_generate', 'completed', {
        sha256After: spoolResult.sha256,
        durationMs: Date.now() - spoolStart,
        metadata: { spoolPath: spoolResult.spoolPath },
      });

      // Store manifest + pdf path
      ripService.updateJobManifest(jobId, JSON.stringify(spoolResult.manifest));
      ripService.updateJobPdfPath(jobId, spoolResult.spoolPath);

      // Register artifacts
      ripService.registerArtifact(jobId, 'pdf_wrapper', spoolResult.spoolPath, {
        sha256: spoolResult.sha256,
      });
      ripService.registerArtifact(jobId, 'raster_manifest', `json://${job.job_id}/manifest`, {
        sha256: crypto.createHash('sha256').update(JSON.stringify(spoolResult.manifest)).digest('hex'),
      });

      ripService.logEvent(jobId, 'spool', 'completed', {
        sha256After: spoolResult.sha256,
        durationMs: Date.now() - spoolStart,
      });

      // ── Mark transport finished (ETA v2) ────────────────
      ripService.markTransportFinished(jobId);

      // ── Complete ────────────────────────────────────────
      const updatedJob = ripService.getJob(jobId)!;
      const rasterSha256 = spoolResult.manifest.raw_raster_sha256;
      const jobHash = ripService.computeJobHash(
        updatedJob.input_sha256,
        rasterSha256,
        updatedJob.job_spec_hash,
        updatedJob.engine_build_id,
        updatedJob.screening_version,
      );

      ripService.completeJob(jobId, rasterSha256, jobHash);

      ripService.logEvent(jobId, 'complete', 'completed', {
        metadata: { rasterSha256, jobHash, manifestTiles: spoolResult.manifest.tile_hashes_sha256.length, cacheDir },
      });

      this.log?.info({ jobId, jobHash, rasterSha256, cacheDir }, 'RIP cached tile-stream job completed successfully');

      return { success: true, jobHash, rasterSha256 };
    } catch (err: unknown) {
      // Render immutability violation — propagate with specific error code for worker
      if (err instanceof RenderImmutabilityError) {
        const errorCode = err.code;
        const errorMessage = err.message;
        this.log?.error(
          { jobId, errorCode, field: err.field, expected: err.expected, actual: err.actual },
          'Render immutability violation — governance failure',
        );
        try {
          ripService.failJob(jobId, errorCode, errorMessage);
          ripService.logEvent(jobId, 'complete', 'failed', {
            message: errorMessage,
            metadata: { field: err.field, expected: err.expected, actual: err.actual },
          });
        } catch {
          // Job may already be in terminal state
        }
        return { success: false, error: errorMessage, errorCode };
      }

      const error = err as Error & { code?: string };
      const errorCode = error.code ?? 'PIPELINE_ERROR';
      const errorMessage = error.message ?? 'Unknown pipeline error';

      this.log?.error({ jobId, errorCode, error: errorMessage }, 'RIP cached tile-stream pipeline error');

      try {
        ripService.failJob(jobId, errorCode, errorMessage);
        ripService.logEvent(jobId, 'complete', 'failed', { message: errorMessage });
      } catch {
        // Job may already be in terminal state
      }

      return { success: false, error: errorMessage, errorCode };
    }
  }
}

// ── Factory ─────────────────────────────────────────────────────

/**
 * Creates a default FEP pipeline with all stub implementations.
 */
export function createFepPipeline(
  ripService: EfosRipService,
  transportService: EfosTransportService,
  logger?: Logger,
): RipOrchestrator {
  return new RipOrchestrator({
    decoder: new TiffDecoderStub(),
    geometry: new DefaultGeometryEngine(),
    color: new IdentityColorTransform(),
    screening: new ErrorDiffusionV1(),
    packer: new PlanarPacker(),
    transport: new CupsTransportAdapterStub(transportService),
    ripService,
    transportService,
    logger,
  });
}

/**
 * Creates a Stage 2 pipeline with real CUPS transport adapter and
 * tile-stream support. Uses CupsTransportAdapter (with dry-run safety).
 */
export function createStage2Pipeline(
  ripService: EfosRipService,
  transportService: EfosTransportService,
  logger?: Logger,
  opts?: { dryRun?: boolean; outputDir?: string; copies?: number },
): RipOrchestrator {
  const cupsAdapter = new CupsTransportAdapter(transportService, {
    dryRun: opts?.dryRun,
    outputDir: opts?.outputDir,
    logger,
    copies: opts?.copies,
  });

  // Wrap CupsTransportAdapter as a TileStreamTransportAdapter
  const tileStreamAdapter: TileStreamTransportAdapter = {
    spool: (rasterPkg, profile) => cupsAdapter.spool(rasterPkg, profile),
    preflight: (rasterPkg, profile) => cupsAdapter.preflight(rasterPkg, profile),
    async spoolTileStream(tiles, widthPx, heightPx, tileW, tileH, dpiX, dpiY, profile, outputPath) {
      // Generate PDF from tile stream (streaming deflate — bounded memory)
      const pdfResult = await tileStreamToPdfExact({
        tiles,
        outputPath,
        widthPx,
        heightPx,
        tileW,
        tileH,
        dpiX,
        dpiY,
      });

      // Spool the generated PDF to CUPS (or dry-run)
      const { cupsLpSpool } = await import('./efosCupsAdapter.js');

      const lpOptions: Record<string, string> = {};
      if (profile.lp_options_json) {
        try {
          const parsed = JSON.parse(profile.lp_options_json);
          if (typeof parsed === 'object' && parsed !== null) {
            Object.assign(lpOptions, parsed);
          }
        } catch {
          // Invalid lp_options_json — proceed with empty options
        }
      }

      // Compute custom page size for non-standard dimensions
      if (!lpOptions['PageSize'] || lpOptions['PageSize'] === 'Custom') {
        const wIn = widthPx / dpiX;
        const hIn = heightPx / dpiY;
        lpOptions['PageSize'] = `Custom.${wIn.toFixed(2)}x${hIn.toFixed(2)}in`;
      }

      const queueName = profile.printer_model.replace(/\s+/g, '_');
      await cupsLpSpool({
        queue: queueName,
        filePath: pdfResult.pdfPath,
        options: lpOptions,
        jobTitle: `EFOS-TILE:${pdfResult.manifest.raw_raster_sha256.substring(0, 12)}`,
        dryRun: opts?.dryRun ?? (process.env.EFOS_DRY_RUN === 'true' || process.env.NODE_ENV === 'test'),
        logger,
      });

      return {
        spoolPath: pdfResult.pdfPath,
        sha256: pdfResult.pdfSha256,
        manifest: pdfResult.manifest,
        pdfMeta: pdfResult.pdfMeta,
      };
    },
  };

  return new RipOrchestrator({
    decoder: new SharpTiffDecoder(),
    geometry: new CanonicalGeometryEngine(),
    color: new ColorPipelineV2({ mode: 'identity', requireInputProfile: false }),
    screening: new PassThroughScreeningEngine(),
    packer: new PlanarPacker(),
    transport: cupsAdapter,
    tileStreamTransport: tileStreamAdapter,
    ripService,
    transportService,
    logger,
  });
}

/**
 * Creates a Stage 3 pipeline with tile cache + resume support.
 *
 * Uses RipTileSourceCached for strip-by-strip decode → color → dither
 * with per-tile disk caching. On retry, cached tiles are replayed from
 * disk without re-decoding the source TIFF.
 *
 * Rendering intents are configured via opts.normalizationIntent and
 * opts.outputIntent. These flow into the LcmsColorEngine when the
 * pipeline is in icc_v1 mode. Defaults: relative_colorimetric.
 *
 * ICC profiles:
 *   opts.workingSpaceIcc — AdobeRGB ICC bytes (required for icc_v1 mode)
 *   opts.deviceProfileIcc — Media ICC bytes for printer+substrate (optional)
 *   When both are provided and mode=icc_v1, a real LcmsColorEngine is
 *   created and the full three-layer transform chain is active.
 */
export function createStage3Pipeline(
  db: import('better-sqlite3').Database,
  ripService: EfosRipService,
  transportService: EfosTransportService,
  logger?: Logger,
  opts?: {
    dryRun?: boolean;
    outputDir?: string;
    cacheBaseDir?: string;
    /** Rendering intent for Layer 2: source → working space (default: relative_colorimetric) */
    normalizationIntent?: string;
    /** Rendering intent for Layer 3: working space → device (default: relative_colorimetric) */
    outputIntent?: string;
    /** Pipeline mode (default: identity) */
    pipelineMode?: 'identity' | 'icc_v1';
    /** Working space ICC profile bytes (AdobeRGB — required for icc_v1) */
    workingSpaceIcc?: Buffer;
    /** Device/media ICC profile bytes (printer+substrate — optional for icc_v1) */
    deviceProfileIcc?: Buffer;
    /** Default gray profile bytes (Generic Gray Gamma 2.2 — for grayscale sources without embedded ICC) */
    grayProfileIcc?: Buffer;
    /** Black point compensation (default: true) */
    blackPointComp?: boolean;
  },
): RipOrchestrator {
  const cupsAdapter = new CupsTransportAdapter(transportService, {
    dryRun: opts?.dryRun,
    outputDir: opts?.outputDir,
    logger,
  });

  // Wrap CupsTransportAdapter as a TileStreamTransportAdapter
  const tileStreamAdapter: TileStreamTransportAdapter = {
    spool: (rasterPkg, profile) => cupsAdapter.spool(rasterPkg, profile),
    preflight: (rasterPkg, profile) => cupsAdapter.preflight(rasterPkg, profile),
    async spoolTileStream(tiles, widthPx, heightPx, tileW, tileH, dpiX, dpiY, profile, outputPath) {
      const pdfResult = await tileStreamToPdfExact({
        tiles,
        outputPath,
        widthPx,
        heightPx,
        tileW,
        tileH,
        dpiX,
        dpiY,
      });

      const { cupsLpSpool } = await import('./efosCupsAdapter.js');
      const lpOptions: Record<string, string> = {};
      if (profile.lp_options_json) {
        try {
          const parsed = JSON.parse(profile.lp_options_json);
          if (typeof parsed === 'object' && parsed !== null) {
            Object.assign(lpOptions, parsed);
          }
        } catch {
          // Invalid lp_options_json — proceed with empty options
        }
      }

      // Compute custom page size for non-standard dimensions
      if (!lpOptions['PageSize'] || lpOptions['PageSize'] === 'Custom') {
        const wIn = widthPx / dpiX;
        const hIn = heightPx / dpiY;
        lpOptions['PageSize'] = `Custom.${wIn.toFixed(2)}x${hIn.toFixed(2)}in`;
      }

      const queueName = profile.printer_model.replace(/\s+/g, '_');
      await cupsLpSpool({
        queue: queueName,
        filePath: pdfResult.pdfPath,
        options: lpOptions,
        jobTitle: `EFOS-CACHED:${pdfResult.manifest.raw_raster_sha256.substring(0, 12)}`,
        dryRun: opts?.dryRun ?? (process.env.EFOS_DRY_RUN === 'true' || process.env.NODE_ENV === 'test'),
        logger,
      });

      return {
        spoolPath: pdfResult.pdfPath,
        sha256: pdfResult.pdfSha256,
        manifest: pdfResult.manifest,
        pdfMeta: pdfResult.pdfMeta,
      };
    },
  };

  // Build color pipeline config with rendering intents from opts
  const pipelineMode = opts?.pipelineMode ?? 'identity';
  const colorConfig: ColorPipelineConfig = {
    mode: pipelineMode,
    requireInputProfile: false,
    normalizationIntent: (opts?.normalizationIntent ?? 'relative_colorimetric') as ColorPipelineConfig['normalizationIntent'],
    outputIntent: (opts?.outputIntent ?? 'relative_colorimetric') as ColorPipelineConfig['outputIntent'],
  };

  // Create LcmsColorEngine when in icc_v1 mode with working space profile
  let lcmsEngine: LcmsColorEngine | undefined;
  if (pipelineMode === 'icc_v1' && opts?.workingSpaceIcc) {
    lcmsEngine = new LcmsColorEngine({
      workingSpaceIcc: opts.workingSpaceIcc,
      deviceProfileIcc: opts.deviceProfileIcc,
      grayProfileIcc: opts.grayProfileIcc,
      normalizationIntent: opts.normalizationIntent ?? 'relative_colorimetric',
      outputIntent: opts.outputIntent ?? 'relative_colorimetric',
      blackPointComp: opts.blackPointComp ?? true,
      highResPrecalc: true,
    });
    // Engine init is lazy — .init() called on first transform()
    logger?.info({
      mode: pipelineMode,
      normalizationIntent: opts.normalizationIntent ?? 'relative_colorimetric',
      outputIntent: opts.outputIntent ?? 'relative_colorimetric',
      hasDeviceProfile: !!opts.deviceProfileIcc,
      hasGrayProfile: !!opts.grayProfileIcc,
    }, 'LcmsColorEngine created for Stage 3 pipeline');
  }

  return new RipOrchestrator({
    decoder: new SharpTiffDecoder(),
    geometry: new CanonicalGeometryEngine(),
    color: new ColorPipelineV2(colorConfig, lcmsEngine),
    calibration: new IdentityCalibrationLut(),
    screening: new PassThroughScreeningEngine(),
    packer: new PlanarPacker(),
    transport: cupsAdapter,
    tileStreamTransport: tileStreamAdapter,
    ripService,
    transportService,
    logger,
    db,
    cacheBaseDir: opts?.cacheBaseDir,
  });
}
