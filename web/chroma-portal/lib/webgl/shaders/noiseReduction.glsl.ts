export const NOISE_REDUCTION_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_luminance; // 0.0 to 1.0
uniform float u_chroma;    // 0.0 to 1.0
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

// Simplified bilateral filter for noise reduction
void main() {
  vec4 center = texture(u_texture, v_texCoord);
  vec2 texel = 1.0 / u_resolution;

  if (u_luminance < 0.01 && u_chroma < 0.01) {
    fragColor = center;
    return;
  }

  vec3 sum = vec3(0.0);
  float wSum = 0.0;
  float spatialSigma = 2.0;
  float rangeSigma = mix(0.01, 0.15, u_luminance);

  // 5x5 bilateral kernel
  for (float x = -2.0; x <= 2.0; x += 1.0) {
    for (float y = -2.0; y <= 2.0; y += 1.0) {
      vec2 offset = vec2(x, y) * texel;
      vec3 sample_color = texture(u_texture, v_texCoord + offset).rgb;

      float spatialW = exp(-(x*x + y*y) / (2.0 * spatialSigma * spatialSigma));
      float colorDiff = length(sample_color - center.rgb);
      float rangeW = exp(-(colorDiff * colorDiff) / (2.0 * rangeSigma * rangeSigma));

      float w = spatialW * rangeW;
      sum += sample_color * w;
      wSum += w;
    }
  }

  vec3 filtered = sum / max(wSum, 0.001);

  // For chroma NR: convert to YCbCr, filter only chroma, keep luma
  float lumOrig = dot(center.rgb, vec3(0.2126, 0.7152, 0.0722));
  float lumFilt = dot(filtered, vec3(0.2126, 0.7152, 0.0722));

  // Blend luminance NR
  vec3 result = mix(center.rgb, filtered, u_luminance);

  // Additional chroma smoothing
  if (u_chroma > 0.01) {
    float lum = dot(result, vec3(0.2126, 0.7152, 0.0722));
    vec3 chroma = result - lum;
    vec3 chromaFiltered = filtered - lumFilt;
    result = vec3(lum) + mix(chroma, chromaFiltered, u_chroma);
  }

  result = clamp(result, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(center.rgb, result, m);
  }
  fragColor = vec4(result, center.a);
}
`;
