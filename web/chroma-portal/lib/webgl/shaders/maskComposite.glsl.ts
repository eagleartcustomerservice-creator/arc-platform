/**
 * Selection mask composite pass.
 *
 * Blends between a frozen base snapshot (captured at selection creation time)
 * and the current pipeline output using the selection mask. This ensures that
 * creating a selection has zero visual impact — only subsequent slider changes
 * are constrained to the masked region.
 *
 * TEXTURE0 = current pipeline output
 * TEXTURE1 = frozen base snapshot
 * TEXTURE9 = selection mask (R8, 0=unmasked, 1=selected)
 */
export const MASK_COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_current;
uniform sampler2D u_frozenBase;
uniform sampler2D u_selectionMask;

void main() {
  float maskVal = texture(u_selectionMask, v_texCoord).r;
  vec4 current = texture(u_current, v_texCoord);
  vec4 frozen  = texture(u_frozenBase, v_texCoord);
  // Selected area (maskVal=1): show current (with new adjustments)
  // Unselected area (maskVal=0): show frozen base (unchanged from before selection)
  fragColor = mix(frozen, current, maskVal);
}
`;
