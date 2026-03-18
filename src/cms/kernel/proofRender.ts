/**
 * Proof Render Kernel v1 — Sharp/libvips pipeline.
 *
 * Authoritative proof image path:
 *   Decode asset → pipelineColourspace('rgb16') → Apply ops → ICC transform → Encode TIFF → SHA-256
 *
 * Uses Sharp's 16-bit pipeline for precision and withIccProfile() for the
 * authoritative ICC transform + profile embed.
 *
 * Rejects unsupported ops rather than silently producing incorrect color.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildPerChannelLuts, applyCurvesLutToRgb16 } from './curvesLutPchip.js';
import type { CurvePoint } from './curvesLutPchip.js';
import { buildLevelsLut16, applyLevelsLutToRgb16, isLevelsIdentity } from './levelsLut.js';
import type { LevelsParams } from './levelsLut.js';
import { buildContrastLut16, applyContrastLutToRgb16, isContrastIdentity } from './contrastLut.js';
import type { ContrastParams } from './contrastLut.js';
import { buildExposureLut16, applyExposureLutToRgb16, isExposureIdentity } from './exposureLut.js';
import type { ExposureParams } from './exposureLut.js';
import { buildWhiteBalanceMatrix } from './whiteBalanceBradford.js';
import { applyMatrixToRgb16, type Mat3 } from './applyMatrixRgb16.js';
import { linearizeRgb16, delinearizeRgb16, linearizeRgb16WithProfile, type ProfileTF } from './linearizeRgb16.js';
import { getSourceToSrgbMatrix, isIdentityPrimaryMatrix } from './primaryMatrix.js';
import type { CmsWorkingSpace } from '../../schemas/cms.js';
import {
  buildHslLut3d,
  buildSaturationLut3d,
  buildVibranceLut3d,
  buildColorGradeLut3d,
  applyLut3dToRgb16,
  type HslParams,
  type VibranceParams,
  type ColorGradeParams,
} from './adjustmentLut3d.js';
import {
  bakeHslLutRGBA8,
  applyHslLutToRgb16,
  type HslLutParams,
} from './lutFactoryHsl.js';
import { findRegistryEntry } from './adjustLutRegistry.js';
import { applyCurvesLut4096ToRgb16 } from '../../color/curves/bakeCurvesLut4096.js';

const require = createRequire(import.meta.url);

let sharpMod: any;
function getSharp(): any {
  if (sharpMod) return sharpMod;
  try {
    sharpMod = require('sharp');
    return sharpMod;
  } catch (err: unknown) {
    throw Object.assign(new Error('sharp is required for proof rendering'), {
      code: 'proofRender.sharp_missing',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

// ── Types ───────────────────────────────────────────────────────────────────

export type ProofRenderRequest = {
  session: any;              // cms_sessions row
  recipeRow: any;            // cms_edit_recipes row (committed)
  graphJson: string;         // graph_json from cms_edit_graphs
  outputProfileRef: string;  // built-in ('srgb'|'p3'|'cmyk') OR filesystem path to .icc
  outputDir?: string;        // optional — when set, TIFF is also written to disk
  /** Locked LUT registry — when present, proof pipeline uses registry artifacts (authoritative) */
  lutRegistry?: import('./adjustLutRegistry.js').AdjustLutRegistry | null;
  /** Storage reader for fetching registry LUT bytes */
  loadLutBytes?: (objectKey: string) => Promise<Buffer>;
};

export type ProofRenderResult = {
  buffer: Buffer;       // raw TIFF output bytes
  outputPath?: string;  // set only when outputDir was provided
  bytes: number;
  width: number;
  height: number;
  fingerprint: string;  // sha256 of buffer
};

// ── Supported ops ───────────────────────────────────────────────────────────

/**
 * v1 supported edit_graph.v1 ops.
 * Rejects anything not in this set to prevent silent color errors.
 */
const SUPPORTED_OPS = new Set([
  'white_balance',
  'exposure',
  'contrast',
  'curves',
  'curves_v1',
  'curves_v2',
  'levels',
  'sharpen',
  'crop',
  'rotate',
  'hsl',
  'saturation',
  'vibrance',
  'color_grading',
  'hsl_lut_v1',
]);

/**
 * Ops that the GPU preview supports but the proof kernel silently skips
 * (they don't affect proof correctness — e.g. UI-only refinements).
 */
const PASSTHROUGH_OPS = new Set([
  'clarity',
  'noise_reduction',
  'reproduction',
]);

function validateOpsOrThrow(ops: any[]): void {
  const unknown: string[] = [];
  for (const op of ops) {
    const t = String(op?.op ?? '');
    if (!SUPPORTED_OPS.has(t) && !PASSTHROUGH_OPS.has(t)) {
      unknown.push(t);
    }
  }
  if (unknown.length) {
    throw Object.assign(
      new Error(`unsupported_ops: ${unknown.join(', ')}`),
      { code: 'proofRender.unsupported_ops', unknown },
    );
  }
}

