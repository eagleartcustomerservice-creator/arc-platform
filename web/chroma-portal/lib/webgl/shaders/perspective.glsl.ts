export const PERSPECTIVE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform mat3 u_homography; // 3x3 homography matrix

void main() {
  vec3 uv = u_homography * vec3(v_texCoord, 1.0);
  vec2 transformedUV = uv.xy / uv.z;

  if (transformedUV.x < 0.0 || transformedUV.x > 1.0 || transformedUV.y < 0.0 || transformedUV.y > 1.0) {
    fragColor = vec4(0.0, 0.0, 0.0, 0.0);
  } else {
    fragColor = texture(u_texture, transformedUV);
  }
}
`;
