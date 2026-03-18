export const POISSON_BLEND_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_source;    // source region
uniform sampler2D u_target;    // destination
uniform sampler2D u_mask;      // clone mask
uniform vec2 u_resolution;
uniform int u_iteration;       // Jacobi iteration count

void main() {
  vec2 texel = 1.0 / u_resolution;
  float maskVal = texture(u_mask, v_texCoord).r;

  if (maskVal < 0.01) {
    // Outside mask: use target
    fragColor = texture(u_target, v_texCoord);
    return;
  }

  // Poisson equation: solve for smooth blending at boundary
  // Jacobi iteration: f(x,y) = (f(x+1,y) + f(x-1,y) + f(x,y+1) + f(x,y-1) + laplacian_source) / 4

  vec3 source = texture(u_source, v_texCoord).rgb;

  // Laplacian of source
  vec3 srcN = texture(u_source, v_texCoord + vec2(0, texel.y)).rgb;
  vec3 srcS = texture(u_source, v_texCoord - vec2(0, texel.y)).rgb;
  vec3 srcE = texture(u_source, v_texCoord + vec2(texel.x, 0)).rgb;
  vec3 srcW = texture(u_source, v_texCoord - vec2(texel.x, 0)).rgb;
  vec3 laplacian = srcN + srcS + srcE + srcW - 4.0 * source;

  // Neighbors from current solution (target on first iteration)
  vec3 curN = texture(u_target, v_texCoord + vec2(0, texel.y)).rgb;
  vec3 curS = texture(u_target, v_texCoord - vec2(0, texel.y)).rgb;
  vec3 curE = texture(u_target, v_texCoord + vec2(texel.x, 0)).rgb;
  vec3 curW = texture(u_target, v_texCoord - vec2(texel.x, 0)).rgb;

  vec3 result = (curN + curS + curE + curW + laplacian) / 4.0;

  // Blend at mask boundary
  fragColor = vec4(mix(texture(u_target, v_texCoord).rgb, result, maskVal), 1.0);
}
`;
