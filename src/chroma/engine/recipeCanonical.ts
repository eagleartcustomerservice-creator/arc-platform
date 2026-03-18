/**
 * Canonical recipe envelope builder.
 *
 * Converts the CMS edit graph format (`cms.edit_graph.v1`) to the
 * RecipeLike format expected by `executeRecipe.ts`, and produces a
 * deterministic hash for fingerprinting.
 */

import { sha256HexUtf8 } from './recipeHash.js';

export type CpcSnapshot = {
  cpc_id?: string;
  working_space?: string;
  output_profile_sha256?: string;
  source_profile_sha256?: string;
};

export type CanonicalRecipe = {
  schema: 'chroma.canonical_recipe.v1';
  cpc_snapshot: CpcSnapshot;
  ops: {
    wb?: {
      mode?: 'as_shot' | 'temp_tint' | 'multipliers';
      temp_k?: number | null;
      tint?: number | null;
      multipliers?: number[] | null;
    };
    tone?: {
      exposure_ev?: number;
      exposure_gamma?: number;
      contrast?: number;
      highlights?: number;
      shadows?: number;
      curve?: {
        mode?: 'linear' | 's_curve' | 'custom_points';
        points?: Array<[number, number]> | null;
        r_points?: Array<[number, number]> | null;
        g_points?: Array<[number, number]> | null;
        b_points?: Array<[number, number]> | null;
        version?: 'v1' | 'v2';
      };
    };
    levels?: {
      black_point?: number;
      white_point?: number;
      midtone?: number;
      black_out?: number;
      white_out?: number;
    };
    saturation?: {
      amount?: number;
    };
    hsl?: {
      channels?: Array<{
        hue_shift?: number;
        saturation?: number;
        lightness?: number;
      }>;
    };
    sharpen?: {
      amount?: number;
      radius?: number;
    };
    clarity?: {
      amount?: number;
    };
    transform?: {
      rotate_deg?: number;
      flip_x?: boolean;
      flip_y?: boolean;
      crop?: {
        mode?: 'none' | 'rect_norm';
        rect_norm?: { x: number; y: number; w: number; h: number } | null;
      };
    };
  };
};

type GraphOp = {
  op: string;
  params: Record<string, unknown>;
};

type GraphLayer = {
  enabled?: boolean;
  muted?: boolean;
  solo?: boolean;
  ops?: unknown;
};

type EditGraph = {
  schema?: string;
  seed?: number;
  ops?: unknown;
  base_ops?: unknown;
  layers?: unknown;
};

const HSL_CHANNEL_ORDER = [
  'red',
  'orange',
  'yellow',
  'green',
  'aqua',
  'blue',
  'purple',
  'magenta',
] as const;

function toGraphOps(value: unknown): GraphOp[] {
  if (!Array.isArray(value)) return [];
  const out: GraphOp[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as { op?: unknown; params?: unknown };
    const op = typeof rec.op === 'string' ? rec.op.trim() : '';
    if (!op) continue;
    const params = rec.params && typeof rec.params === 'object' && !Array.isArray(rec.params)
      ? rec.params as Record<string, unknown>
      : {};
    out.push({ op, params });
  }
  return out;
}

function flattenGraphOps(graph: EditGraph): GraphOp[] {
  if (graph.schema !== 'cms.edit_graph.v2') {
    return toGraphOps(graph.ops);
  }

  const baseOps = toGraphOps(graph.base_ops);
  const layersRaw = Array.isArray(graph.layers) ? graph.layers : [];
  const activeLayers = layersRaw.filter((layer): layer is GraphLayer => {
    if (!layer || typeof layer !== 'object') return false;
    const rec = layer as GraphLayer;
    const enabled = rec.enabled !== false;
    const muted = rec.muted === true;
    if (!enabled || muted) return false;
    return toGraphOps(rec.ops).length > 0;
  });

  const hasSolo = activeLayers.some((layer) => layer.solo === true);
  const targetLayers = hasSolo
    ? activeLayers.filter((layer) => layer.solo === true)
    : activeLayers;

  return [...baseOps, ...targetLayers.flatMap((layer) => toGraphOps(layer.ops))];
}

