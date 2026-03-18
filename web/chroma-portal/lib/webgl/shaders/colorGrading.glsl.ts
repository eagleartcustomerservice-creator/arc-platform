/** Color grading shader — lift/gamma/gain per tonal zone */

export const COLOR_GRADING_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

// Lift (shadows), Gamma (midtones), Gain (highlights) — each RGB offset
uniform vec3 u_lift;   // additive offset applied strongest in shadows
uniform vec3 u_gamma;  // multiplicative mid-curve applied strongest in midtones
uniform vec3 u_gain;   // tone-compression applied strongest in highlights
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  vec3 c = color.rgb;

  // Compute luminance for zone weighting
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));

  // Tonal zone weights (smooth blending between zones)
  float shadowW = 1.0 - smoothstep(0.0, 0.5, lum);
  float midW = 1.0 - abs(lum - 0.5) * 2.0;
  midW = max(0.0, midW);
  float highW = smoothstep(0.5, 1.0, lum);

  // Apply lift (additive in shadows)
  c += u_lift * shadowW;

  // Apply gamma (power curve in midtones)
  // gamma offset maps to a power: positive = brighter, negative = darker
  vec3 gammaPow = vec3(1.0) / max(vec3(0.01), vec3(1.0) + u_gamma * midW);
  c = pow(max(c, vec3(0.0)), gammaPow);

  // Apply gain — tone compression model for highlights
  // Negative gain compresses highlights toward midtones (0.5):
  //   - whites come down, blacks come up, tonal range narrows around midpoint
  //   - preserves color relationships and increases apparent saturation
  // Positive gain expands highlights outward from midtones
  for (int i = 0; i < 3; i++) {
    float g = u_gain[i];
    float w = highW;

    if (g < 0.0) {
      // Negative: compress toward midtone anchor (0.5)
      // Strength ramps with highW so only highlights are affected
      float compress = -g * w;  // 0..1 compression amount
      // Mix channel toward the midtone anchor
      c[i] = mix(c[i], 0.5, compress);
    } else {
      // Positive: expand away from midpoint (push highlights brighter)
      // Use a soft power curve so bright values lift without hard clipping
      float expand = g * w;
      c[i] = c[i] + (1.0 - c[i]) * expand * c[i];
    }
  }

  c = clamp(c, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    c = mix(color.rgb, c, m);
  }
  fragColor = vec4(c, color.a);
}
`;
