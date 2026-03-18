/**
 * Linear-light color + tonal uber shader.
 *
 * Consolidates white balance (3×3 Bradford matrix) and all tone ops
 * (deterministic 16-bit LUT stages) into a single pass with proper
 * sRGB linearization/delinearization.
 *
 * Pipeline: source texture → linearize (profile-aware) → WB matrix → exposure LUT
 *           → contrast LUT → levels LUT → curves LUT → clamp → profile encode
 *
 * All tone ops use deterministic 16-bit LUTs (256×256 RGBA8 packed textures
 * with hi/lo byte encoding), ensuring exact parity with the server proof kernel.
 * WB uses an identical Bradford chromatic adaptation matrix on both sides.
 *
 * Working space: linear sRGB (IEC 61966-2-1 piecewise transfer).
 *
 * Source profile linearization: u_profileMode selects the transfer function
 * matching the source image's ICC profile so non-sRGB images (Adobe RGB,
 * ProPhoto RGB) are correctly linearized instead of being forced through
 * the sRGB piecewise curve.
 */
export const LINEAR_LIGHT_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;

in vec2 v_texCoord;
out vec4 fragColor;

uniform sampler2D u_texture;

// Selection mask (gradient / marquee / lasso / etc.)
uniform int       u_hasSelectionMask; // 1 if mask is bound, 0 otherwise
uniform sampler2D u_selectionMask;    // R8 texture, 0.0 = unmasked, 1.0 = fully masked

// White balance (Bradford chromatic adaptation matrix)
uniform int   u_wbActive;       // 1 if WB matrix is set, 0 otherwise
uniform mat3  u_wbMatrix;       // 3×3 Bradford adaptation matrix

// Exposure LUT (single texture — same mapping for all channels)
uniform int   u_exposureActive; // 1 if exposure LUT is bound, 0 otherwise
uniform sampler2D u_exposureLut;

// Contrast LUT (single texture — same mapping for all channels)
uniform int   u_contrastActive; // 1 if contrast LUT is bound, 0 otherwise
uniform sampler2D u_contrastLut;

// Levels LUT (single texture — same mapping for all channels)
uniform int   u_levelsActive;   // 1 if levels LUT is bound, 0 otherwise
uniform sampler2D u_levelsLut;

// Curves LUT (per-channel textures)
uniform int   u_curvesActive;   // 1 if curves LUT is bound, 0 otherwise
uniform sampler2D u_lutR;
uniform sampler2D u_lutG;
uniform sampler2D u_lutB;

// ── Source profile mode (0=sRGB, 1=Adobe RGB, 2=ProPhoto RGB) ───────────
uniform int u_profileMode;

// ── Primary matrix (source→sRGB gamut conversion) ───────────────────────
uniform int  u_primaryActive;   // 1 if primary matrix is set, 0 otherwise
uniform mat3 u_primaryMatrix;   // source→sRGB 3×3 primary conversion

// ── Profile-aware transfer functions ────────────────────────────────────

float profileToLinear(float c) {
  if (u_profileMode == 1) {
    // Adobe RGB 1998 — pure power 2.19921875 (exact spec value)
    return pow(max(c, 0.0), 2.19921875);
  }
  if (u_profileMode == 2) {
    // ProPhoto RGB — pure power 1.8
    return pow(max(c, 0.0), 1.8);
  }
  // sRGB piecewise (IEC 61966-2-1) — default
  if (c <= 0.04045) return c / 12.92;
  return pow((c + 0.055) / 1.055, 2.4);
}

float linearToProfile(float c) {
  if (u_profileMode == 1) {
    return pow(max(c, 0.0), 1.0 / 2.19921875);
  }
  if (u_profileMode == 2) {
    return pow(max(c, 0.0), 1.0 / 1.8);
  }
  // sRGB piecewise inverse
  if (c <= 0.0031308) return 12.92 * c;
  return 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}

vec3 profileToLinearV(vec3 c) {
  return vec3(profileToLinear(c.r), profileToLinear(c.g), profileToLinear(c.b));
}

vec3 linearToProfileV(vec3 c) {
  return vec3(linearToProfile(c.r), linearToProfile(c.g), linearToProfile(c.b));
}

