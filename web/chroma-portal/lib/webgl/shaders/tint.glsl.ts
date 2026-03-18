/** Tint shader — blends a solid color overlay with the image */

export const TINT_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

uniform vec3 u_tintColor;   // RGB tint color (0-1 each)
uniform float u_strength;   // 0.0 to 1.0 (blend factor)
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  // Preserve luminance while shifting color
  float lum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 tinted = u_tintColor * lum;

  // Blend between original and tinted based on strength
  vec3 result = mix(color.rgb, tinted, u_strength);

  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
