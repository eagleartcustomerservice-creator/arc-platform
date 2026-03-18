/** Film grain shader — adds photographic grain noise */

export const GRAIN_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

uniform float u_amount;    // 0.0 to 1.0 (grain intensity)
uniform float u_size;      // 1.0 to 5.0 (grain particle size)
uniform float u_roughness; // 0.0 to 1.0 (0 = smooth/gaussian, 1 = harsh/salt-pepper)
uniform float u_seed;      // random seed per frame for animation
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

// Hash function for pseudo-random noise
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Value noise with interpolation
float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  vec2 u = f * f * (3.0 - 2.0 * f); // smoothstep interpolation
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  // Scale coordinates by grain size (smaller size = more pixels per grain)
  vec2 grainCoord = v_texCoord * (512.0 / max(1.0, u_size)) + vec2(u_seed);

  // Generate noise
  float noise = valueNoise(grainCoord);

  // Roughness controls the distribution shape
  // Low roughness = gaussian-like (smooth), high roughness = uniform/harsh
  float grain = mix(
    (noise - 0.5) * 2.0,                          // smooth gaussian-like
    sign(noise - 0.5) * pow(abs(noise - 0.5) * 2.0, 0.5), // harsh
    u_roughness
  );

  // Luminance-dependent grain (more visible in midtones, less in pure black/white)
  float lum = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  float lumWeight = 1.0 - abs(lum - 0.5) * 1.5;
  lumWeight = max(0.2, lumWeight); // keep some grain even in extremes

  // Apply grain
  vec3 result = color.rgb + grain * u_amount * 0.3 * lumWeight;

  result = clamp(result, 0.0, 1.0);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