// ── Dedicated sRGB encode (always used for output after primary conversion) ─

float linearToSrgb(float c) {
  if (c <= 0.0031308) return 12.92 * c;
  return 1.055 * pow(c, 1.0 / 2.4) - 0.055;
}

vec3 linearToSrgbV(vec3 c) {
  return vec3(linearToSrgb(c.r), linearToSrgb(c.g), linearToSrgb(c.b));
}

// ── 16-bit LUT sampling (256x256 RGBA8, hi/lo bytes in R/G) ───────────

float lutSample16(sampler2D lut, float x01) {
  float idx = clamp(x01, 0.0, 1.0) * 65535.0;
  float i = floor(idx + 0.5);
  float u = mod(i, 256.0);
  float v = floor(i / 256.0);
  vec2 uv = (vec2(u, v) + 0.5) / 256.0;
  vec4 rg = texture(lut, uv);
  float hi = floor(rg.r * 255.0 + 0.5);
  float lo = floor(rg.g * 255.0 + 0.5);
  return (hi * 256.0 + lo) / 65535.0;
}

// ── LUT helpers (same LUT for all channels) ───────────────────────────

vec3 applyLutRGB(sampler2D lut, vec3 lin) {
  return vec3(
    lutSample16(lut, clamp(lin.r, 0.0, 1.0)),
    lutSample16(lut, clamp(lin.g, 0.0, 1.0)),
    lutSample16(lut, clamp(lin.b, 0.0, 1.0))
  );
}

// ── Main ───────────────────────────────────────────────────────────────

void main() {
  vec4 tex = texture(u_texture, v_texCoord);

  // Step 1: source profile → linear (profile-aware TF)
  vec3 lin = profileToLinearV(tex.rgb);

  // Step 2: Primary matrix (source→sRGB gamut conversion)
  if (u_primaryActive == 1) {
    lin = u_primaryMatrix * lin;
  }

  // Step 3: White balance (Bradford 3×3 matrix, now in linear sRGB)
  if (u_wbActive == 1) {
    lin = u_wbMatrix * lin;
  }

  // Snapshot the color-managed linear value AFTER linearization, primary
  // conversion, and white balance — but BEFORE tonal adjustments (exposure,
  // contrast, levels, curves). Used for mask blending so unmasked areas
  // retain correct gamut mapping + WB without reverting tonal edits.
  vec3 linBase = lin;

  // Step 4: Exposure LUT (same LUT for R/G/B)
  if (u_exposureActive == 1) {
    lin = applyLutRGB(u_exposureLut, lin);
  }

  // Step 5: Contrast LUT (same LUT for R/G/B)
  if (u_contrastActive == 1) {
    lin = applyLutRGB(u_contrastLut, lin);
  }

  // Step 6: Levels LUT (same LUT for R/G/B)
  if (u_levelsActive == 1) {
    lin = applyLutRGB(u_levelsLut, lin);
  }

  // Step 7: Curves LUT (per-channel, individual LUTs)
  if (u_curvesActive == 1) {
    lin = vec3(
      lutSample16(u_lutR, clamp(lin.r, 0.0, 1.0)),
      lutSample16(u_lutG, clamp(lin.g, 0.0, 1.0)),
      lutSample16(u_lutB, clamp(lin.b, 0.0, 1.0))
    );
  }

  // Step 8: Clamp and encode linear → sRGB for display
  // Always sRGB encode (after primary conversion we're in sRGB primaries)
  vec3 display = linearToSrgbV(clamp(lin, 0.0, 1.0));

  // Step 9: Blend with color-managed base via selection mask
  // Uses the base AFTER linearization + primary conversion (but before tonal
  // adjustments) so unmasked areas retain correct gamut mapping instead of
  // reverting to raw input values.
  if (u_hasSelectionMask == 1) {
    float maskVal = texture(u_selectionMask, v_texCoord).r;
    vec3 base = linearToSrgbV(clamp(linBase, 0.0, 1.0));
    display = mix(base, display, maskVal);
  }

  fragColor = vec4(display, tex.a);
}
`;
