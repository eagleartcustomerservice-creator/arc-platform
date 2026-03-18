/**
 * Curves LUT v1 — WebGL upload helper.
 *
 * Converts the baked uint16[4096 * 3] (R,G,B interleaved) LUT bytes
 * into a 4096×1 RGBA32F GPU texture for sampling in the Layer Apply Kernel.
 *
 * GPU format: RGBA32F, 4096×1, LINEAR filtering, CLAMP_TO_EDGE.
 *   R = curveR(x)
 *   G = curveG(x)
 *   B = curveB(x)
 *   A = 1.0
 *
 * Shader samples: texture(u_curvesLut, vec2(channelValue, 0.5))
 */

const N = 4096;
const U16_MAX = 65535;

/**
 * Upload a curves LUT v1 (uint16 R,G,B interleaved) as a 4096×1 RGBA32F texture.
 *
 * @param gl      WebGL2 rendering context
 * @param bytes   Raw LUT data — uint16[4096 * 3] little-endian (24576 bytes)
 * @param existing Optional existing texture to reuse (avoids allocation)
 * @returns       The uploaded texture
 */
export function uploadCurvesLut4096(
  gl: WebGL2RenderingContext,
  bytes: ArrayBuffer,
  existing?: WebGLTexture | null,
): WebGLTexture {
  const u16 = new Uint16Array(bytes);
  const f32 = new Float32Array(N * 4);

  for (let i = 0; i < N; i++) {
    f32[i * 4 + 0] = u16[i * 3 + 0] / U16_MAX;
    f32[i * 4 + 1] = u16[i * 3 + 1] / U16_MAX;
    f32[i * 4 + 2] = u16[i * 3 + 2] / U16_MAX;
    f32[i * 4 + 3] = 1.0;
  }

  const tex = existing ?? gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // RGBA32F for full precision (RGBA16F would also work but RGBA32F
  // is universally supported on WebGL2 with EXT_color_buffer_float)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, 1, 0, gl.RGBA, gl.FLOAT, f32);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return tex;
}

/**
 * Build a curves LUT v1 from control points (client-side, browser-safe).
 *
 * This mirrors the server-side bakeCurvesLut4096 but returns a Uint16Array
 * instead of a Node Buffer. Uses the same PCHIP interpolation.
 *
 * @returns Uint16Array of length 4096 * 3 (R,G,B interleaved)
 */
export function buildCurvesLut4096Client(input: {
  rgb?: Array<{ x: number; y: number }>;
  r?: Array<{ x: number; y: number }>;
  g?: Array<{ x: number; y: number }>;
  b?: Array<{ x: number; y: number }>;
}): Uint16Array {
  const out = new Uint16Array(N * 3);

  const prep = (pts: Array<{ x: number; y: number }> | undefined) => {
    const normalized = normalizePoints(pts);
    const xs = normalized.map((p) => p.x);
    const ys = normalized.map((p) => p.y);
    const m = pchipSlopes(xs, ys);
    return { xs, ys, m };
  };

  const crgb = prep(input.rgb);
  const cr = prep(input.r);
  const cg = prep(input.g);
  const cb = prep(input.b);

  for (let i = 0; i < N; i++) {
    const x = i / (N - 1);
    const xm = clamp01(pchipEval(crgb.xs, crgb.ys, crgb.m, x));
    out[i * 3 + 0] = Math.round(clamp01(pchipEval(cr.xs, cr.ys, cr.m, xm)) * U16_MAX);
    out[i * 3 + 1] = Math.round(clamp01(pchipEval(cg.xs, cg.ys, cg.m, xm)) * U16_MAX);
    out[i * 3 + 2] = Math.round(clamp01(pchipEval(cb.xs, cb.ys, cb.m, xm)) * U16_MAX);
  }

  return out;
}

// ── PCHIP (browser-safe copy) ───────────────────────────────────────

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function normalizePoints(
  points: Array<{ x: number; y: number }> | undefined | null,
): Array<{ x: number; y: number }> {
  const pts = (points ?? [])
    .map((p) => ({ x: clamp01(Number(p.x)), y: clamp01(Number(p.y)) }))
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    .sort((a, b) => a.x - b.x);

  if (pts.length === 0) return [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  if (pts[0].x > 0) pts.unshift({ x: 0, y: pts[0].y });
  if (pts[pts.length - 1].x < 1) pts.push({ x: 1, y: pts[pts.length - 1].y });

  const out: Array<{ x: number; y: number }> = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 1e-9) last.y = p.y;
    else out.push(p);
  }
  return out;
}

function pchipSlopes(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  const h = new Array<number>(n - 1);
  const d = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i++) {
    h[i] = xs[i + 1] - xs[i];
    d[i] = h[i] > 0 ? (ys[i + 1] - ys[i]) / h[i] : 0;
  }

  const m = new Array<number>(n).fill(0);

  if (n === 2) {
    m[0] = d[0];
    m[1] = d[0];
    return m;
  }

  m[0] = d[0];
  m[n - 1] = d[n - 2];

  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] === 0 || d[i] === 0 || (d[i - 1] > 0) !== (d[i] > 0)) {
      m[i] = 0;
    } else {
      const w1 = 2 * h[i] + h[i - 1];
      const w2 = h[i] + 2 * h[i - 1];
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }

  return m;
}

function pchipEval(xs: number[], ys: number[], m: number[], x: number): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];

  let i = 0;
  while (i < n - 2 && x > xs[i + 1]) i++;

  const h = xs[i + 1] - xs[i];
  if (h <= 0) return ys[i + 1];
  const t = (x - xs[i]) / h;

  const h00 = 2 * t * t * t - 3 * t * t + 1;
  const h10 = t * t * t - 2 * t * t + t;
  const h01 = -2 * t * t * t + 3 * t * t;
  const h11 = t * t * t - t * t;

  return h00 * ys[i] + h10 * h * m[i] + h01 * ys[i + 1] + h11 * h * m[i + 1];
}
