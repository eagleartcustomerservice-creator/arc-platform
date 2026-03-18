export const CONTRAST_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform float u_amount; // -1.0 to 1.0

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  // S-curve contrast centered at 0.5
  float contrast = u_amount * 2.0;
  vec3 rgb = color.rgb;
  if (contrast > 0.0) {
    // Increase contrast via sigmoid-like curve
    rgb = (rgb - 0.5) * (1.0 + contrast) + 0.5;
  } else {
    // Decrease contrast — lerp toward midgray
    rgb = mix(rgb, vec3(0.5), -contrast);
  }
  fragColor = vec4(clamp(rgb, 0.0, 1.0), color.a);
}
`;
