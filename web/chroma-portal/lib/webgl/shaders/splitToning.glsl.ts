/** Split toning shader — applies different color tints to shadows and highlights */

export const SPLIT_TONING_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

uniform vec3 u_shadowColor;     // RGB color for shadows (0-1)
uniform float u_shadowStrength;  // 0.0 to 1.0
uniform vec3 u_highlightColor;  // RGB color for highlights (0-1)
uniform float u_highlightStrength; // 0.0 to 1.0
uniform float u_balance;         // -1.0 to 1.0 (shifts midpoint between shadow/highlight)
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  float lum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));

  // Balance shifts the crossover point
  float mid = 0.5 + u_balance * 0.5;

  // Shadow weight: strongest in darks, fades at midpoint
  float shadowW = 1.0 - smoothstep(0.0, mid, lum);
  // Highlight weight: strongest in lights, fades at midpoint
  float highlightW = smoothstep(mid, 1.0, lum);

  // Blend tint colors preserving luminance
  vec3 shadowTint = mix(vec3(lum), u_shadowColor * lum, u_shadowStrength);
  vec3 highlightTint = mix(vec3(lum), u_highlightColor * lum, u_highlightStrength);

  // Combine: shadow tint in darks, highlight tint in lights, original in between
  vec3 result = color.rgb;
  result = mix(result, shadowTint, shadowW * u_shadowStrength);
  result = mix(result, highlightTint, highlightW * u_highlightStrength);

  result = clamp(result, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
