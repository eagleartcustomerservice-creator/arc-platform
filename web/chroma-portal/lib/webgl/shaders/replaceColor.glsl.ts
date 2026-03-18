/** Replace Color shader — replaces pixels matching source color with target color */

export const REPLACE_COLOR_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

uniform vec3 u_sourceColor;   // color to match (linear 0-1)
uniform vec3 u_targetColor;   // replacement color (linear 0-1)
uniform float u_tolerance;    // color distance threshold (0-1)
uniform float u_feather;      // edge softness (0-1)
uniform float u_hueOnly;      // 1.0 = match hue only, 0.0 = match full color

// Simple RGB→HSL conversion
vec3 rgb2hsl(vec3 c) {
  float mx = max(max(c.r, c.g), c.b);
  float mn = min(min(c.r, c.g), c.b);
  float l = (mx + mn) * 0.5;
  if (mx == mn) return vec3(0.0, 0.0, l);
  float d = mx - mn;
  float s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
  float h;
  if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return vec3(h / 6.0, s, l);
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
  return vec3(
    hue2rgb(p, q, hsl.x + 1.0/3.0),
    hue2rgb(p, q, hsl.x),
    hue2rgb(p, q, hsl.x - 1.0/3.0)
  );
}

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  float dist;
  if (u_hueOnly > 0.5) {
    // Hue-only matching
    vec3 srcHsl = rgb2hsl(u_sourceColor);
    vec3 pixHsl = rgb2hsl(color.rgb);
    // Circular hue distance
    float hueDiff = abs(srcHsl.x - pixHsl.x);
    hueDiff = min(hueDiff, 1.0 - hueDiff);
    dist = hueDiff * 2.0; // scale to 0-1 range
    // Suppress low-saturation pixels (grey has no hue)
    dist += (1.0 - pixHsl.y) * 0.5;
  } else {
    // Full RGB distance (Euclidean, normalized)
    dist = length(color.rgb - u_sourceColor) / 1.732; // max dist = sqrt(3)
  }

  // Compute replacement mask with feathered edge
  float feather = max(0.001, u_feather);
  float mask = 1.0 - smoothstep(u_tolerance - feather, u_tolerance + feather, dist);

  // Replace: shift hue/saturation from source to target while preserving original lightness
  vec3 srcHsl = rgb2hsl(u_sourceColor);
  vec3 tgtHsl = rgb2hsl(u_targetColor);
  vec3 pixHsl = rgb2hsl(color.rgb);

  vec3 replaced = hsl2rgb(vec3(
    tgtHsl.x,
    mix(pixHsl.y, tgtHsl.y, 0.7),  // partially shift saturation
    pixHsl.z                         // preserve original lightness
  ));

  vec3 result = mix(color.rgb, replaced, mask);
  fragColor = vec4(result, color.a);
}
`;
