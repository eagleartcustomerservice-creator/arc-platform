export const EXPOSURE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform float u_ev; // exposure value in stops (-4 to +4)

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  float gain = pow(2.0, u_ev);
  fragColor = vec4(color.rgb * gain, color.a);
}
`;
