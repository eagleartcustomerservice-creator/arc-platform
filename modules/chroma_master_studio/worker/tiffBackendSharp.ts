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

type Graph = {
  schema?: string;
  ops?: unknown;
  base_ops?: unknown;
  layers?: unknown;
};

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

/**
 * Flattens v2 graphs into a deterministic op list:
 * base_ops + active layer ops (solo-aware), matching backend parity semantics.
 */
function flattenGraphOps(graph: Graph | null | undefined): GraphOp[] {
  if (!graph || graph.schema !== 'cms.edit_graph.v2') {
    return toGraphOps(graph?.ops);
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

  const layerOps = targetLayers.flatMap((layer) => toGraphOps(layer.ops));
  return [...baseOps, ...layerOps];
}

export type DecodedImage = {
  width: number;
  height: number;
  // sharp instance kept internal
  _sharp: any;
};

export async function decodeTiffToWorking(inputBytes: Buffer): Promise<DecodedImage> {
  let sharpMod: any;
  try {
    const imported = await import('sharp');
    sharpMod = (imported as any).default ?? imported;
  } catch {
    throw Object.assign(
      new Error('sharp not installed; cannot decode TIFF'),
      { code: 'cms.backend.missing_sharp' },
    );
  }

  const s = sharpMod(inputBytes, { unlimited: true });
  const meta = await s.metadata();

  if (!meta.width || !meta.height) {
    throw Object.assign(
      new Error('TIFF metadata missing dimensions'),
      { code: 'cms.decode.bad_metadata' },
    );
  }

  return { width: meta.width, height: meta.height, _sharp: s };
}

/* ---------- helpers for raw-pixel ops ---------- */

/** Extract raw 8-bit RGBA pixel buffer from a sharp instance */
async function toRawRGBA(s: any): Promise<{ buf: Buffer; width: number; height: number }> {
  const raw = await s.clone().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { buf: raw.data, width: raw.info.width, height: raw.info.height };
}

/** Reconstruct a sharp instance from raw RGBA buffer */
async function fromRawRGBA(buf: Buffer, width: number, height: number): Promise<any> {
  const imported = await import('sharp');
  const sharpMod = (imported as any).default ?? imported;
  return sharpMod(buf, { raw: { width, height, channels: 4 } });
}

/** Clamp a value to [0, 255] */
function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Tanner Helland approximation: color temperature (K) → [r, g, b] in 0–255 */
function kelvinToRgb(kelvin: number): [number, number, number] {
  const temp = kelvin / 100;
  let r: number, g: number, b: number;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    b = 255;
  }

  return [
    Math.max(0, Math.min(255, r)),
    Math.max(0, Math.min(255, g)),
    Math.max(0, Math.min(255, b)),
  ];
}

/** RGB → HSL (all 0–1) */
function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
}

/** HSL → RGB (all 0–1) */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l, l, l];
  const hue2rgb = (p: number, q: number, t: number): number => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3), hue2rgb(p, q, h), hue2rgb(p, q, h - 1 / 3)];
}

/** Piecewise-linear curve lookup matching ShaderPipeline.generateCurvesLUT */
function buildCurvesLut(points: Array<{ x: number; y: number }>): Float64Array {
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const lut = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    if (sorted.length === 0) { lut[i] = t; continue; }
    if (t <= sorted[0].x) { lut[i] = sorted[0].y; continue; }
    if (t >= sorted[sorted.length - 1].x) { lut[i] = sorted[sorted.length - 1].y; continue; }
    for (let j = 0; j < sorted.length - 1; j++) {
      if (t >= sorted[j].x && t <= sorted[j + 1].x) {
        const frac = (t - sorted[j].x) / (sorted[j + 1].x - sorted[j].x);
        lut[i] = sorted[j].y + frac * (sorted[j + 1].y - sorted[j].y);
        break;
      }
    }
  }
  return lut;
}

