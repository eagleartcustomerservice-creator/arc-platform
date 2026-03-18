/** Dehaze shader — removes atmospheric haze using dark channel prior
 *  Adapted from He et al. "Single Image Haze Removal Using Dark Channel Prior"
 *  Simplified for real-time GPU use: local min filter approximated per-pixel.
 */

export const DEHAZE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec2 u_resolution;

uniform float u_amount;       // 0.0 to 1.0 (dehaze strength)
uniform float u_airlight;     // 0.0 to 1.0 (atmospheric light estimate, auto or manual)
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  vec3 rgb = color.rgb;

  // Estimate dark channel (minimum of R,G,B in a local patch)
  // For real-time: use per-pixel dark channel + small cross-sampling
  vec2 texel = 1.0 / u_resolution;
  float darkMin = min(min(rgb.r, rgb.g), rgb.b);

  // Sample 4 neighbors to approximate local min filter
  for (int dx = -1; dx <= 1; dx += 2) {
    for (int dy = -1; dy <= 1; dy += 2) {
      vec3 neighbor = texture(u_texture, v_texCoord + vec2(float(dx), float(dy)) * texel * 2.0).rgb;
      darkMin = min(darkMin, min(min(neighbor.r, neighbor.g), neighbor.b));
    }
  }

  // Atmospheric light (use provided or estimate as bright region)
  float A = max(0.1, u_airlight);

  // Transmission estimate: t = 1 - amount * (dark_channel / A)
  float t = 1.0 - u_amount * (darkMin / A);
  t = max(t, 0.1); // prevent division by zero / over-darkening

  // Recover scene radiance: J = (I - A) / t + A
  vec3 dehazed = (rgb - A) / t + A;

  vec3 result = clamp(dehazed, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
