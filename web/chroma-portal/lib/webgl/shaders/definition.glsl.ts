export const DEFINITION_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_amount; // -1.0 to 1.0
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  vec2 texel = 1.0 / u_resolution;
  float radius = 4.0;

  // Extract luminance
  float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));

  // 5x5 Gaussian blur on luminance (sigma ~2)
  float blurredLuma = 0.0;
  float total = 0.0;
  for (float x = -2.0; x <= 2.0; x += 1.0) {
    for (float y = -2.0; y <= 2.0; y += 1.0) {
      float w = exp(-(x * x + y * y) / 8.0);
      vec3 s = texture(u_texture, v_texCoord + vec2(x, y) * texel * radius).rgb;
      blurredLuma += dot(s, vec3(0.2126, 0.7152, 0.0722)) * w;
      total += w;
    }
  }
  blurredLuma /= total;

  // Mid-frequency detail enhancement on luminance
  float adjustedLuma = luma + u_amount * 1.5 * (luma - blurredLuma);
  adjustedLuma = clamp(adjustedLuma, 0.0, 1.0);

  // Reconstruct RGB preserving chroma via ratio
  vec3 result = color.rgb * (adjustedLuma / max(luma, 0.001));
  result = clamp(result, 0.0, 1.0);

  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
