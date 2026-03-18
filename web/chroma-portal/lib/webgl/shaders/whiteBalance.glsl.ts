export const WHITE_BALANCE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform int u_mode;        // 0=as_shot, 1=temp, 2=multipliers
uniform float u_temperature; // Kelvin (2000-12000)
uniform float u_tint;        // -1.0 to 1.0
uniform float u_mulR;        // multiplier mode
uniform float u_mulG;
uniform float u_mulB;

// Kelvin to approximate RGB multipliers (Tanner Helland approximation)
vec3 kelvinToRGB(float kelvin) {
  float temp = kelvin / 100.0;
  vec3 rgb;

  // Red
  if (temp <= 66.0) {
    rgb.r = 1.0;
  } else {
    rgb.r = 1.292936186 * pow(temp - 60.0, -0.1332047592);
  }

  // Green
  if (temp <= 66.0) {
    rgb.g = 0.3900815788 * log(temp) - 0.6318414438;
  } else {
    rgb.g = 1.129890861 * pow(temp - 60.0, -0.0755148492);
  }

  // Blue
  if (temp >= 66.0) {
    rgb.b = 1.0;
  } else if (temp <= 19.0) {
    rgb.b = 0.0;
  } else {
    rgb.b = 0.5432067891 * log(temp - 10.0) - 1.19625409;
  }

  return clamp(rgb, 0.0, 1.0);
}

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  if (u_mode == 0) {
    // As-shot: no change
    fragColor = color;
  } else if (u_mode == 1) {
    // Temperature mode
    vec3 refWhite = kelvinToRGB(6500.0);
    vec3 targetWhite = kelvinToRGB(u_temperature);
    vec3 multiplier = refWhite / max(targetWhite, vec3(0.001));
    // Apply tint (green-magenta shift)
    multiplier.g *= (1.0 + u_tint * 0.3);
    fragColor = vec4(color.rgb * multiplier, color.a);
  } else {
    // Multiplier mode
    fragColor = vec4(color.r * u_mulR, color.g * u_mulG, color.b * u_mulB, color.a);
  }
}
`;
