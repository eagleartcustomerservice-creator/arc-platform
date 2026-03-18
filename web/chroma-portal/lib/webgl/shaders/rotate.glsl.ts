export const ROTATE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform float u_degrees;
uniform vec2 u_resolution;

void main() {
  float angle = radians(u_degrees);
  float cosA = cos(angle);
  float sinA = sin(angle);

  // Aspect ratio correction: rotate in pixel space, not UV space
  float aspect = u_resolution.x / u_resolution.y;

  vec2 center = vec2(0.5);
  vec2 uv = v_texCoord - center;

  // Scale to square (pixel-proportional) space
  uv.x *= aspect;

  // Rotate
  vec2 rotated = vec2(
    uv.x * cosA - uv.y * sinA,
    uv.x * sinA + uv.y * cosA
  );

  // Scale back to UV space
  rotated.x /= aspect;
  rotated += center;

  if (rotated.x < 0.0 || rotated.x > 1.0 || rotated.y < 0.0 || rotated.y > 1.0) {
    fragColor = vec4(0.0, 0.0, 0.0, 0.0);
  } else {
    fragColor = texture(u_texture, rotated);
  }
}
`;
