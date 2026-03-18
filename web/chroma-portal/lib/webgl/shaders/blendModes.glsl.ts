export const BLEND_MODES_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_base;      // composite below
uniform sampler2D u_layer;     // current layer
uniform float u_opacity;       // 0.0-1.0
uniform int u_blendMode;       // blend mode enum
uniform sampler2D u_mask;      // layer mask (optional)
uniform int u_hasMask;

// BT.709 luminance
float luminance(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 rgb2hsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5;
  float s = 0.0, h = 0.0;
  if (mx != mn) {
    float d = mx - mn;
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
  if (t < 1.0/2.0) return q;
  if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  if (hsl.y == 0.0) return vec3(hsl.z);
  float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
  float p = 2.0 * hsl.z - q;
  return vec3(hue2rgb(p,q,hsl.x+1.0/3.0), hue2rgb(p,q,hsl.x), hue2rgb(p,q,hsl.x-1.0/3.0));
}

vec3 blendNormal(vec3 base, vec3 blend) { return blend; }
vec3 blendMultiply(vec3 base, vec3 blend) { return base * blend; }
vec3 blendScreen(vec3 base, vec3 blend) { return 1.0 - (1.0 - base) * (1.0 - blend); }

vec3 blendOverlay(vec3 base, vec3 blend) {
  return vec3(
    base.r < 0.5 ? 2.0 * base.r * blend.r : 1.0 - 2.0 * (1.0 - base.r) * (1.0 - blend.r),
    base.g < 0.5 ? 2.0 * base.g * blend.g : 1.0 - 2.0 * (1.0 - base.g) * (1.0 - blend.g),
    base.b < 0.5 ? 2.0 * base.b * blend.b : 1.0 - 2.0 * (1.0 - base.b) * (1.0 - blend.b)
  );
}

vec3 blendSoftLight(vec3 base, vec3 blend) {
  return vec3(
    blend.r < 0.5 ? base.r - (1.0-2.0*blend.r)*base.r*(1.0-base.r) : base.r + (2.0*blend.r-1.0)*(sqrt(base.r)-base.r),
    blend.g < 0.5 ? base.g - (1.0-2.0*blend.g)*base.g*(1.0-base.g) : base.g + (2.0*blend.g-1.0)*(sqrt(base.g)-base.g),
    blend.b < 0.5 ? base.b - (1.0-2.0*blend.b)*base.b*(1.0-base.b) : base.b + (2.0*blend.b-1.0)*(sqrt(base.b)-base.b)
  );
}

vec3 blendHardLight(vec3 base, vec3 blend) { return blendOverlay(blend, base); }
vec3 blendColorDodge(vec3 base, vec3 blend) { return min(base / max(1.0 - blend, 0.001), vec3(1.0)); }
vec3 blendColorBurn(vec3 base, vec3 blend) { return 1.0 - min((1.0 - base) / max(blend, 0.001), vec3(1.0)); }
vec3 blendDarken(vec3 base, vec3 blend) { return min(base, blend); }
vec3 blendLighten(vec3 base, vec3 blend) { return max(base, blend); }
vec3 blendDifference(vec3 base, vec3 blend) { return abs(base - blend); }

vec3 blendHue(vec3 base, vec3 blend) {
  vec3 bHSL = rgb2hsl(base);
  vec3 lHSL = rgb2hsl(blend);
  return hsl2rgb(vec3(lHSL.x, bHSL.y, bHSL.z));
}

vec3 blendSaturationMode(vec3 base, vec3 blend) {
  vec3 bHSL = rgb2hsl(base);
  vec3 lHSL = rgb2hsl(blend);
  return hsl2rgb(vec3(bHSL.x, lHSL.y, bHSL.z));
}

vec3 blendColor(vec3 base, vec3 blend) {
  vec3 bHSL = rgb2hsl(base);
  vec3 lHSL = rgb2hsl(blend);
  return hsl2rgb(vec3(lHSL.x, lHSL.y, bHSL.z));
}

vec3 blendLuminosity(vec3 base, vec3 blend) {
  vec3 bHSL = rgb2hsl(base);
  vec3 lHSL = rgb2hsl(blend);
  return hsl2rgb(vec3(bHSL.x, bHSL.y, lHSL.z));
}

void main() {
  vec4 base = texture(u_base, v_texCoord);
  vec4 layer = texture(u_layer, v_texCoord);

  vec3 blended;
  if (u_blendMode == 0) blended = blendNormal(base.rgb, layer.rgb);
  else if (u_blendMode == 1) blended = blendMultiply(base.rgb, layer.rgb);
  else if (u_blendMode == 2) blended = blendScreen(base.rgb, layer.rgb);
  else if (u_blendMode == 3) blended = blendOverlay(base.rgb, layer.rgb);
  else if (u_blendMode == 4) blended = blendSoftLight(base.rgb, layer.rgb);
  else if (u_blendMode == 5) blended = blendHardLight(base.rgb, layer.rgb);
  else if (u_blendMode == 6) blended = blendColorDodge(base.rgb, layer.rgb);
  else if (u_blendMode == 7) blended = blendColorBurn(base.rgb, layer.rgb);
  else if (u_blendMode == 8) blended = blendDarken(base.rgb, layer.rgb);
  else if (u_blendMode == 9) blended = blendLighten(base.rgb, layer.rgb);
  else if (u_blendMode == 10) blended = blendDifference(base.rgb, layer.rgb);
  else if (u_blendMode == 11) blended = blendHue(base.rgb, layer.rgb);
  else if (u_blendMode == 12) blended = blendSaturationMode(base.rgb, layer.rgb);
  else if (u_blendMode == 13) blended = blendColor(base.rgb, layer.rgb);
  else if (u_blendMode == 14) blended = blendLuminosity(base.rgb, layer.rgb);
  else blended = blendNormal(base.rgb, layer.rgb);

  float maskVal = 1.0;
  if (u_hasMask == 1) {
    maskVal = texture(u_mask, v_texCoord).r;
  }

  float alpha = layer.a * u_opacity * maskVal;
  fragColor = vec4(mix(base.rgb, blended, alpha), max(base.a, alpha));
}
`;
