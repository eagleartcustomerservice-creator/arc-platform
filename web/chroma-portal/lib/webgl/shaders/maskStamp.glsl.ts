/**
 * Mask stamp shader — renders a single circular dab with hardness/flow falloff.
 *
 * Used for GPU mask rasterization: stamps are drawn into a mask FBO with
 * additive blending to accumulate brush alpha.
 *
 * Vertex: positions a quad in mask UV space [0..1] centered at uCenter.
 * Fragment: computes circular falloff with hardness and writes flow-scaled alpha.
 */

export const MASK_STAMP_VERT = /* glsl */ `#version 300 es
precision highp float;

// Quad vertex positions: -1..1 (unit quad)
layout(location = 0) in vec2 a_pos;

// Stamp center in mask UV [0..1]
uniform vec2 u_center;
// Stamp radius in mask UV units (fraction of image width for square-ish images)
uniform float u_radius;

out vec2 v_localUV; // -1..1 from stamp center

void main() {
  v_localUV = a_pos;

  // Position quad in clip space: UV [0..1] → clip [-1..1]
  vec2 uv = u_center + a_pos * u_radius;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const MASK_STAMP_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 v_localUV;
out vec4 outColor;

// Brush hardness: 0 = fully soft, 1 = fully hard
uniform float u_hardness;
// Brush flow: intensity of each stamp (0..1)
uniform float u_flow;
// Pressure from input device (0..1)
uniform float u_pressure;
// Stroke color: 1.0 for brush (add), 0.0 for eraser (subtract)
uniform float u_color;

void main() {
  float d = length(v_localUV);
  if (d > 1.0) discard;

  // Hardness-based falloff: hard core transitions to soft edge
  float a = 1.0;
  if (d > u_hardness) {
    float edge = max(1e-6, 1.0 - u_hardness);
    float t = (d - u_hardness) / edge;
    // Smooth cubic falloff (smoother than linear, cheaper than Gaussian)
    a = 1.0 - t * t * (3.0 - 2.0 * t);
  }

  float val = a * u_flow * u_pressure * u_color;
  outColor = vec4(val, val, val, val);
}
`;