/* ---------- per-op implementations (raw pixel) ---------- */

async function applyContrast(s: any, amount: number): Promise<any> {
  // amount: -100..+100 → normalized: -1..+1, shader multiplies by 2
  const norm = amount / 100;
  const contrast = norm * 2; // -2..+2
  if (contrast === 0) return s;

  if (contrast > 0) {
    // (pixel - 0.5) * (1 + contrast) + 0.5  →  pixel * (1+contrast) + 0.5*(1 - (1+contrast))
    const a = 1 + contrast;
    const b = 128 * (1 - a); // in 8-bit space: 0.5*255 ≈ 128
    return s.linear(a, b);
  }

  // Negative: mix toward 0.5 by |contrast| factor
  const { buf, width, height } = await toRawRGBA(s);
  const t = -contrast; // 0..2
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = clamp255(buf[i] + t * (128 - buf[i]));
    buf[i + 1] = clamp255(buf[i + 1] + t * (128 - buf[i + 1]));
    buf[i + 2] = clamp255(buf[i + 2] + t * (128 - buf[i + 2]));
  }
  return fromRawRGBA(buf, width, height);
}

async function applyLevelsWithOutput(
  s: any,
  blackPoint: number,
  whitePoint: number,
  midtone: number,
  blackOut: number,
  whiteOut: number,
): Promise<any> {
  // Remap [black, white] → [0, 1], gamma(1/midtone), then output remap [blackOut, whiteOut].
  const bp = blackPoint / 255;
  const wp = whitePoint / 255;
  const range = Math.max(wp - bp, 0.001);
  const gamma = 1 / midtone;
  const bo = Math.max(0, Math.min(1, blackOut));
  const wo = Math.max(bo + 0.0001, Math.min(1, whiteOut));

  const { buf, width, height } = await toRawRGBA(s);
  for (let i = 0; i < buf.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = buf[i + c] / 255;
      v = Math.max(0, Math.min(1, (v - bp) / range));
      if (gamma !== 1) v = Math.pow(v, gamma);
      v = bo + v * (wo - bo);
      buf[i + c] = clamp255(v * 255);
    }
  }
  return fromRawRGBA(buf, width, height);
}

async function applyExposure(s: any, ev: number, gamma: number): Promise<any> {
  const gain = Math.pow(2, ev);
  const invGamma = 1 / Math.max(0.01, gamma);
  if (gain === 1 && invGamma === 1) return s;

  const { buf, width, height } = await toRawRGBA(s);
  for (let i = 0; i < buf.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      let v = buf[i + c] / 255;
      v = Math.max(0, Math.min(1, v * gain));
      if (invGamma !== 1) v = Math.pow(v, invGamma);
      buf[i + c] = clamp255(v * 255);
    }
  }
  return fromRawRGBA(buf, width, height);
}

