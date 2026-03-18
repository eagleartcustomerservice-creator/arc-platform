/**
 * Mask overlay pro shader — composites a colored mask view with optional
 * edge outlines on top of the current image.
 *
 * Supports three view modes via u_mode:
 *   0 = final (composite add−sub result)
 *   1 = add-only (brush strokes only)
 *   2 = sub-only (eraser strokes only)
 *
 * Edge detection uses a cheap 4-neighbor gradient magnitude on the active
 * mask channel, thresholded to produce crisp contour lines.
 */

export const MASK_OVERLAY_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_texCoord;
out vec4 outColor;

uniform sampler2D u_texture;    // base image
uniform sampler2D u_maskFinal;  // composite mask (add - sub, clamped)
uniform sampler2D u_maskAdd;    // brush-only accumulation
uniform sampler2D u_maskSub;    // eraser-only accumulation

uniform float u_opacity;        // overlay intensity 0..1
uniform int u_mode;             // 0=final, 1=add, 2=sub
uniform int u_edge;             // 0=off, 1=on
uniform vec3 u_color;           // overlay tint (default red)
uniform vec2 u_maskTexel;       // 1.0/width, 1.0/height

float sampleMask(vec2 uv) {
  if (u_mode == 1) return texture(u_maskAdd, uv).r;
  if (u_mode == 2) return texture(u_maskSub, uv).r;
  return texture(u_maskFinal, uv).r;
}

float edgeStrength(vec2 uv) {
  float r = sampleMask(uv + vec2(u_maskTexel.x, 0.0));
  float l = sampleMask(uv - vec2(u_maskTexel.x, 0.0));
  float u = sampleMask(uv + vec2(0.0, u_maskTexel.y));
  float d = sampleMask(uv - vec2(0.0, u_maskTexel.y));
  return clamp(abs(r - l) + abs(u - d), 0.0, 1.0);
}

void main() {
  vec4 base = texture(u_texture, v_texCoord);

  float m = sampleMask(v_texCoord);
  float a = clamp(m * u_opacity, 0.0, 1.0);

  // Color overlay
  vec3 over = mix(base.rgb, u_color, a);

  // Edge outline
  if (u_edge == 1) {
    float e = edgeStrength(v_texCoord);
    float outline = step(0.15, e);
    over = mix(over, vec3(1.0), outline);
  }

  outColor = vec4(over, base.a);
}
`;

/**
 * Lightweight single-mask overlay used for the "Show All Masks" mode.
 * Composites one mask with a given color + edge detection over the base.
 * Called iteratively per layer (capped at 12).
 */
export const MASK_SINGLE_OVERLAY_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_texCoord;
out vec4 outColor;

uniform sampler2D u_texture;    // base (or previous composite)
uniform sampler2D u_mask;       // single R8 mask
uniform float u_opacity;        // overlay intensity
uniform int u_edge;             // 0=off, 1=on
uniform vec3 u_color;           // per-layer tint
uniform vec2 u_maskTexel;       // 1.0/width, 1.0/height

float edgeStrength(vec2 uv) {
  float r = texture(u_mask, uv + vec2(u_maskTexel.x, 0.0)).r;
  float l = texture(u_mask, uv - vec2(u_maskTexel.x, 0.0)).r;
  float u = texture(u_mask, uv + vec2(0.0, u_maskTexel.y)).r;
  float d = texture(u_mask, uv - vec2(0.0, u_maskTexel.y)).r;
  return clamp(abs(r - l) + abs(u - d), 0.0, 1.0);
}

void main() {
  vec4 base = texture(u_texture, v_texCoord);
  float m = texture(u_mask, v_texCoord).r;
  float a = clamp(m * u_opacity, 0.0, 1.0);

  vec3 over = mix(base.rgb, u_color, a);

  if (u_edge == 1) {
    float e = edgeStrength(v_texCoord);
    float outline = step(0.15, e);
    over = mix(over, vec3(1.0), outline);
  }

  outColor = vec4(over, base.a);
}
`;
