/**
 * Layer Compositor Fragment Shader
 *
 * Composites an adjustment layer over a base image using:
 * - Blend mode (normal, multiply, screen, overlay)
 * - Layer mask (grayscale, white=visible)
 * - Layer opacity
 */
export const LAYER_COMPOSITOR_FRAG = `#version 300 es
precision highp float;

uniform sampler2D u_base;
uniform sampler2D u_layer;
uniform sampler2D u_mask;
uniform float u_opacity;
uniform int u_blendMode;   // 0=normal, 1=multiply, 2=screen, 3=overlay
uniform int u_hasMask;     // 0=no mask (full white), 1=has mask

out vec4 fragColor;

vec3 blendNormal(vec3 b, vec3 l)   { return l; }
vec3 blendMultiply(vec3 b, vec3 l) { return b * l; }
vec3 blendScreen(vec3 b, vec3 l)   { return 1.0 - (1.0 - b) * (1.0 - l); }
vec3 blendOverlay(vec3 b, vec3 l) {
  return mix(
    2.0 * b * l,
    1.0 - 2.0 * (1.0 - b) * (1.0 - l),
    step(0.5, b)
  );
}

void main() {
  vec2 uv = gl_FragCoord.xy / vec2(textureSize(u_base, 0));

  vec3 base  = texture(u_base, uv).rgb;
  vec3 layer = texture(u_layer, uv).rgb;

  // Blend
  vec3 blended;
  if (u_blendMode == 1)      blended = blendMultiply(base, layer);
  else if (u_blendMode == 2) blended = blendScreen(base, layer);
  else if (u_blendMode == 3) blended = blendOverlay(base, layer);
  else                       blended = blendNormal(base, layer);

  // Mask alpha (default white = fully visible)
  float maskAlpha = u_hasMask == 1 ? texture(u_mask, uv).r : 1.0;

  // Final composite: mix base toward blended by mask * opacity
  vec3 result = mix(base, blended, maskAlpha * u_opacity);
  fragColor = vec4(result, 1.0);
}
`;

/**
 * Universal Delta Viewer — compares base vs after (layer-applied) textures.
 *
 * Supports four visualization modes:
 *   0 = absolute delta: abs(after - base) * gain — "where changed"
 *   1 = signed delta: (after - base) * gain + 0.5 — "direction of change"
 *   2 = luma delta: luminance difference only
 *   3 = chroma delta: chroma magnitude difference only (RGB approx)
 *
 * This shader is op-agnostic: it works with any layer op (exposure, curves,
 * HSL, grading, etc.) because it only compares the before/after pixel values.
 *
 * The apply pass (producing afterTex) is handled by the standard compositor.
 */
export const DELTA_VIEW_FRAG = `#version 300 es
precision highp float;

in vec2 v_texCoord;
out vec4 outColor;

uniform sampler2D u_base;      // original base before layer(s)
uniform sampler2D u_after;     // result after layer(s) applied
uniform float u_gain;          // visualization amplification (default 2.0)
uniform int u_mode;            // 0=abs, 1=signed, 2=luma, 3=chroma

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  vec3 b = texture(u_base, v_texCoord).rgb;
  vec3 a = texture(u_after, v_texCoord).rgb;
  vec3 d = a - b;

  vec3 outRgb;

  if (u_mode == 1) {
    // Signed delta: 0.5 = no change, >0.5 = brighter, <0.5 = darker
    outRgb = clamp(d * u_gain + 0.5, 0.0, 1.0);
  } else if (u_mode == 2) {
    // Luma delta: absolute luminance difference
    float dl = luma(a) - luma(b);
    float v = clamp(abs(dl) * u_gain, 0.0, 1.0);
    // Tint green for positive, red for negative
    outRgb = dl >= 0.0 ? vec3(0.0, v, 0.0) : vec3(v, 0.0, 0.0);
  } else if (u_mode == 3) {
    // Chroma delta: difference in chroma magnitude (distance from neutral axis)
    float cb = length(b - vec3(luma(b)));
    float ca = length(a - vec3(luma(a)));
    float dc = ca - cb;
    float v = clamp(abs(dc) * u_gain, 0.0, 1.0);
    // Tint cyan for more saturated, magenta for less
    outRgb = dc >= 0.0 ? vec3(0.0, v, v) : vec3(v, 0.0, v);
  } else {
    // Absolute delta: grayscale magnitude of change
    outRgb = clamp(abs(d) * u_gain, 0.0, 1.0);
  }

  outColor = vec4(outRgb, 1.0);
}
`;
