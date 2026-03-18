/**
 * Brilliance shader — selectively lifts shadows and midtones while
 * preserving highlights, boosting perceived dynamic range and color
 * richness without blowing out bright areas.
 *
 * Positive values: brighten dark/mid regions, increase local contrast
 * Negative values: flatten dynamic range, pull darks/mids down
 */

export const BRILLIANCE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform float u_amount; // -1.0 to 1.0
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  float lum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));

  // Weight: strongest lift in shadows/midtones, tapers off in highlights.
  // (1 - lum)^2 gives a smooth rolloff that protects bright areas.
  float weight = (1.0 - lum) * (1.0 - lum);

  // Apply brightness shift proportional to weight
  float lift = u_amount * weight * 0.5;
  vec3 rgb = color.rgb + lift;

  // Boost saturation slightly in lifted regions to maintain color richness
  float satBoost = u_amount * weight * 0.15;
  float newLum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = mix(vec3(newLum), rgb, 1.0 + satBoost);

  rgb = clamp(rgb, 0.0, 1.0);

  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    rgb = mix(color.rgb, rgb, m);
  }
  fragColor = vec4(rgb, color.a);
}
`;
