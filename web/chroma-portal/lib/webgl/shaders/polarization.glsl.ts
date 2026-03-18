/** Polarization / Glare reduction shader
 *  Simulates a cross-polarization filter to reduce specular highlights
 *  and surface reflections in artwork photography.
 */

export const POLARIZATION_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

uniform float u_angle;        // polarizer rotation angle in radians (0 to PI)
uniform float u_strength;     // glare reduction strength (0 to 1)
uniform float u_threshold;    // specular highlight threshold (0 to 1)
uniform float u_dehaze;       // haze removal amount (0 to 1)

void main() {
  vec4 color = texture(u_texture, v_texCoord);
  vec3 rgb = color.rgb;

  // Compute luminance and saturation
  float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  float maxC = max(max(rgb.r, rgb.g), rgb.b);
  float minC = min(min(rgb.r, rgb.g), rgb.b);
  float sat = maxC > 0.001 ? (maxC - minC) / maxC : 0.0;

  // Specular highlights: high luminance + low saturation = glare
  float specularMask = smoothstep(u_threshold, u_threshold + 0.15, luma)
                     * smoothstep(0.3, 0.05, sat);

  // Apply polarization: reduce specular component while preserving diffuse color
  // The angle modulates which polarization orientation we filter
  float polarFactor = 0.5 + 0.5 * cos(2.0 * u_angle);
  float reduction = specularMask * u_strength * polarFactor;

  // Pull highlights toward the underlying diffuse color
  vec3 diffuseEstimate = rgb / max(luma, 0.001) * max(luma - reduction * 0.5, 0.0);
  vec3 deglared = mix(rgb, diffuseEstimate, reduction);

  // Dehaze: increase contrast in low-frequency component
  if (u_dehaze > 0.0) {
    float airlight = minC; // atmospheric light estimate (dark channel prior)
    vec3 dehazed = (deglared - airlight * u_dehaze) / max(1.0 - airlight * u_dehaze, 0.1);
    deglared = mix(deglared, dehazed, u_dehaze * 0.5);
  }

  fragColor = vec4(clamp(deglared, 0.0, 1.0), color.a);
}
`;