// ── Op application via Sharp ────────────────────────────────────────────────

// applyExposure removed — exposure now uses deterministic 16-bit LUT in the raw pass
// (see buildExposureLut16 in exposureLut.ts)

// applyContrast removed — contrast now uses deterministic 16-bit LUT in the raw pass
// (see buildContrastLut16 in contrastLut.ts)

// applyLevels removed — levels now uses deterministic 16-bit LUT in the raw pass
// (see buildLevelsLut16 in levelsLut.ts)

function applySharpen(img: any, params: any): any {
  const amount = Math.max(0, Math.min(300, Number(params.amount ?? 1)));
  const radius = Math.max(0.2, Math.min(3, Number(params.radius ?? 1)));

  // Sharp's sharpen(sigma, flat, jagged)
  // sigma ≈ radius; flat/jagged derived from amount
  const sigma = radius;
  const flat = Math.max(0, 1 - amount / 100);
  const jagged = 0;
  return img.sharpen(sigma, flat, jagged);
}

function applyCrop(img: any, rect: any, meta: any): any {
  if (!rect) return img;

  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (!width || !height) return img;

  const x = Math.round(Math.max(0, Math.min(1, Number(rect.x ?? 0))) * width);
  const y = Math.round(Math.max(0, Math.min(1, Number(rect.y ?? 0))) * height);
  const w = Math.round(Math.max(0, Math.min(1, Number(rect.w ?? 1))) * width);
  const h = Math.round(Math.max(0, Math.min(1, Number(rect.h ?? 1))) * height);

  const exW = Math.max(1, Math.min(w, width - x));
  const exH = Math.max(1, Math.min(h, height - y));

  return img.extract({ left: x, top: y, width: exW, height: exH });
}