function toCurvePoints(raw: unknown): Array<{ x: number; y: number }> | null {
  if (!Array.isArray(raw)) return null;
  const out: Array<{ x: number; y: number }> = [];
  for (const entry of raw) {
    if (Array.isArray(entry) && entry.length >= 2) {
      const x = Number(entry[0]);
      const y = Number(entry[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x, y });
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as { x?: unknown; y?: unknown };
    const x = Number(rec.x);
    const y = Number(rec.y);
    if (Number.isFinite(x) && Number.isFinite(y)) out.push({ x, y });
  }
  return out.length >= 2 ? out : null;
}

async function applyCurves(s: any, params: Record<string, unknown>): Promise<any> {
  const nested = (params.channels && typeof params.channels === 'object' && !Array.isArray(params.channels))
    ? params.channels as Record<string, unknown>
    : {};

  const masterPoints = toCurvePoints(params.points);
  const rPoints = toCurvePoints(params.r_points ?? nested.r);
  const gPoints = toCurvePoints(params.g_points ?? nested.g);
  const bPoints = toCurvePoints(params.b_points ?? nested.b);

  if (!masterPoints && !rPoints && !gPoints && !bPoints) return s;

  const identity = buildCurvesLut([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
  const masterLut = masterPoints ? buildCurvesLut(masterPoints) : identity;
  const lutR = rPoints ? buildCurvesLut(rPoints) : masterLut;
  const lutG = gPoints ? buildCurvesLut(gPoints) : masterLut;
  const lutB = bPoints ? buildCurvesLut(bPoints) : masterLut;
  const { buf, width, height } = await toRawRGBA(s);

  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = clamp255(lutR[buf[i]] * 255);
    buf[i + 1] = clamp255(lutG[buf[i + 1]] * 255);
    buf[i + 2] = clamp255(lutB[buf[i + 2]] * 255);
  }
  return fromRawRGBA(buf, width, height);
}

async function applySaturation(s: any, amount: number): Promise<any> {
  // amount: -100..+100, sharp modulate saturation is a multiplier
  const multiplier = 1 + amount / 100;
  if (multiplier === 1) return s;
  return s.modulate({ saturation: Math.max(0, multiplier) });
}

async function applyHsl(s: any, params: Record<string, unknown>): Promise<any> {
  const channels = ['red', 'orange', 'yellow', 'green', 'aqua', 'blue', 'purple', 'magenta'];
  // Centers in hue space (0–1): 0°, 30°, 60°, 120°, 180°, 240°, 300°, 330°
  const centers = [0, 30 / 360, 60 / 360, 120 / 360, 180 / 360, 240 / 360, 300 / 360, 330 / 360];

  const mapShifts: Array<[number, number, number]> = channels.map((ch) => {
    const v = params[ch] as { hue?: number; saturation?: number; lightness?: number } | undefined;
    if (!v) return [0, 0, 0];
    return [(v.hue ?? 0) / 360, (v.saturation ?? 0) / 100, (v.lightness ?? 0) / 100];
  });
  const channelArray = Array.isArray(params.channels)
    ? (params.channels as Array<Record<string, unknown>>)
    : null;
  const arrayShifts: Array<[number, number, number]> = channelArray
    ? channels.map((_, idx) => {
      const v = channelArray[idx] as { hue?: number; hue_shift?: number; saturation?: number; sat?: number; lightness?: number; lum?: number } | undefined;
      if (!v) return [0, 0, 0];
      return [
        Number(v.hue_shift ?? v.hue ?? 0) / 360,
        Number(v.saturation ?? v.sat ?? 0) / 100,
        Number(v.lightness ?? v.lum ?? 0) / 100,
      ];
    })
    : [];
  const shifts = arrayShifts.length > 0 ? arrayShifts : mapShifts;

  // Check if any shifts are non-zero
  const hasShift = shifts.some(([h, s, l]) => h !== 0 || s !== 0 || l !== 0);
  if (!hasShift) return s;

  const { buf, width, height } = await toRawRGBA(s);
  const width30 = 30 / 360; // 30° falloff band

  for (let i = 0; i < buf.length; i += 4) {
    const r = buf[i] / 255;
    const g = buf[i + 1] / 255;
    const b = buf[i + 2] / 255;
    let [h, sat, l] = rgbToHsl(r, g, b);

    let dh = 0, ds = 0, dl = 0;
    for (let c = 0; c < 8; c++) {
      if (shifts[c][0] === 0 && shifts[c][1] === 0 && shifts[c][2] === 0) continue;
      // Circular distance in hue
      let dist = Math.abs(h - centers[c]);
      if (dist > 0.5) dist = 1 - dist;
      // Smoothstep-like weight with 30° falloff
      const w = Math.max(0, 1 - dist / width30);
      const weight = w * w * (3 - 2 * w); // smoothstep
      dh += shifts[c][0] * weight;
      ds += shifts[c][1] * weight;
      dl += shifts[c][2] * weight;
    }

    h = ((h + dh) % 1 + 1) % 1; // wrap
    sat = Math.max(0, Math.min(1, sat + ds));
    l = Math.max(0, Math.min(1, l + dl));

    const [nr, ng, nb] = hslToRgb(h, sat, l);
    buf[i] = clamp255(nr * 255);
    buf[i + 1] = clamp255(ng * 255);
    buf[i + 2] = clamp255(nb * 255);
  }
  return fromRawRGBA(buf, width, height);
}

async function applyWhiteBalance(s: any, params: Record<string, unknown>): Promise<any> {
  const mode = String(params.mode ?? 'as_shot');

  if (mode === 'as_shot') return s;

  if (mode === 'multipliers') {
    // Accept both panel keys (r_mul) and shader keys (r)
    const rMul = Number(params.r_mul ?? params.r ?? 1);
    const gMul = Number(params.g_mul ?? params.g ?? 1);
    const bMul = Number(params.b_mul ?? params.b ?? 1);
    if (rMul === 1 && gMul === 1 && bMul === 1) return s;
    return s.linear([rMul, gMul, bMul], [0, 0, 0]);
  }

  if (mode === 'temp' || mode === 'temp_tint') {
    const temperature = Number(params.temperature ?? params.temp_k ?? 6500);
    const tint = Number(params.tint ?? 0) / 100;
    const ref = kelvinToRgb(6500);
    const target = kelvinToRgb(temperature);
    const rMul = ref[0] / Math.max(target[0], 0.001);
    const gMul = (ref[1] / Math.max(target[1], 0.001)) * (1 + tint * 0.3);
    const bMul = ref[2] / Math.max(target[2], 0.001);
    return s.linear([rMul, gMul, bMul], [0, 0, 0]);
  }

  return s;
}

async function applyClarity(s: any, amount: number): Promise<any> {
  // Large-radius unsharp mask (local contrast). Shader uses radius=8px Gaussian.
  const norm = amount / 100;
  if (norm === 0) return s;

  // Approximate: blur with sigma≈8, then unsharp mask = original + (original - blur) * strength
  // sharp.sharpen({ sigma, m1 }) where m1 = flat area sharpening level
  // For clarity we use a large sigma
  const sigma = 8;
  const strength = Math.abs(norm) * 2;

  if (norm > 0) {
    return s.sharpen({ sigma, m1: strength, m2: strength });
  }

  // Negative clarity: blend toward blurred version
  const { buf: origBuf, width, height } = await toRawRGBA(s);
  const blurredSharp = (await fromRawRGBA(Buffer.from(origBuf), width, height)).blur(sigma);
  const { buf: blurBuf } = await toRawRGBA(blurredSharp);

  const t = strength;
  for (let i = 0; i < origBuf.length; i += 4) {
    origBuf[i] = clamp255(origBuf[i] + t * (blurBuf[i] - origBuf[i]));
    origBuf[i + 1] = clamp255(origBuf[i + 1] + t * (blurBuf[i + 1] - origBuf[i + 1]));
    origBuf[i + 2] = clamp255(origBuf[i + 2] + t * (blurBuf[i + 2] - origBuf[i + 2]));
  }
  return fromRawRGBA(origBuf, width, height);
}

async function applySharpen(s: any, amount: number, radius: number): Promise<any> {
  const norm = amount / 100;
  if (norm === 0) return s;
  const sigma = Math.max(radius, 0.5);
  return s.sharpen({ sigma, m1: norm, m2: norm });
}

async function applyNoiseReduction(s: any, luminance: number, chroma: number): Promise<any> {
  // luminance and chroma: 0–100
  // Approximate bilateral filter with Gaussian blur weighted by strength
  const lumNorm = luminance / 100;
  const chrNorm = chroma / 100;
  if (lumNorm === 0 && chrNorm === 0) return s;

  const { buf, width, height } = await toRawRGBA(s);

  // For luminance NR: blur original, then blend toward blur proportional to lumNorm
  // For chroma NR: separate luma from chroma, blur chroma, blend
  const blurred = (await fromRawRGBA(Buffer.from(buf), width, height)).blur(2);
  const { buf: blurBuf } = await toRawRGBA(blurred);

  // BT.709 luma coefficients
  const rW = 0.2126, gW = 0.7152, bW = 0.0722;

  for (let i = 0; i < buf.length; i += 4) {
    let r = buf[i] / 255;
    let g = buf[i + 1] / 255;
    let b = buf[i + 2] / 255;

    const br = blurBuf[i] / 255;
    const bg = blurBuf[i + 1] / 255;
    const bb = blurBuf[i + 2] / 255;

    // Luminance NR: blend toward blur
    if (lumNorm > 0) {
      r = r + lumNorm * (br - r);
      g = g + lumNorm * (bg - g);
      b = b + lumNorm * (bb - b);
    }

    // Chroma NR: keep original luma, blend chroma toward blurred
    if (chrNorm > 0) {
      const lum = r * rW + g * gW + b * bW;
      const cr = r - lum;
      const cg = g - lum;
      const cb = b - lum;

      const lumBlur = br * rW + bg * gW + bb * bW;
      const bcr = br - lumBlur;
      const bcg = bg - lumBlur;
      const bcb = bb - lumBlur;

      r = lum + cr + chrNorm * (bcr - cr);
      g = lum + cg + chrNorm * (bcg - cg);
      b = lum + cb + chrNorm * (bcb - cb);
    }

    buf[i] = clamp255(r * 255);
    buf[i + 1] = clamp255(g * 255);
    buf[i + 2] = clamp255(b * 255);
  }

  return fromRawRGBA(buf, width, height);
}

/* ---------- main graph executor ---------- */

export async function applyGraphOps(img: DecodedImage, graph: Graph): Promise<DecodedImage> {
  const ops = flattenGraphOps(graph);
  let s = img._sharp;
  let w = img.width;
  let h = img.height;

  for (const opEntry of ops) {
    const op = String(opEntry?.op ?? '');
    const params = opEntry?.params ?? {};

    if (op === 'rotate') {
      const degrees = Number(params.degrees ?? 0);
      if (degrees !== 0) {
        s = s.rotate(degrees, { background: { r: 0, g: 0, b: 0, alpha: 0 } });
      }
    }

    if (op === 'crop') {
      // Support both legacy pixel coords and rect_norm
      const rectNorm = params.rect_norm as { x: number; y: number; w: number; h: number } | undefined;
      if (rectNorm && typeof rectNorm === 'object') {
        const meta = await s.clone().metadata();
        const imgW = meta.width ?? w;
        const imgH = meta.height ?? h;
        const left = Math.max(0, Math.floor(rectNorm.x * imgW));
        const top = Math.max(0, Math.floor(rectNorm.y * imgH));
        const cw = Math.max(1, Math.floor(rectNorm.w * imgW));
        const ch = Math.max(1, Math.floor(rectNorm.h * imgH));
        s = s.extract({ left, top, width: cw, height: ch });
        w = cw;
        h = ch;
      } else if (params.enabled === true) {
        // Legacy absolute pixel coords
        const left = Math.max(0, Math.floor(Number(params.x ?? 0)));
        const top = Math.max(0, Math.floor(Number(params.y ?? 0)));
        const cw = Math.max(1, Math.floor(Number(params.w ?? 1)));
        const ch = Math.max(1, Math.floor(Number(params.h ?? 1)));
        s = s.extract({ left, top, width: cw, height: ch });
        w = cw;
        h = ch;
      }
    }

    if (op === 'exposure') {
      const ev = Number(params.ev ?? 0);
      const gamma = Number(params.gamma ?? 1);
      if (Number.isFinite(ev) && Number.isFinite(gamma) && (ev !== 0 || gamma !== 1)) {
        s = await applyExposure(s, ev, gamma);
      }
    }

    if (op === 'contrast') {
      const amount = Number(params.amount ?? 0);
      if (amount !== 0) {
        s = await applyContrast(s, amount);
      }
    }

    if (op === 'saturation') {
      const amount = Number(params.amount ?? 0);
      if (amount !== 0) {
        s = await applySaturation(s, amount);
      }
    }

    if (op === 'levels') {
      const bp = Number(params.black_point ?? 0);
      const wp = Number(params.white_point ?? 255);
      const mt = Number(params.midtone ?? 1.0);
      const boRaw = Number(params.black_out ?? (params.out_black != null ? Number(params.out_black) / 255 : 0));
      const woRaw = Number(params.white_out ?? (params.out_white != null ? Number(params.out_white) / 255 : 1));
      const bo = Number.isFinite(boRaw) ? boRaw : 0;
      const wo = Number.isFinite(woRaw) ? woRaw : 1;
      if (bp !== 0 || wp !== 255 || mt !== 1.0 || bo !== 0 || wo !== 1) {
        s = await applyLevelsWithOutput(s, bp, wp, mt, bo, wo);
      }
    }

    if (op === 'curves' || op === 'curves_v1' || op === 'curves_v2') {
      s = await applyCurves(s, params);
    }

    if (op === 'hsl') {
      s = await applyHsl(s, params);
    }

    if (op === 'white_balance') {
      s = await applyWhiteBalance(s, params);
    }

    if (op === 'clarity') {
      const amount = Number(params.amount ?? 0);
      if (amount !== 0) {
        s = await applyClarity(s, amount);
      }
    }

    if (op === 'sharpen') {
      const amount = Number(params.amount ?? 0);
      const radius = Number(params.radius ?? 1.0);
      if (amount !== 0) {
        s = await applySharpen(s, amount, radius);
      }
    }

    if (op === 'noise_reduction') {
      // Accept both param key conventions: luma/luminance, chroma
      const lum = Number(params.luma ?? params.luminance ?? 0);
      const chr = Number(params.chroma ?? 0);
      if (lum !== 0 || chr !== 0) {
        s = await applyNoiseReduction(s, lum, chr);
      }
    }
  }

  return { ...img, _sharp: s, width: w, height: h };
}

export async function encodePreviewJpeg(
  img: DecodedImage,
  size: 1024 | 2048,
): Promise<{ chunks: AsyncIterable<Uint8Array>; width: number; height: number }> {
  const resized = img._sharp
    .clone()
    .resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true });

  const meta = await resized.metadata();
  const width = meta.width ?? img.width;
  const height = meta.height ?? img.height;

  const buffer = await resized
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toBuffer();

  async function* singleChunk() {
    yield new Uint8Array(buffer);
  }

  return { chunks: singleChunk(), width, height };
}

