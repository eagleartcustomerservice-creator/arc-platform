export const TEXTURE_FRAG = `#version 300 es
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
  float radius = 1.5;

  // Extract luminance
  float luma = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));

  // 3x3 Gaussian blur on luminance (sigma ~1)
  float blurredLuma = 0.0;
  float total = 0.0;
  for (float x = -1.0; x <= 1.0; x += 1.0) {
    for (float y = -1.0; y <= 1.0; y += 1.0) {
      float w = exp(-(x * x + y * y) / 2.0);
      vec3 s = texture(u_texture, v_texCoord + vec2(x, y) * texel * radius).rgb;
      blurredLuma += dot(s, vec3(0.2126, 0.7152, 0.0722)) * w;
      total += w;
    }
  }
  blurredLuma /= total;

  // Sobel gradient magnitude for edge detection
  float tl = dot(texture(u_texture, v_texCoord + vec2(-1.0, -1.0) * texel).rgb, vec3(0.2126, 0.7152, 0.0722));
  float tc = dot(texture(u_texture, v_texCoord + vec2( 0.0, -1.0) * texel).rgb, vec3(0.2126, 0.7152, 0.0722));
  float tr = dot(texture(u_texture, v_texCoord + vec2( 1.0, -1.0) * texel).rgb, vec3(0.2126, 0.7152, 0.0722));
  float ml = dot(texture(u_texture, v_texCoord + vec2(-1.0,  0.0) * texel).rgb, vec3(0.2126, 0.7152, 0.0722));
  float mr = dot(texture(u_texture, v_texCoord + vec2( 1.0,  0.0) * texel).rgb, vec3(0.2126, 0.7152, 0.0722));
  float bl = dot(texture(u_texture, v_texCoord + vec2(-1.0,  1.0) * texel).rgb, vec3(0.2126, 0.7152, 0.0722));
  float bc = dot(texture(u_texture, v_texCoord + vec2( 0.0,  1.0) * texel).rgb, vec3(0.2126, 0.7152, 0.0722));
  float br = dot(texture(u_texture, v_texCoord + vec2( 1.0,  1.0) * texel).rgb, vec3(0.2126, 0.7152, 0.0722));

  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
  float gradMag = sqrt(gx * gx + gy * gy);

  // Edge-aware mask: suppress enhancement on edges
  float edgeMask = 1.0 - smoothstep(0.02, 0.15, gradMag);

  // Fine detail enhancement on luminance, masked by edges
  float detail = luma - blurredLuma;
  float adjustedLuma = luma + u_amount * 2.0 * detail * edgeMask;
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
