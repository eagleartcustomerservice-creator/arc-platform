/** Dab rendering shader — paints circular brush dabs into the scratch FBO */

export const DAB_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;  // fullscreen quad (-1..1)

// Per-dab uniforms
uniform vec2 u_dabCenter;    // image-space pixel coords
uniform float u_dabRadius;   // half-size in pixels
uniform vec2 u_resolution;   // scratch FBO size (image dims)

out vec2 v_texCoord;
out vec2 v_dabUV;            // -1..1 within dab quad

void main() {
  // Map fullscreen quad to dab quad in image space
  vec2 imgPos = u_dabCenter + a_position * u_dabRadius;
  // Image space -> clip space (0..res -> -1..1)
  vec2 ndc = imgPos / u_resolution * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_texCoord = imgPos / u_resolution;
  v_dabUV = a_position;  // -1..1
}
`;

export const DAB_FRAGMENT = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in vec2 v_dabUV;    // -1..1 from dab center

uniform vec3 u_color;       // brush color (0-1 linear)
uniform float u_opacity;    // dab opacity (opacity * flow * pressure)
uniform float u_hardness;   // 0=soft, 1=hard

out vec4 fragColor;

void main() {
  float dist = length(v_dabUV);

  // Discard pixels outside the circular dab
  if (dist > 1.0) discard;

  // Radial falloff matching BrushEngine.generateBrushTip() hardness curve
  // Hard edge starts at hardness fraction, soft feather beyond
  float inner = u_hardness;
  float t = smoothstep(inner, 1.0, dist);
  float alpha = (1.0 - t) * u_opacity;

  // Output premultiplied alpha (required for correct compositing in scratch FBO)
  fragColor = vec4(u_color * alpha, alpha);
}
`;
