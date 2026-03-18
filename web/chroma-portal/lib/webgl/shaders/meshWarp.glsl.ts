export const MESH_WARP_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform sampler2D u_warpMap; // 2-channel displacement map (R=dx, G=dy)
uniform float u_strength;    // warp strength multiplier

void main() {
  vec2 displacement = texture(u_warpMap, v_texCoord).rg;
  // Map from [0,1] to [-0.5, 0.5] range
  displacement = (displacement - 0.5) * u_strength;
  vec2 uv = v_texCoord + displacement;

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0);
  } else {
    fragColor = texture(u_texture, uv);
  }
}
`;
