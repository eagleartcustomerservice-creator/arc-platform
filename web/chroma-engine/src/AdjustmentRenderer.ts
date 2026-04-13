// web/chroma-engine/src/AdjustmentRenderer.ts
import type { EngineCore, FBO } from './EngineCore';

export type AdjustmentType =
  | 'levels' | 'hue_sat' | 'color_balance' | 'brightness_contrast' | 'vibrance' | 'curves';

export interface LevelsParams           { blackPoint: number; whitePoint: number; gamma: number; outputBlack: number; outputWhite: number; }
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
  levels:              { blackPoint: 0, whitePoint: 255, gamma: 1.0, outputBlack: 0, outputWhite: 255 },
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
// LUT interpolation for Curves
// ---------------------------------------------------------------------------

/**
 * Interpolate sparse CurvePoint[] (each point is [input0-255, output0-255])
 * into a 256-entry Uint8Array (values 0-255) suitable for GPU upload.
 * Uses linear interpolation between control points (clamped at endpoints).
 */
export function interpolateCurveLUT(points: CurvePoint[]): Uint8Array {
  const lut = new Uint8Array(256);
  if (points.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < 256; i++) {
    const x = i;
    if (x <= sorted[0][0]) {
      lut[i] = Math.max(0, Math.min(255, Math.round(sorted[0][1])));
    } else if (x >= sorted[sorted.length - 1][0]) {
      lut[i] = Math.max(0, Math.min(255, Math.round(sorted[sorted.length - 1][1])));
    } else {
      // Find bracketing segment
      let lo = sorted[0], hi = sorted[1];
      for (let j = 1; j < sorted.length - 1; j++) {
        if (sorted[j][0] <= x) { lo = sorted[j]; hi = sorted[j + 1]; }
      }
      const span = hi[0] - lo[0];
      const t = span === 0 ? 0 : (x - lo[0]) / span;
      lut[i] = Math.max(0, Math.min(255, Math.round(lo[1] + t * (hi[1] - lo[1]))));
    }
  }
  return lut;
}

// ---------------------------------------------------------------------------
// GLSL shader sources
// ---------------------------------------------------------------------------

const ADJ_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const FRAG_LEVELS = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_input;
uniform float u_blackPoint;
uniform float u_whitePoint;
uniform float u_gamma;
void main() {
  vec4 c = texture(u_input, v_uv);
  float range = max(u_whitePoint - u_blackPoint, 0.001);
  c.rgb = clamp((c.rgb - u_blackPoint) / range, 0.0, 1.0);
  c.rgb = pow(c.rgb, vec3(1.0 / u_gamma));
  fragColor = c;
}`;

const FRAG_HUE_SAT = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_input;
uniform float u_hue;
uniform float u_saturation;
uniform float u_lightness;

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0; if (t > 1.0) t -= 1.0;
  if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
  return p;
}
vec3 hsl2rgb(float h, float s, float l) {
  if (s == 0.0) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(hue2rgb(p, q, h + 1.0/3.0), hue2rgb(p, q, h), hue2rgb(p, q, h - 1.0/3.0));
}
vec3 rgb2hsl(vec3 c) {
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  float l = (mx + mn) * 0.5;
  if (mx == mn) return vec3(0.0, 0.0, l);
  float d = mx - mn;
  float s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
  float h;
  if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return vec3(h / 6.0, s, l);
}
void main() {
  vec4 c = texture(u_input, v_uv);
  vec3 hsl = rgb2hsl(c.rgb);
  hsl.x = fract(hsl.x + u_hue / 360.0);
  hsl.y = clamp(hsl.y + u_saturation / 100.0, 0.0, 1.0);
  hsl.z = clamp(hsl.z + u_lightness / 100.0, 0.0, 1.0);
  fragColor = vec4(hsl2rgb(hsl.x, hsl.y, hsl.z), c.a);
}`;