function resolveCropRect(params: any): { x: number; y: number; w: number; h: number } | null {
  if (!params || params.enabled === false) return null;
  const direct = params.rect ?? params.rect_norm;
  const fallback = (
    (params.x !== null && params.x !== undefined)
    || (params.y !== null && params.y !== undefined)
    || (params.w !== null && params.w !== undefined)
    || (params.h !== null && params.h !== undefined)
  )
    ? { x: params.x, y: params.y, w: params.w, h: params.h }
    : null;
  const raw = direct ?? fallback;
  if (!raw || typeof raw !== 'object') return null;
  const x = Number((raw as any).x ?? 0);
  const y = Number((raw as any).y ?? 0);
  const w = Number((raw as any).w ?? 0);
  const h = Number((raw as any).h ?? 0);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

function isIdentityMat3(m: Mat3): boolean {
  const e = 1e-9;
  return (
    Math.abs(m[0][0] - 1) < e && Math.abs(m[0][1]) < e && Math.abs(m[0][2]) < e &&
    Math.abs(m[1][0]) < e && Math.abs(m[1][1] - 1) < e && Math.abs(m[1][2]) < e &&
    Math.abs(m[2][0]) < e && Math.abs(m[2][1]) < e && Math.abs(m[2][2] - 1) < e
  );
}

// ── Working space → ProfileTF mapping ────────────────────────────────────────

function wsToProfileTF(ws: CmsWorkingSpace | string): ProfileTF {
  switch (ws) {
    case 'AdobeRGB1998': return 'AdobeRGB';
    case 'ProPhotoRGB':  return 'ProPhoto';
    default:             return 'sRGB';
  }
}

// ── Graph ops parser ────────────────────────────────────────────────────────

interface ParsedGraph {
  ops: any[];
  global?: {
    transform?: { rotate_deg?: number; flip_x?: boolean; flip_y?: boolean };
    crop?: { enabled?: boolean; rect?: any };
  };
  layers?: Array<{
    layer_id: string;
    name: string;
    enabled: boolean;
    opacity: number;
    blend_mode: string;
    mask?: {
      mask_id: string;
      type: string;
      params: { strokes: Array<{
        tool: string;
        color: number;
        hardness: number;
        size: number;
        opacity: number;
        flow?: number;
        radius_n?: number;
        spacing_n?: number;
        points: Array<{ x: number; y: number; pressure: number; t?: number }>;
      }> };
    };
    ops: any[];
  }>;
  isV2: boolean;
  workingSpace: CmsWorkingSpace;
}

function parseGraphOps(graphJson: string): ParsedGraph {
  let parsed: any;
  try {
    parsed = JSON.parse(graphJson);
  } catch {
    throw Object.assign(new Error('graph_json_invalid'), {
      code: 'proofRender.graph_json_invalid',
    });
  }

  const isV2 = parsed.schema === 'cms.edit_graph.v2';

  // Normalize working_space — defaults to 'sRGB' (web standard for untagged images)
  const rawWs = String(parsed.working_space ?? 'sRGB');
  const validSpaces = new Set(['AdobeRGB1998', 'sRGB', 'ProPhotoRGB']);
  const workingSpace = (validSpaces.has(rawWs) ? rawWs : 'sRGB') as CmsWorkingSpace;

  return {
    ops: isV2
      ? (Array.isArray(parsed.base_ops) ? parsed.base_ops : [])
      : (Array.isArray(parsed.ops) ? parsed.ops : []),
    global: parsed.global,
    layers: isV2 && Array.isArray(parsed.layers) ? parsed.layers : undefined,
    isV2,
    workingSpace,
  };
}

// ── CPU Layer Compositor ─────────────────────────────────────────────

// ── Deterministic stroke resampling (matches GPU path) ──────────────

interface CpuStamp {
  cx: number;  // pixel x
  cy: number;  // pixel y
  radiusPx: number;
  pressure: number;
}

/**
 * Resample stroke points into evenly-spaced stamps using arc-length walking.
 * Produces deterministic output regardless of pointer event frequency.
 */
function resampleStrokeCpu(
  stroke: { points: Array<{ x: number; y: number; pressure: number }>; size: number; radius_n?: number; spacing_n?: number },
  width: number,
  height: number,
): CpuStamp[] {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return [];

  // Determine if we have normalized coordinates
  const hasNorm = stroke.radius_n != null && stroke.radius_n > 0;

  if (hasNorm) {
    // Normalized mode: points are in [0..1] image-normalized space
    const radiusN = stroke.radius_n!;
    const spacingN = stroke.spacing_n ?? radiusN * 0.25;
    const step = Math.max(1e-7, spacingN);
    const stamps: CpuStamp[] = [];

    const first = pts[0];
    stamps.push({ cx: first.x * width, cy: first.y * height, radiusPx: radiusN * width, pressure: first.pressure });

    let prevX = first.x;
    let prevY = first.y;
    let prevP = first.pressure;
    let acc = 0;

    for (let i = 1; i < pts.length; i++) {
      const cur = pts[i];
      const dx = cur.x - prevX;
      const dy = cur.y - prevY;
      let segLen = Math.sqrt(dx * dx + dy * dy);
      if (segLen < 1e-9) continue;

      while (acc + segLen >= step) {
        const t = (step - acc) / segLen;
        const sx = prevX + (cur.x - prevX) * t;
        const sy = prevY + (cur.y - prevY) * t;
        const sp = prevP + (cur.pressure - prevP) * t;
        stamps.push({ cx: sx * width, cy: sy * height, radiusPx: radiusN * width, pressure: sp });
        prevX = sx;
        prevY = sy;
        prevP = sp;
        segLen = Math.sqrt((cur.x - prevX) ** 2 + (cur.y - prevY) ** 2);
        acc = 0;
      }
      acc += segLen;
      prevX = cur.x;
      prevY = cur.y;
      prevP = cur.pressure;
    }
    return stamps;
  }

  // Legacy: stamp at each raw point using pixel-space size
  const radiusPx = stroke.size / 2;
  return pts.map(pt => ({ cx: pt.x, cy: pt.y, radiusPx, pressure: pt.pressure }));
}

/**
 * Rasterize mask strokes to a grayscale buffer (Uint16Array, 0-65535).
 * Uses deterministic arc-length resampling + Gaussian dab rasterization
 * — same algorithm as the GPU mask rasterizer for proof parity.
 */
function rasterizeMaskCpu(
  mask: NonNullable<ParsedGraph['layers']>[number]['mask'],
  width: number,
  height: number,
): Uint16Array {
  const buf = new Uint16Array(width * height);

  if (!mask || mask.params.strokes.length === 0) {
    // No mask = fully visible
    buf.fill(65535);
    return buf;
  }

  for (const stroke of mask.params.strokes) {
    const isEraser = stroke.tool === 'eraser';
    const flow = stroke.flow ?? 1;
    const stamps = resampleStrokeCpu(stroke, width, height);

    for (const stamp of stamps) {
      const { cx, cy, radiusPx, pressure } = stamp;
      const x0 = Math.max(0, Math.floor(cx - radiusPx));
      const y0 = Math.max(0, Math.floor(cy - radiusPx));
      const x1 = Math.min(width - 1, Math.ceil(cx + radiusPx));
      const y1 = Math.min(height - 1, Math.ceil(cy + radiusPx));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
          if (dist > radiusPx) continue;
          const falloff = stroke.hardness < 1
            ? Math.max(0, 1 - (dist / radiusPx - stroke.hardness) / (1 - stroke.hardness + 1e-6))
            : (dist <= radiusPx ? 1 : 0);
          const alpha = falloff * flow * stroke.opacity * pressure;
          const val = Math.round(alpha * stroke.color * 65535);
          const idx = y * width + x;
          if (isEraser) {
            buf[idx] = Math.max(0, buf[idx] - val);
          } else {
            buf[idx] = Math.min(65535, Math.max(buf[idx], val));
          }
        }
      }
    }
  }

  return buf;
}