export function buildCanonicalRecipe(graphJson: string, cpcSnapshot: CpcSnapshot): CanonicalRecipe {
  let parsed: unknown;
  try {
    parsed = JSON.parse(graphJson);
  } catch {
    throw Object.assign(new Error('Invalid graph JSON'), {
      code: 'recipeCanonical.invalid_json',
    });
  }

  const graph = parsed && typeof parsed === 'object'
    ? parsed as EditGraph
    : {};
  const ops = flattenGraphOps(graph);

  const recipe: CanonicalRecipe = {
    schema: 'chroma.canonical_recipe.v1',
    cpc_snapshot: cpcSnapshot,
    ops: {},
  };

  for (const step of ops) {
    switch (step.op) {
      case 'white_balance':
        recipe.ops.wb = mapWhiteBalance(step.params);
        break;

      case 'exposure':
        recipe.ops.tone = recipe.ops.tone ?? {};
        recipe.ops.tone.exposure_ev = toFiniteNum(step.params.ev, 0);
        recipe.ops.tone.exposure_gamma = toFiniteNum(step.params.gamma, 1);
        break;

      case 'contrast':
        recipe.ops.tone = recipe.ops.tone ?? {};
        recipe.ops.tone.contrast = toFiniteNum(step.params.amount, 0);
        break;

      case 'curves':
      case 'curves_v1':
      case 'curves_v2':
        recipe.ops.tone = recipe.ops.tone ?? {};
        recipe.ops.tone.curve = mapCurves(step.params, step.op === 'curves_v1' ? 'v1' : 'v2');
        break;

      case 'levels':
        recipe.ops.levels = {
          black_point: toFiniteNum(step.params.blackPoint ?? step.params.black_point, 0),
          white_point: toFiniteNum(step.params.whitePoint ?? step.params.white_point, 255),
          midtone: toFiniteNum(step.params.midtone ?? step.params.gamma, 1),
          black_out: normalizeOutputLevel(step.params.black_out ?? step.params.out_black, 0),
          white_out: normalizeOutputLevel(step.params.white_out ?? step.params.out_white, 1),
        };
        // highlights/shadows are tone adjustments that may come bundled with levels op
        if (step.params.highlights != null || step.params.shadows != null) {
          recipe.ops.tone = recipe.ops.tone ?? {};
          if (step.params.highlights != null) recipe.ops.tone.highlights = toFiniteNum(step.params.highlights, 0);
          if (step.params.shadows != null) recipe.ops.tone.shadows = toFiniteNum(step.params.shadows, 0);
        }
        break;

      case 'crop':
        recipe.ops.transform = recipe.ops.transform ?? {};
        {
          const rect = resolveRectNorm(step.params);
          if (rect) {
            recipe.ops.transform.crop = {
              mode: 'rect_norm',
              rect_norm: rect,
            };
          }
        }
        break;

      case 'rotate':
        recipe.ops.transform = recipe.ops.transform ?? {};
        recipe.ops.transform.rotate_deg = toFiniteNum(step.params.degrees ?? step.params.deg, 0);
        if (step.params.flip_x != null) recipe.ops.transform.flip_x = Boolean(step.params.flip_x);
        if (step.params.flip_y != null) recipe.ops.transform.flip_y = Boolean(step.params.flip_y);
        break;

      case 'saturation':
        recipe.ops.saturation = { amount: toFiniteNum(step.params.amount, 0) };
        break;

      case 'hsl':
      {
        const channels = parseHslChannels(step.params);
        if (channels.length > 0) {
          recipe.ops.hsl = { channels };
        }
        break;
      }

      case 'sharpen':
        recipe.ops.sharpen = {
          amount: toFiniteNum(step.params.amount, 0),
          radius: toFiniteNum(step.params.radius, 1),
        };
        break;

      case 'clarity':
        recipe.ops.clarity = { amount: toFiniteNum(step.params.amount, 0) };
        break;

      // noise_reduction and reproduction are GPU-preview-only ops.
      // They stay as no-ops in the canonical recipe but are included in
      // the graph hash for fingerprinting.

      default:
        // Unknown ops are silently skipped; they're captured in the graph hash.
        break;
    }
  }

  return recipe;
}

export function canonicalRecipeHash(recipe: CanonicalRecipe): string {
  return sha256HexUtf8(JSON.stringify(recipe));
}

