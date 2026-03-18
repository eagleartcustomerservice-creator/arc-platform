/**
 * Soft-proof + gamut-warning uber shader.
 *
 * Single pass that:
 *   1. Samples the 3D LUT to produce the soft-proofed sRGB output
 *   2. Optionally computes a gamut warning overlay by comparing
 *      the proofed result against the original (pre-proof) sRGB
 *
 * Gamut warning modes:
 *   0 = heatmap  — black → yellow → red ramp scaled by delta/threshold
 *   1 = mask     — magenta overlay where delta exceeds threshold
 *
 * The delta metric uses luminance-weighted L1 (cheap, perceptually reasonable):
 *   delta = 0.30·|dR| + 0.59·|dG| + 0.11·|dB|
 */
export const SOFT_PROOF_FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_texCoord;
out vec4 fragColor;

uniform sampler2D u_texture;       // input sRGB (pre-proof)
uniform sampler3D u_lut3d;         // soft-proof 3D LUT (sRGB→sRGB)

// Gamut warning controls
uniform int   u_enableGamutWarn;   // 0=off, 1=on
uniform int   u_gamutWarnMode;     // 0=heatmap, 1=mask
uniform float u_gamutThreshold;    // delta threshold (e.g. 0.03)
uniform float u_gamutOpacity;      // overlay blend (e.g. 0.65)

// ── Delta metric (luminance-weighted L1) ────────────────────────────

float gamutDelta(vec3 a, vec3 b) {
  vec3 d = abs(a - b);
  return d.r * 0.30 + d.g * 0.59 + d.b * 0.11;
}

// ── Heatmap color ramp: black → yellow → red ────────────────────────

vec3 heatColor(float t) {
  float tc = clamp(t, 0.0, 1.0);
  float mid = 0.5;
  if (tc < mid) {
    float u = tc / mid;
    return mix(vec3(0.0), vec3(1.0, 1.0, 0.0), u);   // black → yellow
  } else {
    float u = (tc - mid) / (1.0 - mid);
    return mix(vec3(1.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0), u);  // yellow → red
  }
}

// ── Main ────────────────────────────────────────────────────────────

void main() {
  vec4 tex = texture(u_texture, v_texCoord);
  vec3 baseSrgb = tex.rgb;

  // Soft-proof: 3D LUT maps sRGB→sRGB (viewing simulation)
  vec3 proofSrgb = texture(u_lut3d, baseSrgb).rgb;

  vec3 finalSrgb = proofSrgb;

  // Gamut warning overlay (only meaningful when soft proof is active)
  if (u_enableGamutWarn == 1) {
    float d = gamutDelta(baseSrgb, proofSrgb);

    if (u_gamutWarnMode == 1) {
      // Mask mode: magenta where delta exceeds threshold
      float m = step(u_gamutThreshold, d);
      vec3 overlay = vec3(1.0, 0.0, 1.0);  // magenta (industry convention)
      finalSrgb = mix(finalSrgb, overlay, m * u_gamutOpacity);
    } else {
      // Heatmap mode: black→yellow→red scaled by delta/threshold
      float t = clamp(d / max(u_gamutThreshold, 1e-6), 0.0, 1.0);
      vec3 overlay = heatColor(t);
      finalSrgb = mix(finalSrgb, overlay, u_gamutOpacity);
    }
  }

  fragColor = vec4(finalSrgb, tex.a);
}
`;