/**
 * Blend a layer result over a base buffer using mask, opacity, and blend mode.
 * Operates on 16-bit RGB interleaved buffers (Buffer, 3 channels, uint16).
 */
function blendLayerCpu(
  baseData: Buffer,
  layerData: Buffer,
  maskBuf: Uint16Array,
  opacity: number,
  blendMode: string,
  w: number,
  h: number,
): void {
  const pixelCount = w * h;
  const view16Base = new Uint16Array(baseData.buffer, baseData.byteOffset, pixelCount * 3);
  const view16Layer = new Uint16Array(layerData.buffer, layerData.byteOffset, pixelCount * 3);

  for (let i = 0; i < pixelCount; i++) {
    const maskAlpha = (maskBuf[i] / 65535) * opacity;
    if (maskAlpha < 1e-6) continue;

    for (let c = 0; c < 3; c++) {
      const idx = i * 3 + c;
      const b = view16Base[idx] / 65535;
      const l = view16Layer[idx] / 65535;

      let blended: number;
      switch (blendMode) {
        case 'multiply':
          blended = b * l;
          break;
        case 'screen':
          blended = 1 - (1 - b) * (1 - l);
          break;
        case 'overlay':
          blended = b < 0.5 ? 2 * b * l : 1 - 2 * (1 - b) * (1 - l);
          break;
        default: // normal
          blended = l;
          break;
      }

      const result = b + (blended - b) * maskAlpha;
      view16Base[idx] = Math.max(0, Math.min(65535, Math.round(result * 65535)));
    }
  }
}

/**
 * Apply a layer's ops to an rgb16 buffer in-place.
 * Supports the core tonal ops (exposure, contrast, levels, curves) and 3D LUT ops.
 * Mirrors the base-ops pipeline order: linearize → tonal → delinearize → 3D LUTs.
 */
function applyLayerOpsToRgb16(
  data: Buffer,
  w: number,
  h: number,
  layerOps: Array<{ op: string; params: Record<string, unknown> }>,
  workingSpace: CmsWorkingSpace,
): void {
  if (layerOps.length === 0) return;

  // Classify ops
  let exposureParams: ExposureParams | null = null;
  let contrastParams: ContrastParams | null = null;
  let levelsParams: LevelsParams | null = null;
  let curvesParams: Record<string, unknown> | null = null;
  let curvesVersion: 'v1' | 'v2' = 'v2';
  let hslParams: HslParams | null = null;
  let saturationAmount: number | null = null;
  let vibranceParams: VibranceParams | null = null;
  let colorGradeParams: ColorGradeParams | null = null;

  for (const op of layerOps) {
    const p = op.params ?? {};
    switch (op.op) {
      case 'exposure': {
        const ev = Number(p.ev ?? 0);
        const gamma = Number(p.gamma ?? 1);
        const whites = Number(p.whites ?? 0);
        const blacks = Number(p.blacks ?? 0);
        const highlights = Number(p.highlights ?? 0);
        const midtones = Number(p.midtones ?? 0);
        const shadows = Number(p.shadows ?? 0);
        if (ev !== 0 || gamma !== 1 || whites !== 0 || blacks !== 0 || highlights !== 0 || midtones !== 0 || shadows !== 0) {
          exposureParams = { ev, gamma, whites, blacks, highlights, midtones, shadows };
        }
        break;
      }
      case 'contrast': {
        const amount = Number(p.amount ?? 0);
        const pivot = Number(p.pivot ?? 0.18);
        if (!isContrastIdentity({ contrast: amount, pivot })) {
          contrastParams = { contrast: amount, pivot };
        }
        break;
      }
      case 'levels': {
        const lp: LevelsParams = {
          black_in: Number(p.black_in ?? 0),
          white_in: Number(p.white_in ?? 1),
          gamma: Number(p.gamma ?? 1),
          black_out: Number(p.black_out ?? 0),
          white_out: Number(p.white_out ?? 1),
        };
        if (!isLevelsIdentity(lp)) levelsParams = lp;
        break;
      }
      case 'curves':
      case 'curves_v1':
      case 'curves_v2': {
        curvesParams = p;
        curvesVersion = op.op === 'curves_v1' ? 'v1' : 'v2';
        break;
      }
      case 'hsl': {
        hslParams = p as unknown as HslParams;
        break;
      }
      case 'saturation': {
        saturationAmount = Number(p.amount ?? 0);
        break;
      }
      case 'vibrance': {
        vibranceParams = p as unknown as VibranceParams;
        break;
      }
      case 'color_grading': {
        colorGradeParams = p as unknown as ColorGradeParams;
        break;
      }
    }
  }

  const hasTonal = exposureParams || contrastParams || levelsParams || curvesParams;

  // Determine transfer function for linearization
  const profileTF = wsToProfileTF(workingSpace);
  const primaryMatrix = getSourceToSrgbMatrix(workingSpace);
  const needsPrimary = primaryMatrix && !isIdentityPrimaryMatrix(primaryMatrix);

  if (hasTonal || needsPrimary) {
    linearizeRgb16WithProfile(data, w, h, profileTF);
  }
  if (needsPrimary && primaryMatrix) {
    applyMatrixToRgb16(data, w, h, primaryMatrix);
  }
  if (exposureParams) {
    applyExposureLutToRgb16(data, w, h, buildExposureLut16(exposureParams));
  }
  if (contrastParams) {
    applyContrastLutToRgb16(data, w, h, buildContrastLut16(contrastParams));
  }
  if (levelsParams) {
    applyLevelsLutToRgb16(data, w, h, buildLevelsLut16(levelsParams));
  }
  if (curvesParams) {
    const parsePoints = (raw: unknown) => Array.isArray(raw) ? raw : null;
    const luts = buildPerChannelLuts({
      mode: String(curvesParams.mode ?? 'custom_points'),
      points: parsePoints(curvesParams.points),
      r_points: parsePoints(curvesParams.r_points),
      g_points: parsePoints(curvesParams.g_points),
      b_points: parsePoints(curvesParams.b_points),
      version: curvesVersion,
    });
    applyCurvesLutToRgb16(data, w, h, luts);
  }
  if (hasTonal || needsPrimary) {
    delinearizeRgb16(data, w, h);
  }

  // 3D LUT ops (sRGB domain)
  const LUT3D_SIZE = 33;
  if (hslParams) {
    applyLut3dToRgb16(data, w, h, buildHslLut3d(hslParams, LUT3D_SIZE), LUT3D_SIZE);
  }
  if (saturationAmount != null && saturationAmount !== 0) {
    applyLut3dToRgb16(data, w, h, buildSaturationLut3d(saturationAmount, LUT3D_SIZE), LUT3D_SIZE);
  }
  if (vibranceParams) {
    applyLut3dToRgb16(data, w, h, buildVibranceLut3d(vibranceParams, LUT3D_SIZE), LUT3D_SIZE);
  }
  if (colorGradeParams) {
    applyLut3dToRgb16(data, w, h, buildColorGradeLut3d(colorGradeParams, LUT3D_SIZE), LUT3D_SIZE);
  }
}

