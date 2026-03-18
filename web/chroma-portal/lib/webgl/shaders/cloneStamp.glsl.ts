/**
 * Clone stamp shaders — two-pass mask-accumulate + linear-space composite.
 *
 * Pass 1 (CLONE_MASK_FRAGMENT):
 *   Renders dab alpha falloff to a single-channel mask texture using
 *   gl.blendEquation(MAX).  Each pixel stores the peak opacity from
 *   all overlapping dabs — no multi-dab accumulation artifacts.
 *
 * Pass 2 (CLONE_COMPOSITE_FRAGMENT):
 *   Fullscreen-quad pass that reads the frozen snapshot at both source
 *   and destination UVs, linearises both via pow(x, 2.2), blends using
 *   the mask alpha, then re-encodes to sRGB via pow(x, 1/2.2).
 *   Hardware blending is DISABLED — the shader writes the final pixel
 *   value directly, eliminating gamma-space blending artefacts that
 *   darkened and desaturated midtones in the previous approach.
 *
 * CLONE_DAB_FRAGMENT (legacy):
 *   Used by the healing brush scratch-FBO path — samples source color
 *   at an offset and outputs straight alpha for SRC_ALPHA blending.
 */

/* ── Pass 1: mask dab (alpha only) ────────────────────────────────── */

export const CLONE_MASK_FRAGMENT = `#version 300 es
precision highp float;

in vec2 v_dabUV;      // -1..1 from dab center

uniform float u_opacity;
uniform float u_hardness;

out vec4 fragColor;

void main() {
  float dist = length(v_dabUV);
  if (dist > 1.0) discard;

  float inner = u_hardness;
  float t = smoothstep(inner, 1.0, dist);
  float alpha = (1.0 - t) * u_opacity;

  // Write alpha to R channel — accumulated via MAX blend equation
  fragColor = vec4(alpha, 0.0, 0.0, 0.0);
}
`;

/* ── Pass 2: linear-space composite ───────────────────────────────── */

export const CLONE_COMPOSITE_FRAGMENT = `#version 300 es
precision highp float;

in vec2 v_texCoord;

uniform sampler2D u_snapshot;       // frozen source (gamma-encoded RGBA8)
uniform sampler2D u_mask;           // R16F mask (peak dab alpha per pixel)
uniform vec2      u_sourceOffset;   // UV-space offset to clone source

out vec4 fragColor;

void main() {
  float alpha = texture(u_mask, v_texCoord).r;
  if (alpha < 0.002) discard;      // skip untouched pixels

  // Source UV with texel-center snap (avoids bilinear darkening)
  vec2 srcUV = v_texCoord + u_sourceOffset;
  srcUV = clamp(srcUV, vec2(0.0), vec2(1.0));
  vec2 texSize = vec2(textureSize(u_snapshot, 0));
  srcUV = (floor(srcUV * texSize) + 0.5) / texSize;

  vec3 srcGamma = texture(u_snapshot, srcUV).rgb;
  vec3 dstGamma = texture(u_snapshot, v_texCoord).rgb;

  // sRGB → linear
  vec3 srcLin = pow(srcGamma, vec3(2.2));
  vec3 dstLin = pow(dstGamma, vec3(2.2));

  // Blend in linear space — preserves saturation and luminance
  vec3 blended = mix(dstLin, srcLin, alpha);

  // linear → sRGB
  fragColor = vec4(pow(blended, vec3(1.0 / 2.2)), 1.0);
}
`;

/* ── Legacy: color-sampling dab for healing brush scratch path ────── */

export const CLONE_DAB_FRAGMENT = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in vec2 v_dabUV;

uniform sampler2D u_source;
uniform vec2 u_sourceOffset;
uniform float u_opacity;
uniform float u_hardness;

out vec4 fragColor;

void main() {
  float dist = length(v_dabUV);
  if (dist > 1.0) discard;

  float inner = u_hardness;
  float t = smoothstep(inner, 1.0, dist);
  float alpha = (1.0 - t) * u_opacity;

  vec2 sampleUV = v_texCoord + u_sourceOffset;
  sampleUV = clamp(sampleUV, vec2(0.0), vec2(1.0));
  vec2 texSize = vec2(textureSize(u_source, 0));
  sampleUV = (floor(sampleUV * texSize) + 0.5) / texSize;

  vec3 color = texture(u_source, sampleUV).rgb;
  fragColor = vec4(color, alpha);
}
`;
