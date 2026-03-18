/** Color Channels shader — per-channel RGB multipliers with preserve luminance option */

export const COLOR_CHANNELS_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

uniform float u_red;          // multiplier 0.0 to 2.0 (default 1.0)
uniform float u_green;        // multiplier 0.0 to 2.0 (default 1.0)
uniform float u_blue;         // multiplier 0.0 to 2.0 (default 1.0)
uniform float u_preserveLum;  // 0.0 = off, 1.0 = preserve luminance
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  // Apply per-channel multipliers
  vec3 adjusted = color.rgb * vec3(u_red, u_green, u_blue);

  // Optionally preserve original luminance (BT.709)
  if (u_preserveLum > 0.5) {
    float origLum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
    float newLum = dot(adjusted, vec3(0.2126, 0.7152, 0.0722));
    if (newLum > 0.001) {
      adjusted *= origLum / newLum;
    }
  }

  vec3 result = clamp(adjusted, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
