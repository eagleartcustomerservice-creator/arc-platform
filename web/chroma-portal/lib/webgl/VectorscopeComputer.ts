/**
 * Vectorscope computation from downscaled RGBA8 pixel data.
 *
 * Operates on the 256×256 analysis buffer from WebGLEngine.readAnalysisPixels().
 *
 * Two chroma models:
 *   uv_simple  — Cb = B−Y, Cr = R−Y (fast, intuitive)
 *   ycbcr709   — Rec.709 YCbCr with proper scaling:
 *                Cb = (B−Y) / (2·(1−Kb)), Cr = (R−Y) / (2·(1−Kr))
 *                where Kr=0.2126, Kb=0.0722
 *
 * Both modes place achromatic at center (0.5, 0.5).
 */

/** Chroma model: uv_simple (raw B-Y/R-Y) or ycbcr709 (broadcast-scaled) */
export type ScopeMode = 'uv_simple' | 'ycbcr709';

export interface VectorscopeData {
  /** 2D density grid: size × size */
  density: Uint32Array;
  /** Grid dimension (square) */
  size: number;
  /** Maximum density value (for normalization) */
  max: number;
}

/** Rec.709 luma coefficients */
const KR = 0.2126;
const KB = 0.0722;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/* ── Zoom transform ────────────────────────────────────── */

/**
 * Zoom chroma coordinates around center (0.5, 0.5).
 *
 * zoom=1 → identity. zoom>1 → magnify chroma distances from center.
 * Clamped to [0..1] after scaling.
 */
export function zoomUV(u: number, v: number, zoom: number): { u: number; v: number } {
  const z = Math.max(1, zoom);
  if (z === 1) return { u, v };
  return {
    u: clamp01(0.5 + (u - 0.5) * z),
    v: clamp01(0.5 + (v - 0.5) * z),
  };
}

/* ── Vectorscope density computation ───────────────────── */

/**
 * Compute a vectorscope density map from RGBA8 pixel data.
 *
 * For each pixel, computes Cb/Cr chroma and plots into a square grid.
 * Grid center = achromatic. Horizontal axis = Cb (blue ↔ yellow).
 * Vertical axis = Cr (red ↔ cyan), with red at top.
 *
 * @param pixels   RGBA8 pixel data (Uint8Array, length = width × height × 4)
 * @param gridSize Density grid dimension (default 256)
 * @param zoom     Chroma zoom factor (default 1). zoom>1 magnifies chroma spread.
 * @param mode     Chroma model (default 'uv_simple')
 */
export function computeVectorscope(
  pixels: Uint8Array,
  gridSize = 256,
  zoom = 1,
  mode: ScopeMode = 'uv_simple',
): VectorscopeData {
  const density = new Uint32Array(gridSize * gridSize);
  let max = 0;
  const z = Math.max(1, zoom);
  const isYcbcr = mode === 'ycbcr709';

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i]! / 255;
    const g = pixels[i + 1]! / 255;
    const b = pixels[i + 2]! / 255;

    // Rec.709 luma
    const y = KR * r + (1 - KR - KB) * g + KB * b;

    // Chroma → [0..1]
    let u: number, v: number;
    if (isYcbcr) {
      u = 0.5 + (b - y) / (2 * (1 - KB));
      v = 0.5 + (r - y) / (2 * (1 - KR));
    } else {
      u = 0.5 + (b - y);
      v = 0.5 + (r - y);
    }

    // Apply zoom
    if (z > 1) {
      u = clamp01(0.5 + (u - 0.5) * z);
      v = clamp01(0.5 + (v - 0.5) * z);
    } else {
      u = clamp01(u);
      v = clamp01(v);
    }

    // Map to grid pixel coordinates (Cr inverted so red is at top)
    const gx = Math.min(gridSize - 1, Math.max(0, Math.floor(u * (gridSize - 1))));
    const gy = Math.min(gridSize - 1, Math.max(0, Math.floor((1 - v) * (gridSize - 1))));

    const idx = gy * gridSize + gx;
    const val = ++density[idx];
    if (val > max) max = val;
  }

  return { density, size: gridSize, max };
}

/* ── Target marker computation ─────────────────────────── */

/** Saturation level for target markers */
export type TargetLevel = '75' | '100';

export interface ScopeTarget {
  /** Label (R, G, B, C, M, Y) */
  key: string;
  /** Canvas x coordinate */
  x: number;
  /** Canvas y coordinate */
  y: number;
  /** Display color (CSS) */
  color: string;
  /** Saturation level */
  level: TargetLevel;
}