function mapWhiteBalance(params: Record<string, unknown>): CanonicalRecipe['ops']['wb'] {
  const hasTempTintParams = params.temp_k != null || params.temperature != null || params.tint != null;
  const hasMulParams = params.r_mul != null || params.g_mul != null || params.b_mul != null;
  const mode = String(
    params.mode
      ?? (hasTempTintParams ? 'temp' : (hasMulParams ? 'multipliers' : 'as_shot')),
  ).trim().toLowerCase();

  if (mode === 'temp_tint' || mode === 'temp') {
    return {
      mode: 'temp_tint',
      temp_k: toFiniteNum(params.temp_k ?? params.temperature ?? params.temp, 5500),
      tint: toFiniteNum(params.tint, 0),
    };
  }

  if (mode === 'multipliers') {
    if (Array.isArray(params.multipliers)) {
      return {
        mode: 'multipliers',
        multipliers: params.multipliers.map((v: unknown) => toFiniteNum(v, 1)),
      };
    }

    return {
      mode: 'multipliers',
      multipliers: [
        toFiniteNum(params.r_mul, 1),
        toFiniteNum(params.g_mul, 1),
        toFiniteNum(params.b_mul, 1),
      ],
    };
  }

  return { mode: 'as_shot' };
}

function mapCurves(params: Record<string, unknown>, version: 'v1' | 'v2' = 'v2'): NonNullable<CanonicalRecipe['ops']['tone']>['curve'] {
  const mode = String(params.mode ?? 'linear');

  if (mode === 's_curve') return { mode: 's_curve', points: null, version };

  const mapPointArray = (raw: unknown): Array<[number, number]> | null => {
    if (!Array.isArray(raw)) return null;
    const arr = raw.map((p: unknown) => {
      if (Array.isArray(p)) return [toFiniteNum(p[0], 0), toFiniteNum(p[1], 0)] as [number, number];
      const obj = p as { x?: unknown; y?: unknown };
      return [toFiniteNum(obj.x, 0), toFiniteNum(obj.y, 0)] as [number, number];
    });
    return arr.length >= 2 ? arr : null;
  };

  const masterPts = mapPointArray(params.points);

  // Per-channel: support both flat (r_points) and nested (channels.r) formats
  const channels = (params.channels ?? {}) as Record<string, unknown>;
  const rPts = mapPointArray(params.r_points ?? channels.r);
  const gPts = mapPointArray(params.g_points ?? channels.g);
  const bPts = mapPointArray(params.b_points ?? channels.b);

  const hasPerChannel = rPts || gPts || bPts;

  if (masterPts || hasPerChannel) {
    return {
      mode: 'custom_points',
      points: masterPts,
      r_points: rPts,
      g_points: gPts,
      b_points: bPts,
      version,
    };
  }

  return { mode: 'linear', points: null, version };
}

function toFiniteNum(v: unknown, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function toRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function parseHslChannels(params: Record<string, unknown>): Array<{
  hue_shift?: number;
  saturation?: number;
  lightness?: number;
}> {
  if (Array.isArray(params.channels)) {
    return (params.channels as Array<Record<string, unknown>>).map((ch) => ({
      hue_shift: toFiniteNum(ch.hue_shift ?? ch.hue, 0),
      saturation: toFiniteNum(ch.saturation ?? ch.sat, 0),
      lightness: toFiniteNum(ch.lightness ?? ch.lum, 0),
    }));
  }

  const hueMap = toRecord(params.hue);
  const satMap = toRecord(params.sat ?? params.saturation);
  const lumMap = toRecord(params.lum ?? params.lightness ?? params.luminosity);

  return HSL_CHANNEL_ORDER.map((channel) => {
    const direct = toRecord(params[channel]);
    return {
      hue_shift: toFiniteNum(direct?.hue ?? hueMap?.[channel], 0),
      saturation: toFiniteNum(direct?.saturation ?? satMap?.[channel], 0),
      lightness: toFiniteNum(direct?.lightness ?? lumMap?.[channel], 0),
    };
  });
}

function resolveRectNorm(params: Record<string, unknown>): { x: number; y: number; w: number; h: number } | null {
  const direct = toRecord(params.rect_norm ?? params.rect);
  const fallback = (
    params.x != null || params.y != null || params.w != null || params.h != null
  )
    ? { x: params.x, y: params.y, w: params.w, h: params.h }
    : null;
  const rect = direct ?? fallback;
  if (!rect) return null;

  const x = toFiniteNum((rect as Record<string, unknown>).x, 0);
  const y = toFiniteNum((rect as Record<string, unknown>).y, 0);
  const w = toFiniteNum((rect as Record<string, unknown>).w, 1);
  const h = toFiniteNum((rect as Record<string, unknown>).h, 1);
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

function normalizeOutputLevel(value: unknown, fallback: number): number {
  const n = toFiniteNum(value, fallback);
  if (n > 1 || n < 0) return Math.max(0, Math.min(1, n / 255));
  return Math.max(0, Math.min(1, n));
}