// ── Main renderer ───────────────────────────────────────────────────────────

export async function renderProofImage(
  inputBuffer: Buffer,
  req: ProofRenderRequest,
): Promise<ProofRenderResult> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw Object.assign(new Error('input_buffer_empty'), {
      code: 'proofRender.input_empty',
    });
  }

  const sharp = getSharp();

  const { ops, global, layers, isV2, workingSpace } = parseGraphOps(req.graphJson);
  // Validate base ops + all layer ops
  const allOps = layers
    ? [...ops, ...layers.filter((l) => l.enabled).flatMap((l) => l.ops)]
    : ops;
  validateOpsOrThrow(allOps);

  // Decode input — run pipeline at 16bpc RGB for proof-grade precision.
  // toColourspace('rgb16') ensures both pipeline operations AND output are 16-bit.
  let img = sharp(inputBuffer, { failOn: 'error', limitInputPixels: false })
    .toColourspace('rgb16');

  // Read metadata for crop calculations
  const meta = await sharp(inputBuffer, { failOn: 'error', limitInputPixels: false }).metadata();

  // ── Global transforms (rotate/flip) ───────────────────────────────────
  const rot = Number(global?.transform?.rotate_deg ?? 0);
  if (rot) img = img.rotate(rot);
  if (global?.transform?.flip_x) img = img.flop();
  if (global?.transform?.flip_y) img = img.flip();

  // Global crop
  const globalCropRect = resolveCropRect(global?.crop);
  if (globalCropRect) {
    img = applyCrop(img, globalCropRect, meta);
  }

  // ── Apply graph ops in order (deterministic) ──────────────────────────
  // WB matrix and all tone LUT ops are deferred to a unified raw-pixel pass
  // for deterministic, platform-independent results.
  // Order: WB matrix → exposure LUT → contrast LUT → levels LUT → curves LUT
  let deferredWbMatrix: Mat3 | null = null;
  let deferredExposureParams: Partial<ExposureParams> | null = null;
  let deferredContrastParams: Partial<ContrastParams> | null = null;
  let deferredLevelsParams: Partial<LevelsParams> | null = null;
  let deferredCurvesParams: any | null = null;
  let deferredCurvesVersion: 'v1' | 'v2' = 'v2';
  let deferredHslParams: HslParams | null = null;
  let deferredHslLutParams: HslLutParams | null = null;
  let deferredSaturationAmount: number | null = null;
  let deferredVibranceParams: VibranceParams | null = null;
  let deferredColorGradeParams: ColorGradeParams | null = null;

  for (const op of ops) {
    const t = String(op?.op ?? '');
    const p = op?.params ?? {};

    switch (t) {
      case 'white_balance':
        // Defer to raw matrix pass
        if (String(p.mode ?? 'temp') === 'multipliers') {
          const r = Number(p.r_mul ?? 1);
          const g = Number(p.g_mul ?? 1);
          const b = Number(p.b_mul ?? 1);
          deferredWbMatrix = [
            [Number.isFinite(r) ? r : 1, 0, 0],
            [0, Number.isFinite(g) ? g : 1, 0],
            [0, 0, Number.isFinite(b) ? b : 1],
          ] as Mat3;
        } else {
          deferredWbMatrix = buildWhiteBalanceMatrix(
            Number(p.temp_k ?? p.temperature ?? p.temp ?? 6500),
            Number(p.tint ?? 0),
          );
        }
        break;

      case 'exposure':
        // Defer to raw LUT pass
        deferredExposureParams = {
          ev: Number(p.ev ?? 0),
        };
        break;

      case 'contrast':
        // Defer to raw LUT pass
        deferredContrastParams = {
          contrast: Number(p.amount ?? p.contrast ?? 0),
          pivot: Number(p.pivot ?? 0.5),
        };
        break;

      case 'levels':
        // Defer to raw LUT pass
        {
          const blackIn = p.black_in !== null && p.black_in !== undefined
            ? Number(p.black_in)
            : (p.black_point !== null && p.black_point !== undefined
              ? Number(p.black_point) / 255
              : (p.black !== null && p.black !== undefined ? Number(p.black) / 255 : 0));
          const whiteIn = p.white_in !== null && p.white_in !== undefined
            ? Number(p.white_in)
            : (p.white_point !== null && p.white_point !== undefined
              ? Number(p.white_point) / 255
              : (p.white !== null && p.white !== undefined ? Number(p.white) / 255 : 1));
          const gamma = Number(p.gamma ?? p.midtone ?? p.mid ?? 1);
          const blackOut = Number(p.black_out ?? 0);
          const whiteOut = Number(p.white_out ?? 1);
        deferredLevelsParams = {
          black_in: blackIn,
          white_in: whiteIn,
          gamma,
          black_out: blackOut,
          white_out: whiteOut,
        };
        }
        break;

      case 'sharpen':
        img = applySharpen(img, p);
        break;

      case 'crop':
        {
          const rect = resolveCropRect(p);
          if (rect) {
            img = applyCrop(img, rect, meta);
          }
        }
        break;

      case 'rotate': {
        const deg = Number(p.degrees ?? p.deg ?? 0);
        if (deg) img = img.rotate(deg);
        if (p.flip_x) img = img.flop();
        if (p.flip_y) img = img.flip();
        break;
      }

      case 'curves':
      case 'curves_v1':
      case 'curves_v2':
        // Defer to raw LUT pass
        deferredCurvesParams = p;
        deferredCurvesVersion = t === 'curves_v1' ? 'v1' : 'v2';
        break;

      case 'hsl':
        // Defer to raw 3D LUT pass
        deferredHslParams = p as unknown as HslParams;
        break;

      case 'hsl_lut_v1':
        // Defer to raw RGBA8 LUT pass (baked deterministic LUT)
        deferredHslLutParams = p as unknown as HslLutParams;
        break;

      case 'saturation':
        // Defer to raw 3D LUT pass
        deferredSaturationAmount = Number(p.amount ?? 0) / 100; // normalize to [-1,1]
        break;

      case 'vibrance':
        // Defer to raw 3D LUT pass
        deferredVibranceParams = { amount: Number(p.amount ?? 0) };
        break;

      case 'color_grading':
        // Defer to raw 3D LUT pass
        {
          const lift = p.lift as { r?: number; g?: number; b?: number } | undefined;
          const gamma = p.gamma as { r?: number; g?: number; b?: number } | undefined;
          const gain = p.gain as { r?: number; g?: number; b?: number } | undefined;
          deferredColorGradeParams = {
            lift: { r: Number(lift?.r ?? 0), g: Number(lift?.g ?? 0), b: Number(lift?.b ?? 0) },
            gamma: { r: Number(gamma?.r ?? 0), g: Number(gamma?.g ?? 0), b: Number(gamma?.b ?? 0) },
            gain: { r: Number(gain?.r ?? 0), g: Number(gain?.g ?? 0), b: Number(gain?.b ?? 0) },
          };
        }
        break;

      // PASSTHROUGH_OPS are silently skipped (validated above)
      default:
        break;
    }
  }

  // ── Unified raw-pixel pass (WB matrix + LUT tone stack) ────────────────
  // All color/tone ops are applied on raw pixel data for deterministic,
  // platform-independent results.
  // Order: WB matrix → exposure LUT → contrast LUT → levels LUT → curves LUT
  const hasWb = deferredWbMatrix && !isIdentityMat3(deferredWbMatrix);
  const hasExposure = deferredExposureParams && !isExposureIdentity(deferredExposureParams);
  const hasContrast = deferredContrastParams && !isContrastIdentity(deferredContrastParams);
  const hasLevels = deferredLevelsParams && !isLevelsIdentity(deferredLevelsParams);
  const hasCurves = deferredCurvesParams !== null;
  const hasHsl = deferredHslParams !== null;
  const hasHslLut = deferredHslLutParams !== null;
  const hasSaturation = deferredSaturationAmount !== null && deferredSaturationAmount !== 0;
  const hasVibrance = deferredVibranceParams !== null && deferredVibranceParams.amount !== 0;
  const hasColorGrade = deferredColorGradeParams !== null;

  // Primary matrix for source→sRGB conversion (identity for sRGB sources)
  const primaryMatrix = getSourceToSrgbMatrix(workingSpace);
  const needsPrimaryConversion = !isIdentityPrimaryMatrix(primaryMatrix);
  const profileTF = wsToProfileTF(workingSpace);

  if (hasWb || hasExposure || hasContrast || hasLevels || hasCurves || hasHsl || hasHslLut || hasSaturation || hasVibrance || hasColorGrade || needsPrimaryConversion) {
    const sharp = getSharp();

    const { data, info } = await img
      .removeAlpha()
      .toColourspace('rgb16')
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width: rawW, height: rawH } = info;

    // Linearize with SOURCE transfer function → linear light.
    // Must run if tonal ops are active OR if primaries need conversion
    // (3D LUTs need sRGB gamma input, so non-sRGB sources must be
    // linearized→matrix→delinearized even with no tonal ops).
    const hasTonalOps = hasWb || hasExposure || hasContrast || hasLevels || hasCurves;
    if (hasTonalOps || needsPrimaryConversion) {
      linearizeRgb16WithProfile(data, rawW, rawH, profileTF);
    }

    // Primary matrix: source→sRGB (applied before all tonal ops)
    if (needsPrimaryConversion) {
      applyMatrixToRgb16(data, rawW, rawH, primaryMatrix);
    }

    // White balance matrix (Bradford chromatic adaptation)
    if (hasWb) {
      applyMatrixToRgb16(data, rawW, rawH, deferredWbMatrix!);
    }

    // Exposure LUT (same LUT for all channels)
    if (hasExposure) {
      const lut = buildExposureLut16(deferredExposureParams!);
      applyExposureLutToRgb16(data, rawW, rawH, lut);
    }

    // Contrast LUT (same LUT for all channels)
    if (hasContrast) {
      const lut = buildContrastLut16(deferredContrastParams!);
      applyContrastLutToRgb16(data, rawW, rawH, lut);
    }

    // Levels LUT (same LUT for all channels)
    if (hasLevels) {
      const lut = buildLevelsLut16(deferredLevelsParams!);
      applyLevelsLutToRgb16(data, rawW, rawH, lut);
    }

    // Curves LUT (per-channel) — prefer registry artifact when available
    if (hasCurves) {
      const curvesRegistryEntry = findRegistryEntry(req.lutRegistry ?? null, 'curves_v1');
      if (curvesRegistryEntry && req.loadLutBytes) {
        // Registry path: use pre-baked 4096-sample LUT (authoritative, deterministic)
        const lutBytes = await req.loadLutBytes(curvesRegistryEntry.object_key);
        applyCurvesLut4096ToRgb16(data, rawW, rawH, lutBytes);
      } else {
        // Fallback: inline bake (pre-registry sessions or tests without storage)
        const parsePoints = (raw: unknown): Array<CurvePoint | [number, number]> | null => {
          if (!Array.isArray(raw)) return null;
          return raw as Array<CurvePoint | [number, number]>;
        };

        const luts = buildPerChannelLuts({
          mode: String(deferredCurvesParams.mode ?? 'custom_points'),
          points: parsePoints(deferredCurvesParams.points),
          r_points: parsePoints(deferredCurvesParams.r_points),
          g_points: parsePoints(deferredCurvesParams.g_points),
          b_points: parsePoints(deferredCurvesParams.b_points),
          version: deferredCurvesVersion,
        });

        applyCurvesLutToRgb16(data, rawW, rawH, luts);
      }
    }

    // Delinearize linear → sRGB (ALWAYS sRGB TF after primary conversion).
    // 3D LUT ops use rgb2hsl / BT.709 luma which expect sRGB gamma input.
    if (hasTonalOps || needsPrimaryConversion) {
      delinearizeRgb16(data, rawW, rawH);
    }

    // 3D LUT ops (HSL, saturation, vibrance, color grading)
    // Applied after tonal stack, before ICC transform.
    // Order: HSL → saturation → vibrance → color grading
    const LUT3D_SIZE = 33;

    if (hasHsl) {
      const lut = buildHslLut3d(deferredHslParams!, LUT3D_SIZE);
      applyLut3dToRgb16(data, rawW, rawH, lut, LUT3D_SIZE);
    }

    if (hasHslLut) {
      // Prefer registry artifact (authoritative) over inline bake
      const registryEntry = findRegistryEntry(req.lutRegistry ?? null, 'hsl_lut_v1');
      if (registryEntry && req.loadLutBytes) {
        const lutBytes = await req.loadLutBytes(registryEntry.object_key);
        applyHslLutToRgb16(data, rawW, rawH, lutBytes as any, registryEntry.size);
      } else {
        // Fallback: inline bake (pre-registry sessions or tests without storage)
        const baked = bakeHslLutRGBA8(deferredHslLutParams!);
        applyHslLutToRgb16(data, rawW, rawH, baked.rgba, baked.size);
      }
    }

    if (hasSaturation) {
      const lut = buildSaturationLut3d(deferredSaturationAmount!, LUT3D_SIZE);
      applyLut3dToRgb16(data, rawW, rawH, lut, LUT3D_SIZE);
    }

    if (hasVibrance) {
      const lut = buildVibranceLut3d(deferredVibranceParams!, LUT3D_SIZE);
      applyLut3dToRgb16(data, rawW, rawH, lut, LUT3D_SIZE);
    }

    if (hasColorGrade) {
      const lut = buildColorGradeLut3d(deferredColorGradeParams!, LUT3D_SIZE);
      applyLut3dToRgb16(data, rawW, rawH, lut, LUT3D_SIZE);
    }

    // Reconstruct Sharp pipeline from modified raw buffer
    img = sharp(data, {
      raw: { width: rawW, height: rawH, channels: 3 },
      failOn: 'error',
      limitInputPixels: false,
    }).toColourspace('rgb16');
  }

  // ── Layer compositing (v2 graphs only) ──────────────────────────────
  if (isV2 && layers && layers.length > 0) {
    const enabledLayers = layers.filter((l) => l.enabled && l.ops.length > 0);
    if (enabledLayers.length > 0) {
      const sharp = getSharp();

      // Get the current base pixel data
      const { data: baseRawData, info: baseInfo } = await img
        .removeAlpha()
        .toColourspace('rgb16')
        .raw()
        .toBuffer({ resolveWithObject: true });

      const baseW = baseInfo.width;
      const baseH = baseInfo.height;

      // For each enabled layer: apply ops → blend
      for (const layer of enabledLayers) {
        // Start from a copy of the current base
        const layerBuf = Buffer.from(baseRawData);

        // Apply layer ops to the copy (same pipeline as base ops)
        applyLayerOpsToRgb16(layerBuf, baseW, baseH, layer.ops, workingSpace);

        // Rasterize mask
        const maskBuf = rasterizeMaskCpu(layer.mask, baseW, baseH);

        // Blend layer over base
        blendLayerCpu(baseRawData, layerBuf, maskBuf, layer.opacity, layer.blend_mode, baseW, baseH);
      }

      // Reconstruct Sharp pipeline from composited buffer
      img = sharp(baseRawData, {
        raw: { width: baseW, height: baseH, channels: 3 },
        failOn: 'error',
        limitInputPixels: false,
      }).toColourspace('rgb16');
    }
  }

  // ── ICC transform + attach output profile ─────────────────────────────
  // Sharp's withIccProfile() accepts built-in names ('srgb','p3','cmyk')
  // or absolute filesystem paths to .icc/.icm files.
  img = img.withIccProfile(req.outputProfileRef, { attach: true });

  // ── Output: TIFF with stable, deterministic settings ──────────────────
  // Note: bitdepth is controlled by the pipeline colourspace (rgb16 → 16-bit output).
  // Sharp's tiff.bitdepth only accepts 1/2/4/8 — the 16-bit depth comes from rgb16.
  const outBuf = await img
    .tiff({
      compression: 'lzw',
      predictor: 'horizontal',
      pyramid: false,
      tile: false,
    })
    .toBuffer();

  // Optional disk write (for debugging or legacy callers that need outputPath)
  let outputPath: string | undefined;
  if (req.outputDir) {
    fs.mkdirSync(req.outputDir, { recursive: true });
    const baseName = `proof_${req.recipeRow.recipe_hash ?? req.recipeRow.id}.tif`;
    outputPath = path.join(req.outputDir, baseName);
    fs.writeFileSync(outputPath, outBuf);
  }

  // Extract output dimensions from the rendered TIFF
  const outMeta = await sharp(outBuf, { failOn: 'error' }).metadata();

  return {
    buffer: outBuf,
    outputPath,
    bytes: outBuf.length,
    width: outMeta.width ?? 0,
    height: outMeta.height ?? 0,
    fingerprint: crypto.createHash('sha256').update(outBuf).digest('hex'),
  };
}
