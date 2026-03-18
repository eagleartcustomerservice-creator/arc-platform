export const CLARITY_FRAG = `#version 300 es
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

  // Large-radius unsharp mask for local contrast (clarity)
  // Sample a 5x5 kernel approximating a wide gaussian
  vec2 texel = 1.0 / u_resolution;
  float radius = 8.0; // pixels

  vec3 blur = vec3(0.0);
  float total = 0.0;

  for (float x = -2.0; x <= 2.0; x += 1.0) {
    for (float y = -2.0; y <= 2.0; y += 1.0) {
      float w = exp(-(x*x + y*y) / 4.5);
      blur += texture(u_texture, v_texCoord + vec2(x, y) * texel * radius).rgb * w;
      total += w;
    }
  }
  blur /= total;

  // Unsharp mask: original + amount * (original - blur)
  vec3 detail = color.rgb - blur;
  vec3 result = color.rgb + detail * u_amount * 2.0;
  result = clamp(result, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
