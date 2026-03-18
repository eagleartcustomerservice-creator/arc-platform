/** Dodge/Burn dab shader — reads destination luminance for tonal range weighting */

export const DODGE_BURN_DAB_FRAGMENT = `#version 300 es
precision highp float;

in vec2 v_texCoord;   // current dab position UV (0..1 in image space)
in vec2 v_dabUV;      // -1..1 from dab center

uniform sampler2D u_source;     // current image (destination)
uniform float u_opacity;        // dab opacity
uniform float u_hardness;       // 0=soft, 1=hard
uniform float u_exposure;       // exposure 0-1 (mapped from 0-100%)
uniform int u_mode;             // 0 = dodge (lighten), 1 = burn (darken)
uniform int u_range;            // 0 = shadows, 1 = midtones, 2 = highlights

out vec4 fragColor;

float calcSmoothstep(float edge0, float edge1, float x) {
  float tt = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return tt * tt * (3.0 - 2.0 * tt);
}

void main() {
  float dist = length(v_dabUV);
  if (dist > 1.0) discard;

  // Radial falloff
  float inner = u_hardness;
  float t = smoothstep(inner, 1.0, dist);
  float alpha = (1.0 - t) * u_opacity;

  // Sample destination pixel luminance for tonal range weighting
  vec3 dst = texture(u_source, v_texCoord).rgb;
  float luma = dot(dst, vec3(0.299, 0.587, 0.114));

  // Compute tonal range weight
  float rangeWeight = 1.0;
  if (u_range == 0) {
    // Shadows: strongest in darks, fades in midtones
    rangeWeight = 1.0 - calcSmoothstep(0.0, 0.5, luma);
  } else if (u_range == 1) {
    // Midtones: peaks at 0.5, falls off toward shadows and highlights
    rangeWeight = 1.0 - abs(luma - 0.5) * 2.0;
    rangeWeight = max(0.0, rangeWeight);
  } else {
    // Highlights: strongest in brights, fades in midtones
    rangeWeight = calcSmoothstep(0.5, 1.0, luma);
  }

  // Alpha carries exposure strength from the dab; rangeWeight gates by tonal zone
  float adjustedAlpha = alpha * rangeWeight;

  // Dodge: paint white (will be composited with soft-light blend)
  // Burn: paint black (will be composited with soft-light blend)
  vec3 color = u_mode == 0 ? vec3(1.0) : vec3(0.0);

  // Output premultiplied alpha (required for correct compositing in scratch FBO)
  fragColor = vec4(color * adjustedAlpha, adjustedAlpha);
}
`;
