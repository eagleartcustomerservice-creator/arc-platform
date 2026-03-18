/**
 * Curves shader — exact 16-bit LUT sampling via 256×256 RGBA8 textures.
 *
 * Three LUT textures (one per channel: R, G, B).
 * Each is a 256×256 RGBA8 texture with hi/lo byte packing:
 *   R channel = (lutValue >> 8) & 0xFF  (high byte)
 *   G channel = lutValue & 0xFF         (low byte)
 *
 * Shader reconstructs: uint16 = R*256 + G, then normalizes to [0,1].
 * This matches the server-side 65536-entry Uint16Array LUT exactly.
 */
export const CURVES_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform sampler2D u_lutR;  // 256x256 RGBA8 LUT for red channel
uniform sampler2D u_lutG;  // 256x256 RGBA8 LUT for green channel
uniform sampler2D u_lutB;  // 256x256 RGBA8 LUT for blue channel

// Sample a 16-bit LUT packed as 256x256 RGBA8 (hi/lo bytes in R/G).
// Input: x01 in [0,1] representing a normalized color value.
// Output: LUT-mapped value in [0,1].
float lutSample16(sampler2D lut, float x01) {
  // Map [0,1] to [0..65535] integer index
  float idx = clamp(x01, 0.0, 1.0) * 65535.0;
  float i = floor(idx + 0.5); // nearest input code

  // Map linear index i to 2D texel coordinates in 256x256 grid
  float u = mod(i, 256.0);
  float v = floor(i / 256.0);

  // Texel-center addressing: (pixel + 0.5) / dimension
  vec2 uv = (vec2(u, v) + 0.5) / 256.0;
  vec4 sample = texture(lut, uv);

  // Decode hi/lo bytes from normalized [0,1] → [0,255]
  float hi = floor(sample.r * 255.0 + 0.5);
  float lo = floor(sample.g * 255.0 + 0.5);

  // Reconstruct 16-bit value and normalize
  float val16 = hi * 256.0 + lo; // 0..65535
  return val16 / 65535.0;
}

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  // Apply per-channel curves via LUT lookup
  float r = lutSample16(u_lutR, color.r);
  float g = lutSample16(u_lutG, color.g);
  float b = lutSample16(u_lutB, color.b);

  fragColor = vec4(r, g, b, color.a);
}
`;
