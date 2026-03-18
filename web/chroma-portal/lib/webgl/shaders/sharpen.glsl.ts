export const SHARPEN_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_amount; // 0.0 to 2.0
uniform float u_radius; // pixels (0.1-5.0)
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  vec2 texel = 1.0 / u_resolution;

  // Gaussian blur at the specified radius
  vec3 blur = vec3(0.0);
  float total = 0.0;
  float sigma = max(u_radius, 0.5);

  for (float x = -3.0; x <= 3.0; x += 1.0) {
    for (float y = -3.0; y <= 3.0; y += 1.0) {
      float w = exp(-(x*x + y*y) / (2.0 * sigma * sigma));
      blur += texture(u_texture, v_texCoord + vec2(x, y) * texel * u_radius).rgb * w;
      total += w;
    }
  }
  blur /= total;

  // Unsharp mask: original + amount * (original - blur)
  vec3 result = color.rgb + u_amount * (color.rgb - blur);
  result = clamp(result, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