export async function encodeMasterTiff16(args: {
  img: DecodedImage;
  iccBytes: Buffer;
  dpiX: number;
  dpiY: number;
}): Promise<{ chunks: AsyncIterable<Uint8Array>; width: number; height: number }> {
  const base = args.img._sharp.clone();
  const meta = await base.metadata();
  const width = meta.width ?? args.img.width;
  const height = meta.height ?? args.img.height;

  // Promote to 16-bit via colourspace (Sharp doesn't support bitdepth:16 directly).
  // toColourspace('rgb16') tells libvips to use uint16 per channel.
  const buffer = await base
    .toColourspace('rgb16')
    .withMetadata({ density: args.dpiX })
    .tiff({
      compression: 'lzw',
      xres: args.dpiX,
      yres: args.dpiY,
      resolutionUnit: 'inch',
    })
    .toBuffer();

  async function* masterChunk() {
    yield new Uint8Array(buffer);
  }

  return { chunks: masterChunk(), width, height };
}

/**
 * Proof-grade TIFF encoder with real ICC transform.
 *
 * Unlike encodeMasterTiff16 (which only embeds ICC as metadata),
 * this function performs an actual pixel-level ICC color conversion
 * from the working space profile to the output proof profile using
 * LittleCMS (via lcms2-native addon).
 *
 * Pipeline:
 *   1. Extract raw RGB 16-bit pixels from Sharp
 *   2. Apply ICC transform: working → output via LittleCMS
 *   3. Reconstruct Sharp from transformed pixels
 *   4. Encode as 16-bit LZW TIFF with output ICC embedded
 */