/**
 * Convert an sRGB color to vectorscope UV coordinates.
 *
 * Uses the exact same Y/Cb/Cr math as computeVectorscope so
 * target markers land precisely where actual pixel data would.
 *
 * @param mode Chroma model (default 'uv_simple' for backward compat)
 * @returns { u, v } in [0..1] — u is horizontal (Cb axis), v is vertical (Cr axis, up = red)
 */
export function rgbToScopeUV(
  r: number,
  g: number,
  b: number,
  mode: ScopeMode = 'uv_simple',
): { u: number; v: number } {
  const y = KR * r + (1 - KR - KB) * g + KB * b;

  if (mode === 'ycbcr709') {
    // Standard Rec.709 chroma scaling: maps to [-0.5..0.5] for legal RGB
    const cb = (b - y) / (2 * (1 - KB));
    const cr = (r - y) / (2 * (1 - KR));
    return { u: clamp01(0.5 + cb), v: clamp01(0.5 + cr) };
  }

  // uv_simple: raw B-Y / R-Y (existing behavior)
  const cb = b - y;
  const cr = r - y;
  return { u: clamp01(0.5 + cb), v: clamp01(0.5 + cr) };
}

const PRIMARIES: Array<{ key: string; rgb: [number, number, number]; color: string }> = [
  { key: 'R', rgb: [1, 0, 0], color: 'rgba(255,80,80,0.6)' },
  { key: 'G', rgb: [0, 1, 0], color: 'rgba(80,255,80,0.6)' },
  { key: 'B', rgb: [0, 0, 1], color: 'rgba(80,80,255,0.6)' },
  { key: 'Y', rgb: [1, 1, 0], color: 'rgba(255,255,80,0.55)' },
  { key: 'C', rgb: [0, 1, 1], color: 'rgba(80,255,255,0.55)' },
  { key: 'M', rgb: [1, 0, 1], color: 'rgba(255,80,255,0.55)' },
];

/**
 * Build target markers for the six primary/secondary colors.
 *
 * Positions are computed using the same math as computeVectorscope,
 * guaranteeing markers align with plotted pixel data.
 * When zoom>1, target positions are zoomed consistently with density data.
 *
 * @param canvasSize Canvas pixel dimension (square)
 * @param zoom       Chroma zoom factor (default 1)
 * @param mode       Chroma model (default 'uv_simple')
 * @param levels     Which saturation levels to include (default ['100'])
 */
export function buildScopeTargets(
  canvasSize: number,
  zoom = 1,
  mode: ScopeMode = 'uv_simple',
  levels: TargetLevel[] = ['100'],
): ScopeTarget[] {
  const result: ScopeTarget[] = [];

  for (const level of levels) {
    const scale = level === '75' ? 0.75 : 1.0;

    for (const t of PRIMARIES) {
      const r = t.rgb[0] * scale;
      const g = t.rgb[1] * scale;
      const b = t.rgb[2] * scale;

      let { u, v } = rgbToScopeUV(r, g, b, mode);

      // Apply same zoom as density computation
      if (zoom > 1) {
        const zoomed = zoomUV(u, v, zoom);
        u = zoomed.u;
        v = zoomed.v;
      }

      result.push({
        key: t.key,
        x: Math.round(u * (canvasSize - 1)),
        y: Math.round((1 - v) * (canvasSize - 1)),
        color: t.color,
        level,
      });
    }
  }

  return result;
}

/* ── Phase angle computation ──────────────────────────── */

export interface PhaseAngles {
  R: number;
  G: number;
  B: number;
  Y: number;
  C: number;
  M: number;
}

/**
 * Compute phase angles (degrees, 0–360) for the six primary/secondary colors.
 *
 * Angles are measured from the positive U axis (right = 0°), counter-clockwise,
 * using the same chroma math as computeVectorscope. This ensures phase labels
 * align with plotted data regardless of mode or zoom.
 *
 * Note: angles are in UV space (before canvas y-inversion), so they map
 * directly to canvas drawing angles where y increases downward is handled
 * by the drawing code using `cy - Math.sin(angle) * r`.
 */
export function computePhaseAngles(mode: ScopeMode = 'uv_simple'): PhaseAngles {
  const result = {} as PhaseAngles;

  for (const t of PRIMARIES) {
    const { u, v } = rgbToScopeUV(t.rgb[0], t.rgb[1], t.rgb[2], mode);
    const dx = u - 0.5;
    const dy = v - 0.5; // positive = up (Cr direction)
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    result[t.key as keyof PhaseAngles] = deg;
  }

  return result;
}
