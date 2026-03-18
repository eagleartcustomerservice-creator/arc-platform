/**
 * EFOS Screening Normalize — policy JSON → ScreeningRuntimeV1
 *
 * Converts the human-authored screening params (from TransformSpec)
 * into the normalized, clamped, precomputed runtime contract that
 * the RIP pipeline actually executes.
 *
 * Key behaviors:
 *   1. Strict defaults — no undefined values in output
 *   2. Clamping to valid ranges — operators can't push nonsense
 *   3. Derived values precomputed (matrix LUT, kernel weights)
 *   4. params_sha256 computed from canonical normalized params
 */

import { canonicalStringify, sha256Hex } from '../../lib/canonical_json.js';
import type {
  ScreeningMode,
  ScreeningRuntimeV1,
  ErrorDiffusionWeight,
} from './screening_runtime.js';
import { buildQuantizationRuntime } from './quantization_levels.js';

// ── Numeric helpers ─────────────────────────────────────────────

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function toInt(n: unknown, def: number): number {
  const v = Number(n);
  return Number.isFinite(v) ? (v | 0) : def;
}

function toNum(n: unknown, def: number): number {
  const v = Number(n);
  return Number.isFinite(v) ? v : def;
}

// ── Ordered: matrix LUT builder ─────────────────────────────────

/**
 * Build a deterministic threshold LUT for ordered screening.
 *
 * For Bayer matrices, this builds the canonical recursive Bayer pattern.
 * For clustered-dot, it builds a radial distance-based threshold pattern.
 *
 * Returns Uint16Array of size×size entries, values in 0..65535.
 */
function buildOrderedMatrixLut(
  matrix: 'bayer' | 'clustered_dot',
  size: 4 | 8 | 16 | 32,
): Uint16Array {
  const n = size * size;
  const lut = new Uint16Array(n);

  if (matrix === 'bayer') {
    // Recursive Bayer matrix construction
    // Start with 2×2 base: [[0,2],[3,1]]
    // Each step doubles: M_2n[r][c] = 4*M_n[r%n][c%n] + bayerQuad[r/n][c/n]
    let m = [
      [0, 2],
      [3, 1],
    ];
    let currentSize = 2;

    while (currentSize < size) {
      const next: number[][] = [];
      const ns = currentSize * 2;
      for (let r = 0; r < ns; r++) {
        next[r] = [];
        for (let c = 0; c < ns; c++) {
          const quadR = Math.floor(r / currentSize);
          const quadC = Math.floor(c / currentSize);
          const quadVal = [
            [0, 2],
            [3, 1],
          ][quadR][quadC];
          next[r][c] = 4 * m[r % currentSize][c % currentSize] + quadVal;
        }
      }
      m = next;
      currentSize = ns;
    }

    // Map to 0..65535
    const total = currentSize * currentSize;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        lut[r * size + c] = Math.round((m[r][c] / total) * 65535);
      }
    }
  } else {
    // clustered_dot: radial distance from center, deterministic
    const cx = (size - 1) / 2;
    const cy = (size - 1) / 2;
    const maxDist = Math.sqrt(cx * cx + cy * cy);

    // Build distances
    const entries: Array<{ idx: number; dist: number }> = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const dx = c - cx;
        const dy = r - cy;
        entries.push({ idx: r * size + c, dist: Math.sqrt(dx * dx + dy * dy) });
      }
    }

    // Sort by distance (ascending = center grows first = clustered dot)
    // Tie-break by index for determinism
    entries.sort((a, b) => a.dist - b.dist || a.idx - b.idx);

    for (let i = 0; i < entries.length; i++) {
      lut[entries[i].idx] = Math.round((i / (n - 1)) * 65535);
    }
  }

  return lut;
}

// ── Error diffusion: kernel weights ─────────────────────────────

