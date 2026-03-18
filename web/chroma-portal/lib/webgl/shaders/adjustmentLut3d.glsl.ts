/**
 * Adjustment LUT 3D shader — samples a pre-baked 3D LUT texture
 * for HSL / vibrance / color grading transforms.
 *
 * Mirrors the softProof shader pattern but without gamut warning.
 * Applied between non-tonal ops and soft-proof pass.
 */
export const ADJUSTMENT_LUT_3D_FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_texCoord;
out vec4 fragColor;

uniform sampler2D u_texture;       // input sRGB
uniform sampler3D u_adjLut3d;      // adjustment 3D LUT

void main() {
  vec4 tex = texture(u_texture, v_texCoord);
  vec3 adjusted = texture(u_adjLut3d, tex.rgb).rgb;
  fragColor = vec4(adjusted, tex.a);
}
`;