export async function encodeProofTiff16(args: {
  img: DecodedImage;
  srcIccBytes: Buffer;     // working space ICC profile (e.g. AdobeRGB1998)
  dstIccBytes: Buffer;     // output/proof ICC profile (e.g. printer profile)
  dpiX: number;
  dpiY: number;
  intent: 'relative_colorimetric' | 'perceptual' | 'absolute_colorimetric';
  blackPointCompensation: boolean;
}): Promise<{
  chunks: AsyncIterable<Uint8Array>;
  width: number;
  height: number;
  iccTransformed: boolean;
}> {
  const base = args.img._sharp.clone();
  const meta = await base.metadata();
  const width = meta.width ?? args.img.width;
  const height = meta.height ?? args.img.height;

  let iccTransformed = false;
  let outputPipeline: any;

  // Attempt pixel-level ICC transform via LittleCMS
  try {
    const { convertRgb16 } = await import('../../../packages/lcms2-native/src/index.js');

    // Extract raw 16-bit RGB pixels
    const raw16 = await base
      .clone()
      .removeAlpha()
      .toColourspace('rgb16')
      .raw()
      .toBuffer({ resolveWithObject: true });

    const rgb16Buf = raw16.data;
    const rawW = raw16.info.width;
    const rawH = raw16.info.height;

    // LittleCMS ICC transform: working space → proof output space
    const transformed = convertRgb16({
      rgb16: rgb16Buf,
      width: rawW,
      height: rawH,
      srcIccBytes: args.srcIccBytes,
      dstIccBytes: args.dstIccBytes,
      intent: args.intent,
      blackPointComp: args.blackPointCompensation,
    });

    // Reconstruct Sharp from transformed 16-bit pixels
    const imported = await import('sharp');
    const sharpMod = (imported as any).default ?? imported;
    outputPipeline = sharpMod(Buffer.from(transformed), {
      raw: { width: rawW, height: rawH, channels: 3 },
    });

    iccTransformed = true;
  } catch (err: unknown) {
    // lcms2-native not available — fall back to metadata-only ICC embed
    // This is acceptable for development but should be flagged in production
    outputPipeline = base;
    iccTransformed = false;
  }

  // Encode as 16-bit TIFF with deterministic settings.
  // Use toColourspace('rgb16') to promote to 16-bit (Sharp doesn't accept bitdepth:16).
  let pipeline: any = outputPipeline
    .toColourspace('rgb16')
    .withMetadata({ density: args.dpiX })
    .tiff({
      compression: 'lzw',
      xres: args.dpiX,
      yres: args.dpiY,
      resolutionUnit: 'inch',
    });

  // Embed the OUTPUT ICC profile (the proof profile, not the working space)
  const embedIcc = args.dstIccBytes;
  if (typeof pipeline.withIccProfile === 'function') {
    try {
      pipeline = pipeline.withIccProfile(embedIcc);
    } catch {
      pipeline = pipeline.withMetadata({ density: args.dpiX, icc: embedIcc as any });
    }
  } else {
    pipeline = pipeline.withMetadata({ density: args.dpiX, icc: embedIcc as any });
  }

  const proofBuf = await pipeline.toBuffer();

  async function* proofChunk() {
    yield new Uint8Array(proofBuf);
  }

  return { chunks: proofChunk(), width, height, iccTransformed };
}