function buildErrorDiffusionWeights(
  kernel: string,
): ErrorDiffusionWeight[] {
  let base: Array<{ dx: number; dy: number; w: number }>;

  switch (kernel) {
    case 'floyd_steinberg':
      // X 7 / 3 5 1 (sum = 16)
      base = [
        { dx: 1, dy: 0, w: 7 },
        { dx: -1, dy: 1, w: 3 },
        { dx: 0, dy: 1, w: 5 },
        { dx: 1, dy: 1, w: 1 },
      ];
      break;

    case 'atkinson':
      // Atkinson: 6 coefficients, each = 1/8 (only diffuses 6/8 of error)
      // Normalized to sum=1 for determinism
      base = [
        { dx: 1, dy: 0, w: 1 },
        { dx: 2, dy: 0, w: 1 },
        { dx: -1, dy: 1, w: 1 },
        { dx: 0, dy: 1, w: 1 },
        { dx: 1, dy: 1, w: 1 },
        { dx: 0, dy: 2, w: 1 },
      ];
      break;

    case 'stucki':
      // Stucki /42
      base = [
        { dx: 1, dy: 0, w: 8 }, { dx: 2, dy: 0, w: 4 },
        { dx: -2, dy: 1, w: 2 }, { dx: -1, dy: 1, w: 4 }, { dx: 0, dy: 1, w: 8 },
        { dx: 1, dy: 1, w: 4 }, { dx: 2, dy: 1, w: 2 },
        { dx: -2, dy: 2, w: 1 }, { dx: -1, dy: 2, w: 2 }, { dx: 0, dy: 2, w: 4 },
        { dx: 1, dy: 2, w: 2 }, { dx: 2, dy: 2, w: 1 },
      ];
      break;

    default:
      // cortex_judice_ninke /48
      base = [
        { dx: 1, dy: 0, w: 7 }, { dx: 2, dy: 0, w: 5 },
        { dx: -2, dy: 1, w: 3 }, { dx: -1, dy: 1, w: 5 }, { dx: 0, dy: 1, w: 7 },
        { dx: 1, dy: 1, w: 5 }, { dx: 2, dy: 1, w: 3 },
        { dx: -2, dy: 2, w: 1 }, { dx: -1, dy: 2, w: 3 }, { dx: 0, dy: 2, w: 5 },
        { dx: 1, dy: 2, w: 3 }, { dx: 2, dy: 2, w: 1 },
      ];
      break;
  }

  // Normalize weights to sum = 1.0
  const sum = base.reduce((a, b) => a + b.w, 0);
  return base.map(e => ({ dx: e.dx, dy: e.dy, w: e.w / sum }));
}

// ── Allowed enum sets (for validation/clamping) ─────────────────

const VALID_MATRICES = new Set(['bayer', 'clustered_dot']);
const VALID_SIZES = new Set([4, 8, 16, 32]);
const VALID_KERNELS = new Set(['floyd_steinberg', 'cortex_judice_ninke', 'stucki', 'atkinson']);
const VALID_EDGE_HANDLING = new Set(['clamp', 'wrap', 'mirror']);
const VALID_QUANT_LEVELS = new Set([2, 4, 8, 16, 32, 64, 256]);

// ── Main normalizer ─────────────────────────────────────────────

/**
 * Normalize TransformSpec screening params into the runtime contract.
 *
 * Applies strict defaults, clamping, and precomputes derived values.
 * Output params_sha256 = sha256(canonical(normalized params without derived)).
 */
