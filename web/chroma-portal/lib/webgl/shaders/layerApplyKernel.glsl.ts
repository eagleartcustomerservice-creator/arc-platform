/**
 * Layer Apply Kernel v1 — single-pass per-layer adjustment shader.
 *
 * Applies a compact op stack (exposure → curves → HSL 3D LUT) to the base
 * texture, then composites the result over base using mask and opacity —
 * all in one fragment shader invocation.
 *
 * This replaces the expensive per-layer `execute()` call (which ran the entire
 * base pipeline) with a dedicated kernel that only processes the 3 supported
 * layer op types, using deterministic LUT formats.
 *
 * Supported ops (in fixed order):
 *   1. exposure_v1: multiply by exp2(ev)
 *   2. curves_v1: 4096×1 RGBA16F packed LUT (R,G,B per-channel, LINEAR sampled)
 *   3. hsl_lut_v1: 2D packed RGBA8 (N*N × N), manual trilinear sampling
 *
 * HSL LUT 2D packing layout:
 *   width = N*N, height = N
 *   x = rIndex + gIndex*N
 *   y = bIndex
 *
 * Pipeline: base → exposure → curves LUT → HSL 3D LUT → mix(base, result, mask*opacity)
 *
 * Delta viewer reuses the same kernel: run into afterTex, then delta shader compares.
 *
 * Kernel version: kernel.v1.layer_apply.v2
 */
export const LAYER_APPLY_KERNEL_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 v_texCoord;
out vec4 outColor;

uniform sampler2D u_texture;   // base image (pipeline inputTexture)
uniform sampler2D u_mask;      // final mask (R channel)
uniform float u_opacity;       // layer opacity 0..1

// ── Stage 1: Exposure ────────────────────────────────────────
uniform int u_enableExposure;
uniform float u_exposureEV;

// ── Stage 2: Curves LUT (4096×1 RGBA16F) ────────────────────
uniform int u_enableCurves;
uniform sampler2D u_curvesLut;

// ── Stage 3: HSL 3D LUT packed as 2D RGBA8 ──────────────────
uniform int u_enableHsl;
uniform sampler2D u_hslLut2D;
uniform int u_hslSize;         // e.g. 33
uniform vec2 u_hslInvDims;     // (1/(N*N), 1/N) precomputed

// ── Exposure ─────────────────────────────────────────────────

vec3 applyExposure(vec3 rgb, float ev) {
  return rgb * exp2(ev);
}

// ── Curves LUT v1 sampling ───────────────────────────────────
// 4096×1 texture, LINEAR filtered, CLAMP_TO_EDGE.
// R=curveR(x), G=curveG(x), B=curveB(x).

vec3 applyCurves(vec3 rgb) {
  float r = texture(u_curvesLut, vec2(clamp(rgb.r, 0.0, 1.0), 0.5)).r;
  float g = texture(u_curvesLut, vec2(clamp(rgb.g, 0.0, 1.0), 0.5)).g;
  float b = texture(u_curvesLut, vec2(clamp(rgb.b, 0.0, 1.0), 0.5)).b;
  return vec3(r, g, b);
}

// ── HSL 3D LUT (2D packed, manual trilinear) ─────────────────

vec3 lutFetch(int ri, int gi, int bi) {
  int N = u_hslSize;
  int x = ri + gi * N;
  int y = bi;
  float fx = (float(x) + 0.5) * u_hslInvDims.x;
  float fy = (float(y) + 0.5) * u_hslInvDims.y;
  return texture(u_hslLut2D, vec2(fx, fy)).rgb;
}

vec3 applyHslLut(vec3 rgb) {
  int N = u_hslSize;
  float n1 = float(N - 1);

  float rx = clamp(rgb.r, 0.0, 1.0) * n1;
  float gx = clamp(rgb.g, 0.0, 1.0) * n1;
  float bx = clamp(rgb.b, 0.0, 1.0) * n1;

  int r0 = int(floor(rx));
  int g0 = int(floor(gx));
  int b0 = int(floor(bx));

  int r1 = min(r0 + 1, N - 1);
  int g1 = min(g0 + 1, N - 1);
  int b1 = min(b0 + 1, N - 1);

  float fr = rx - float(r0);
  float fg = gx - float(g0);
  float fb = bx - float(b0);

  vec3 c000 = lutFetch(r0, g0, b0);
  vec3 c100 = lutFetch(r1, g0, b0);
  vec3 c010 = lutFetch(r0, g1, b0);
  vec3 c110 = lutFetch(r1, g1, b0);

  vec3 c001 = lutFetch(r0, g0, b1);
  vec3 c101 = lutFetch(r1, g0, b1);
  vec3 c011 = lutFetch(r0, g1, b1);
  vec3 c111 = lutFetch(r1, g1, b1);

  vec3 c00 = mix(c000, c100, fr);
  vec3 c10 = mix(c010, c110, fr);
  vec3 c01 = mix(c001, c101, fr);
  vec3 c11 = mix(c011, c111, fr);

  vec3 c0 = mix(c00, c10, fg);
  vec3 c1 = mix(c01, c11, fg);

  return mix(c0, c1, fb);
}

// ── Main ─────────────────────────────────────────────────────

void main() {
  vec4 base = texture(u_texture, v_texCoord);
  float m = texture(u_mask, v_texCoord).r;
  float a = clamp(m * u_opacity, 0.0, 1.0);

  vec3 x = base.rgb;

  if (u_enableExposure == 1) x = applyExposure(x, u_exposureEV);
  if (u_enableCurves == 1)   x = applyCurves(x);
  if (u_enableHsl == 1)      x = applyHslLut(x);

  vec3 outRgb = mix(base.rgb, x, a);
  outColor = vec4(outRgb, base.a);
}
`;
