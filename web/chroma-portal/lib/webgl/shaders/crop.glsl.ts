export const CROP_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec4 u_cropRect; // x, y, w, h in normalized coords

void main() {
  // Remap UV to crop region
  vec2 uv = u_cropRect.xy + v_texCoord * u_cropRect.zw;
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    fragColor = vec4(0.0, 0.0, 0.0, 0.0);
  } else {
    fragColor = texture(u_texture, uv);
  }
}
`;
