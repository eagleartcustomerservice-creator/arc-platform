export const HSL_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
// 8 channels: red, orange, yellow, green, aqua, blue, purple, magenta
// Each vec3 = (hue_shift, saturation_shift, lightness_shift) normalized
uniform vec3 u_hsl[8];
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

vec3 rgb2hsl(vec3 c) {
  float maxC = max(c.r, max(c.g, c.b));
  float minC = min(c.r, min(c.g, c.b));
  float l = (maxC + minC) * 0.5;
  float s = 0.0;
  float h = 0.0;

  if (maxC != minC) {
    float d = maxC - minC;
    s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
    if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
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
  return vec3(
    hue2rgb(p, q, hsl.x + 1.0/3.0),
    hue2rgb(p, q, hsl.x),
    hue2rgb(p, q, hsl.x - 1.0/3.0)
  );
}

// Get the weight of a hue for a given channel index (0-7)
float channelWeight(float hue, int channel) {
  // Channel center hues: 0, 30, 60, 120, 180, 240, 300, 330 degrees
  float centers[8] = float[8](0.0, 30.0, 60.0, 120.0, 180.0, 240.0, 300.0, 330.0);
  float center = centers[channel] / 360.0;
  float dist = abs(hue - center);
  dist = min(dist, 1.0 - dist); // Wrap around
  float width = 30.0 / 360.0; // 30-degree falloff
  return smoothstep(width, 0.0, dist);
}

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  vec3 hsl = rgb2hsl(color.rgb);

  vec3 totalShift = vec3(0.0);
  float totalWeight = 0.0;

  for (int i = 0; i < 8; i++) {
    float w = channelWeight(hsl.x, i);
    totalShift += u_hsl[i] * w;
    totalWeight += w;
  }

  if (totalWeight > 0.0) {
    hsl.x = fract(hsl.x + totalShift.x);
    hsl.y = clamp(hsl.y + totalShift.y, 0.0, 1.0);
    hsl.z = clamp(hsl.z + totalShift.z, 0.0, 1.0);
  }

  vec3 result = hsl2rgb(hsl);
  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
