export const SATURATION_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform float u_amount; // -1.0 (desaturate) to 1.0 (oversaturate)
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  // BT.709 luminance
  float lum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 gray = vec3(lum);
  vec3 rgb = mix(gray, color.rgb, 1.0 + u_amount);
  rgb = clamp(rgb, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    rgb = mix(color.rgb, rgb, m);
  }
  fragColor = vec4(rgb, color.a);
}
`;
