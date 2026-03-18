export const DUST_SCRATCHES_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform int u_radius;
uniform float u_threshold;
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 center = texture(u_texture, v_texCoord);
  vec2 texel = 1.0 / u_resolution;
  float r = float(u_radius);

  // 9-point Gaussian-weighted average spanning the full radius
  vec3 s0 = texture(u_texture, v_texCoord + vec2(-r, -r) * texel).rgb;
  vec3 s1 = texture(u_texture, v_texCoord + vec2( 0.0, -r) * texel).rgb;
  vec3 s2 = texture(u_texture, v_texCoord + vec2( r, -r) * texel).rgb;
  vec3 s3 = texture(u_texture, v_texCoord + vec2(-r,  0.0) * texel).rgb;
  vec3 s4 = center.rgb;
  vec3 s5 = texture(u_texture, v_texCoord + vec2( r,  0.0) * texel).rgb;
  vec3 s6 = texture(u_texture, v_texCoord + vec2(-r,  r) * texel).rgb;
  vec3 s7 = texture(u_texture, v_texCoord + vec2( 0.0,  r) * texel).rgb;
  vec3 s8 = texture(u_texture, v_texCoord + vec2( r,  r) * texel).rgb;

  // Gaussian weights: corners=1, edges=2, center=4
  vec3 avg = (s0 + 2.0*s1 + s2 + 2.0*s3 + 4.0*s4 + 2.0*s5 + s6 + 2.0*s7 + s8) / 16.0;

  // Luminance comparison
  float cL = 0.299 * center.r + 0.587 * center.g + 0.114 * center.b;
  float aL = 0.299 * avg.r + 0.587 * avg.g + 0.114 * avg.b;
  float diff = abs(cL - aL);

  // threshold=0 → replace everything (max effect)
  // threshold=1 → replace nothing (no effect)
  vec3 result = diff > u_threshold ? avg : center.rgb;

  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(center.rgb, result, m);
  }

  fragColor = vec4(result, center.a);
}
`;
