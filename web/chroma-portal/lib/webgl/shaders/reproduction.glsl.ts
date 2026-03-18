export const REPRODUCTION_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform int u_response;      // 0=Standard, 1=Reproduction, 2=ReproductionLowGain, 3=Negative
uniform int u_workingSpace;  // 0=HasselbladRGB, 1=HasselbladLStarRGB, 2=AdobeRGB1998, 3=sRGB, 4=ProPhotoRGB

// ---------------------------------------------------------------------------
// Transfer functions
// ---------------------------------------------------------------------------

// CIE L* perceptual linearization (Hasselblad L* RGB)
float lstarTransfer(float x) {
  if (x > 0.008856) {
    return 1.16 * pow(x, 1.0 / 3.0) - 0.16;
  } else {
    return 9.033 * x;
  }
}

// Standard film-like S-curve — gamma 0.45 + shoulder rolloff.
// Emulates classic photographic film: deepens blacks, adds midtone
// contrast, and gently compresses highlights. This is the "pleasing" look.
float standardCurve(float x) {
  float t = clamp(x, 0.0, 1.0);
  float g = pow(t, 0.45);
  return g - 0.1 * g * g * (g - 1.0);
}

// Mild contrast S-curve for gamma-encoded working spaces (AdobeRGB, sRGB).
// Blends linear with smoothstep for visible but subtle contrast boost.
float mildSCurve(float x) {
  float t = clamp(x, 0.0, 1.0);
  float s = t * t * (3.0 - 2.0 * t);
  return mix(t, s, 0.35);
}

// Flatten curve — counteracts the perceptual contrast inherent in
// gamma-encoded data, producing a visibly flatter, more faithful reproduction.
float flattenCurve(float x) {
  float t = clamp(x, 0.0, 1.0);
  return mix(t, 0.5 + 0.5 * (2.0 * t - 1.0) / (1.0 + abs(2.0 * t - 1.0) * 0.6), 0.3);
}

// Low-gain flatten — even less contrast than Reproduction.
// Compresses the tonal range toward middle gray, preserving maximum
// dynamic range for high-contrast originals.
float lowGainFlatten(float x) {
  float t = clamp(x, 0.0, 1.0);
  float shadow = t + 0.06 * (1.0 - t) * (1.0 - t);
  float highlight = 1.0 - 0.06 * t * t;
  return mix(shadow, highlight, t);
}

// Whether this working space uses gamma encoding (vs linear/L* encoding)
bool isGammaEncoded(int ws) {
  // AdobeRGB (2), sRGB (3), ProPhoto (4) are gamma-encoded
  return ws >= 2;
}

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  vec3 rgb = color.rgb;

  // Apply working space transform (L* gradation for Hasselblad L* RGB)
  if (u_workingSpace == 1) {
    rgb = vec3(
      lstarTransfer(rgb.r),
      lstarTransfer(rgb.g),
      lstarTransfer(rgb.b)
    );
  }

  // Apply response curve
  if (u_response == 0) {
    // ── Standard ──────────────────────────────────────────────────────────
    // Film-like S-curve adds pleasing contrast. Deepens blacks, boosts
    // midtone separation, rolls off highlights. The default artistic look.
    if (isGammaEncoded(u_workingSpace)) {
      // Gamma-encoded spaces: mild S-curve to avoid double-gamma
      rgb = vec3(mildSCurve(rgb.r), mildSCurve(rgb.g), mildSCurve(rgb.b));
    } else {
      // Hasselblad / linear spaces: full S-curve with gamma + shoulder
      rgb = vec3(standardCurve(rgb.r), standardCurve(rgb.g), standardCurve(rgb.b));
    }

  } else if (u_response == 1) {
    // ── Reproduction ──────────────────────────────────────────────────────
    // Linear response for faithful artwork reproduction. REMOVES the
    // S-curve contrast that Standard applies, producing a visibly flatter
    // image with less contrast and less perceived saturation.
    // Used in fine art photography to prevent the camera from adding its
    // own tonal character — whites stay soft, blacks stay open.
    if (isGammaEncoded(u_workingSpace)) {
      // Gamma-encoded: actively flatten to counteract inherent contrast
      rgb = vec3(flattenCurve(rgb.r), flattenCurve(rgb.g), flattenCurve(rgb.b));
    } else {
      // Linear / Hasselblad: pure passthrough (no S-curve applied)
      rgb = clamp(rgb, 0.0, 1.0);
    }

  } else if (u_response == 2) {
    // ── Reproduction Low Gain ─────────────────────────────────────────────
    // Even flatter than Reproduction — compresses total tonal range toward
    // middle gray. Maximum dynamic range preservation for high-contrast
    // originals. Shadows are lifted, highlights are pulled back.
    rgb = vec3(lowGainFlatten(rgb.r), lowGainFlatten(rgb.g), lowGainFlatten(rgb.b));

  } else if (u_response == 3) {
    // ── Negative ──────────────────────────────────────────────────────────
    // Inverted linear — for film negative digitization and creative inversion.
    rgb = 1.0 - rgb;
  }

  fragColor = vec4(rgb, color.a);
}
`;
