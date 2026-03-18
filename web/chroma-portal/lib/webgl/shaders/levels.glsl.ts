export const LEVELS_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform float u_blackPoint; // 0.0-1.0 (mapped from 0-255)
uniform float u_whitePoint; // 0.0-1.0 (mapped from 0-255)
uniform float u_midtone;    // gamma (0.1-10, default 1.0)

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  // Remap input range
  vec3 rgb = (color.rgb - u_blackPoint) / max(u_whitePoint - u_blackPoint, 0.001);
  rgb = clamp(rgb, 0.0, 1.0);
  // Apply midtone gamma
  rgb = pow(rgb, vec3(1.0 / u_midtone));
  fragColor = vec4(rgb, color.a);
}
`;
