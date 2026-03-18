/** GLSL shader source strings for the WebGL2 rendering pipeline */

export const PASSTHROUGH_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
layout(location = 1) in vec2 a_texCoord;
out vec2 v_texCoord;
uniform vec2 u_resolution;
uniform vec2 u_pan;
uniform float u_zoom;

void main() {
  vec2 pos = (a_position * u_zoom + u_pan) / u_resolution * 2.0 - 1.0;
  gl_Position = vec4(pos.x, -pos.y, 0.0, 1.0);
  v_texCoord = a_texCoord;
}
`;

export const PASSTHROUGH_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

void main() {
  vec4 c = texture(u_texture, v_texCoord);
  fragColor = c;
}
`;

export const FULLSCREEN_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_texCoord;

void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord = a_position * 0.5 + 0.5;
}
`;

export const CHECKERBOARD_FRAGMENT = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform vec2 u_resolution;

void main() {
  vec2 px = v_texCoord * u_resolution;
  float checker = mod(floor(px.x / 10.0) + floor(px.y / 10.0), 2.0);
  float gray = mix(0.15, 0.2, checker);
  fragColor = vec4(vec3(gray), 1.0);
}
`;