const FRAG_BRIGHTNESS_CONTRAST = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_input;
uniform float u_brightness;
uniform float u_contrast;
void main() {
  vec4 c = texture(u_input, v_uv);
  c.rgb = clamp(c.rgb + u_brightness / 100.0, 0.0, 1.0);
  float con = u_contrast / 100.0 + 1.0;
  c.rgb = clamp((c.rgb - 0.5) * con + 0.5, 0.0, 1.0);
  fragColor = c;
}`;

const FRAG_COLOR_BALANCE = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_input;
uniform vec3 u_shadows;
uniform vec3 u_midtones;
uniform vec3 u_highlights;
void main() {
  vec4 c = texture(u_input, v_uv);
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  float sm = clamp(1.0 - lum * 2.0, 0.0, 1.0);
  float hm = clamp(lum * 2.0 - 1.0, 0.0, 1.0);
  float mm = 1.0 - sm - hm;
  c.rgb += u_shadows * sm / 100.0 + u_midtones * mm / 100.0 + u_highlights * hm / 100.0;
  c.rgb = clamp(c.rgb, 0.0, 1.0);
  fragColor = c;
}`;

const FRAG_VIBRANCE = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_input;
uniform float u_vibrance;
uniform float u_saturation;
void main() {
  vec4 c = texture(u_input, v_uv);
  float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
  c.rgb = mix(vec3(lum), c.rgb, 1.0 + u_saturation / 100.0);
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  float sat = mx - mn;
  c.rgb = mix(vec3(lum), c.rgb, 1.0 + (1.0 - sat) * u_vibrance / 100.0);
  c.rgb = clamp(c.rgb, 0.0, 1.0);
  fragColor = c;
}`;

const FRAG_CURVES = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;
uniform sampler2D u_input;
uniform sampler2D u_lut_r;
uniform sampler2D u_lut_g;
uniform sampler2D u_lut_b;
uniform sampler2D u_lut_c;
float sampleLut(sampler2D lut, float v) {
  return texture(lut, vec2(clamp(v, 0.0, 1.0), 0.5)).r;
}
void main() {
  vec4 c = texture(u_input, v_uv);
  c.r = sampleLut(u_lut_c, c.r);
  c.g = sampleLut(u_lut_c, c.g);
  c.b = sampleLut(u_lut_c, c.b);
  c.r = sampleLut(u_lut_r, c.r);
  c.g = sampleLut(u_lut_g, c.g);
  c.b = sampleLut(u_lut_b, c.b);
  fragColor = c;
}`;

// ---------------------------------------------------------------------------
// AdjustmentRenderer
// ---------------------------------------------------------------------------

export class AdjustmentRenderer {
  private engine: EngineCore | null;
  private programs = new Map<AdjustmentType, WebGLProgram>();
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;
  // Curves LUT textures: composite, r, g, b
  private lutTextures: [WebGLTexture, WebGLTexture, WebGLTexture, WebGLTexture] | null = null;

