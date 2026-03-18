/** Vibrance shader — selectively boosts saturation of low-saturation pixels */

export const VIBRANCE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform float u_amount; // -1.0 to 1.0
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  // BT.709 luminance
  float lum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  // Approximate saturation as max channel deviation from luminance
  float mx = max(color.r, max(color.g, color.b));
  float mn = min(color.r, min(color.g, color.b));
  float sat = (mx - mn);
  // Vibrance: boost low-saturation pixels more, leave already-saturated pixels alone
  float boost = u_amount * (1.0 - sat);
  vec3 gray = vec3(lum);
  vec3 rgb = mix(gray, color.rgb, 1.0 + boost);
  rgb = clamp(rgb, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    rgb = mix(color.rgb, rgb, m);
  }
  fragColor = vec4(rgb, color.a);
}
`;
