// web/chroma-engine/src/AdjustmentRenderer.ts

export type AdjustmentType =
  | 'levels' | 'hue_sat' | 'color_balance' | 'brightness_contrast' | 'vibrance' | 'curves';

export interface LevelsParams           { blackPoint: number; whitePoint: number; gamma: number; }
export interface HueSatParams           { hue: number; saturation: number; lightness: number; }
export interface BrightnessContrastParams { brightness: number; contrast: number; }
export interface VibranceParams         { vibrance: number; saturation: number; }
export interface ColorBalanceParams     {
  shadows: [number, number, number];
  midtones: [number, number, number];
  highlights: [number, number, number];
}
export type CurvePoint = [number, number];
export interface CurvesParams {
  composite: CurvePoint[];
  r: CurvePoint[]; g: CurvePoint[]; b: CurvePoint[];
}

export const ADJUSTMENT_DEFAULTS: Record<AdjustmentType, Record<string, unknown>> = {
  levels:              { blackPoint: 0, whitePoint: 255, gamma: 1.0 },
  hue_sat:             { hue: 0, saturation: 0, lightness: 0 },
  brightness_contrast: { brightness: 0, contrast: 0 },
  color_balance:       { shadows: [0, 0, 0], midtones: [0, 0, 0], highlights: [0, 0, 0] },
  vibrance:            { vibrance: 0, saturation: 0 },
  curves: {
    composite: [[0, 0], [255, 255]],
    r:         [[0, 0], [255, 255]],
    g:         [[0, 0], [255, 255]],
    b:         [[0, 0], [255, 255]],
  },
};

const AVAILABLE_TYPES: AdjustmentType[] = [
  'levels', 'hue_sat', 'color_balance', 'brightness_contrast', 'vibrance', 'curves',
];

// ---------------------------------------------------------------------------
// CPU fallback functions — mirror GLSL shader math exactly.
// Used in tests (no WebGL) and as a reference implementation.
// ---------------------------------------------------------------------------

export function applyLevelsCpu(px: Uint8ClampedArray, p: LevelsParams): void {
  const lo = p.blackPoint / 255, hi = p.whitePoint / 255;
  const range = hi - lo || 0.001;
  for (let i = 0; i < px.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = Math.max(0, Math.min(1, (px[i + c] / 255 - lo) / range));
      v = Math.pow(v, 1 / p.gamma);
      px[i + c] = Math.round(v * 255);
    }
  }
}

function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0)
        : mx === g ? (b - r) / d + 2
        :            (r - g) / d + 4;
  return [h / 6, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  if (t < 0) t += 1; if (t > 1) t -= 1;
  if (t < 1/6) return p + (q - p) * 6 * t;
  if (t < 1/2) return q;
  if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
  return p;
}

function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1/3) * 255),
    Math.round(hue2rgb(p, q, h)       * 255),
    Math.round(hue2rgb(p, q, h - 1/3) * 255),
  ];
}

export function applyHueSatCpu(px: Uint8ClampedArray, p: HueSatParams): void {
  for (let i = 0; i < px.length; i += 4) {
    let [h, s, l] = rgb2hsl(px[i], px[i+1], px[i+2]);
    h = (h + p.hue / 360 + 1) % 1;
    s = Math.max(0, Math.min(1, s + p.saturation / 100));
    l = Math.max(0, Math.min(1, l + p.lightness  / 100));
    const [r2, g2, b2] = hsl2rgb(h, s, l);
    px[i] = r2; px[i+1] = g2; px[i+2] = b2;
  }
}

export function applyBrightnessContrastCpu(px: Uint8ClampedArray, p: BrightnessContrastParams): void {
  const b = p.brightness / 100;
  const con = p.contrast / 100 + 1;
  for (let i = 0; i < px.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = Math.max(0, Math.min(1, px[i + c] / 255 + b));
      v = Math.max(0, Math.min(1, (v - 0.5) * con + 0.5));
      px[i + c] = Math.round(v * 255);
    }
  }
}

// ---------------------------------------------------------------------------
// AdjustmentRenderer — manages GPU shader programs for WebGL adjustment passes.
// In Phase 1 the GPU path is scaffolded; the CPU fallbacks are complete.
// ---------------------------------------------------------------------------

export class AdjustmentRenderer {
  getAvailableTypes(): AdjustmentType[] {
    return [...AVAILABLE_TYPES];
  }

  // GPU implementation wired in Phase 2 when AdjustmentLayer UI is built.
  // Stub here so the class is importable and testable.
  applyGpu(_gl: WebGL2RenderingContext, _type: AdjustmentType, _params: unknown): void {
    // Phase 2: compile and run the matching GLSL shader pass
  }
}