  constructor(engine?: EngineCore) {
    this.engine = engine ?? null;
    if (engine) {
      const { gl } = engine;
      const positions = new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]);
      this.vao = gl.createVertexArray()!;
      this.vbo = gl.createBuffer()!;
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
    }
  }

  getAvailableTypes(): AdjustmentType[] {
    return [...AVAILABLE_TYPES];
  }

  applyGpu(
    inputFbo: FBO,
    outputFbo: FBO,
    type: AdjustmentType,
    params: Record<string, unknown>,
  ): void {
    if (!this.engine || !this.vao) return;
    const { gl } = this.engine;

    const prog = this._getProgram(type);
    gl.useProgram(prog);

    gl.bindFramebuffer(gl.FRAMEBUFFER, outputFbo.framebuffer);
    gl.viewport(0, 0, outputFbo.width, outputFbo.height);
    gl.disable(gl.BLEND);

    // Bind input texture to unit 0
    gl.uniform1i(gl.getUniformLocation(prog, 'u_input'), 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputFbo.texture);

    // Set type-specific uniforms
    if (type === 'levels') {
      const p = params as unknown as LevelsParams;
      gl.uniform1f(gl.getUniformLocation(prog, 'u_blackPoint'), p.blackPoint / 255);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_whitePoint'), p.whitePoint / 255);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_gamma'), Math.max(0.01, p.gamma));
    } else if (type === 'hue_sat') {
      const p = params as unknown as HueSatParams;
      gl.uniform1f(gl.getUniformLocation(prog, 'u_hue'), p.hue);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_saturation'), p.saturation);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_lightness'), p.lightness);
    } else if (type === 'brightness_contrast') {
      const p = params as unknown as BrightnessContrastParams;
      gl.uniform1f(gl.getUniformLocation(prog, 'u_brightness'), p.brightness);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_contrast'), p.contrast);
    } else if (type === 'color_balance') {
      const p = params as unknown as ColorBalanceParams;
      gl.uniform3fv(gl.getUniformLocation(prog, 'u_shadows'), p.shadows);
      gl.uniform3fv(gl.getUniformLocation(prog, 'u_midtones'), p.midtones);
      gl.uniform3fv(gl.getUniformLocation(prog, 'u_highlights'), p.highlights);
    } else if (type === 'vibrance') {
      const p = params as unknown as VibranceParams;
      gl.uniform1f(gl.getUniformLocation(prog, 'u_vibrance'), p.vibrance);
      gl.uniform1f(gl.getUniformLocation(prog, 'u_saturation'), p.saturation);
    } else if (type === 'curves') {
      const p = params as unknown as CurvesParams;
      const [tc, tr, tg, tb] = this._getLutTextures(p);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_lut_c'), 1);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, tc);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_lut_r'), 2);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, tr);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_lut_g'), 3);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, tg);
      gl.uniform1i(gl.getUniformLocation(prog, 'u_lut_b'), 4);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, tb);
    }

    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private _getProgram(type: AdjustmentType): WebGLProgram {
    const cached = this.programs.get(type);
    if (cached) return cached;
    const frags: Record<AdjustmentType, string> = {
      levels: FRAG_LEVELS,
      hue_sat: FRAG_HUE_SAT,
      brightness_contrast: FRAG_BRIGHTNESS_CONTRAST,
      color_balance: FRAG_COLOR_BALANCE,
      vibrance: FRAG_VIBRANCE,
      curves: FRAG_CURVES,
    };
    const prog = this.engine!.createProgram(ADJ_VERT, frags[type]);
    this.programs.set(type, prog);
    return prog;
  }

  private _getLutTextures(
    p: CurvesParams,
  ): [WebGLTexture, WebGLTexture, WebGLTexture, WebGLTexture] {
    if (!this.lutTextures) {
      const { gl } = this.engine!;
      this.lutTextures = [
        this._makeLutTex(gl),
        this._makeLutTex(gl),
        this._makeLutTex(gl),
        this._makeLutTex(gl),
      ];
    }
    const { gl } = this.engine!;
    const channels: CurvePoint[][] = [p.composite, p.r, p.g, p.b];
    for (let i = 0; i < 4; i++) {
      const lut = interpolateCurveLUT(channels[i]);
      gl.bindTexture(gl.TEXTURE_2D, this.lutTextures[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 1, 0, gl.RED, gl.UNSIGNED_BYTE, lut);
    }
    return this.lutTextures;
  }

  private _makeLutTex(gl: WebGL2RenderingContext): WebGLTexture {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  destroy(): void {
    if (!this.engine) return;
    const { gl } = this.engine;
    for (const prog of this.programs.values()) gl.deleteProgram(prog);
    this.programs.clear();
    if (this.lutTextures) {
      for (const t of this.lutTextures) gl.deleteTexture(t);
      this.lutTextures = null;
    }
    if (this.vao) { gl.deleteVertexArray(this.vao); this.vao = null; }
    if (this.vbo) { gl.deleteBuffer(this.vbo); this.vbo = null; }
  }
}