export function normalizeScreeningRuntime(input: {
  mode: ScreeningMode;
  seed: number;
  params: Record<string, unknown>;
  engineSalt: string;
}): ScreeningRuntimeV1 {
  const seed_base = toInt(input.seed, 0);
  const mode = input.mode;
  const seed_salt = `${input.engineSalt}|screening@v1|${mode}`;

  // ── Ordered ─────────────────────────────────────────────────
  if (mode === 'ordered') {
    const p = input.params ?? {};
    const matrix = (VALID_MATRICES.has(p.matrix as string) ? p.matrix : 'bayer') as 'bayer' | 'clustered_dot';
    const size = (VALID_SIZES.has(p.matrix_size as number) ? p.matrix_size : 8) as 4 | 8 | 16 | 32;
    const strength = clamp(toNum(p.strength, 1.0), 0.1, 3.0);
    const rotate_degrees = clamp(toNum(p.rotate_degrees, 0), 0, 360);
    const highlight_clip = clamp(toNum(p.highlight_clip, 0), 0, 0.1);
    const shadow_clip = clamp(toNum(p.shadow_clip, 0), 0, 0.1);

    const normParams = {
      schema_version: 1,
      matrix,
      matrix_size: size,
      strength,
      rotate_degrees,
      highlight_clip,
      shadow_clip,
    };
    const params_sha256 = sha256Hex(canonicalStringify(normParams));

    return {
      runtime_version: 1,
      mode,
      seed_base,
      seed_salt,
      params_sha256,
      ordered: {
        matrix,
        size,
        strength,
        rotate_degrees,
        highlight_clip,
        shadow_clip,
        matrix_lut: buildOrderedMatrixLut(matrix, size),
      },
    };
  }

  // ── Error diffusion ─────────────────────────────────────────
  if (mode === 'error_diffusion') {
    const p = input.params ?? {};
    const kernel = (VALID_KERNELS.has(p.kernel as string) ? p.kernel : 'floyd_steinberg') as 'floyd_steinberg' | 'cortex_judice_ninke' | 'stucki' | 'atkinson';
    const serpentine = !!(p.serpentine ?? true);
    const strength = clamp(toNum(p.strength, 1.0), 0.1, 2.0);

    const noiseObj = (typeof p.noise === 'object' && p.noise !== null) ? p.noise as Record<string, unknown> : {};
    const noise_enabled = !!(noiseObj.enabled ?? false);
    const noise_amount = clamp(toNum(noiseObj.amount, 0), 0, 0.2);

    const edge_handling = (VALID_EDGE_HANDLING.has(p.edge_handling as string) ? p.edge_handling : 'clamp') as 'clamp' | 'wrap' | 'mirror';

    // Quantization: extract spec, default to binary (2 levels) if absent
    const quantObj = (typeof p.quantization === 'object' && p.quantization !== null) ? p.quantization as Record<string, unknown> : {};
    const quantLevels = VALID_QUANT_LEVELS.has(quantObj.levels as number) ? (quantObj.levels as number) : 2;
    const quantCurve = (quantObj.curve === 'linear') ? 'linear' as const : 'linear' as const; // only linear for now
    const quantSpec = { schema_version: 1 as const, levels: quantLevels, curve: quantCurve };

    const normParams = {
      schema_version: 1,
      kernel,
      serpentine,
      strength,
      noise: { enabled: noise_enabled, amount: noise_amount },
      edge_handling,
      quantization: { schema_version: 1, levels: quantLevels, curve: quantCurve },
    };
    const params_sha256 = sha256Hex(canonicalStringify(normParams));

    return {
      runtime_version: 1,
      mode,
      seed_base,
      seed_salt,
      params_sha256,
      error_diffusion: {
        kernel,
        serpentine,
        strength,
        noise_enabled,
        noise_amount,
        edge_handling,
        weights: buildErrorDiffusionWeights(kernel),
        quant: buildQuantizationRuntime(quantSpec),
      },
    };
  }

  // ── Stochastic ──────────────────────────────────────────────
  const p = input.params ?? {};
  const grain_px = clamp(toInt(p.grain, 4), 1, 16);
  const threshold_jitter = clamp(toNum(p.threshold_jitter, 0.08), 0, 0.3);
  const blue_noise = (p.blue_noise !== false);
  const highlight_protect = clamp(toNum(p.highlight_protect, 0.05), 0, 0.2);

  const normParams = {
    schema_version: 1,
    grain: grain_px,
    threshold_jitter,
    blue_noise,
    highlight_protect,
  };
  const params_sha256 = sha256Hex(canonicalStringify(normParams));

  return {
    runtime_version: 1,
    mode,
    seed_base,
    seed_salt,
    params_sha256,
    stochastic: {
      grain_px,
      threshold_jitter,
      blue_noise,
      highlight_protect,
      jitter_scale: threshold_jitter,
    },
  };
}
