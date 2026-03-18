/** Vignette shader — darkens edges with configurable shape */

export const VIGNETTE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;

uniform float u_amount;     // 0.0 to 1.0 (strength of darkening)
uniform float u_midpoint;   // 0.0 to 1.0 (where falloff begins, default ~0.5)
uniform float u_roundness;  // 0.0 to 1.0 (0 = oval, 1 = circle)
uniform float u_feather;    // 0.0 to 1.0 (softness of transition)
uniform int u_hasSelectionMask;
uniform sampler2D u_selectionMask;

void main() {
  vec4 color = texture(u_texture, v_texCoord);

  // Centered coordinates (-1..1)
  vec2 center = v_texCoord * 2.0 - 1.0;

  // Adjust for roundness: mix between elliptical (original aspect) and circular
  // At roundness=1, both axes are equal; at roundness=0, wider axis stretches more
  float aspect = 1.0; // assume square for now — u_resolution not needed for relative coords
  vec2 scaled = center;
  scaled.x *= mix(1.0, 1.0, u_roundness); // can extend with aspect ratio

  float dist = length(scaled);

  // Vignette falloff: smooth transition from midpoint outward
  float edge = u_midpoint;
  float spread = max(0.01, u_feather);
  float vignette = smoothstep(edge - spread * 0.5, edge + spread * 0.5, dist);

  // Apply darkening
  vec3 result = color.rgb * (1.0 - vignette * u_amount);

  if (u_hasSelectionMask == 1) {
    float m = texture(u_selectionMask, v_texCoord).r;
    result = mix(color.rgb, result, m);
  }
  fragColor = vec4(result, color.a);
}
`;
