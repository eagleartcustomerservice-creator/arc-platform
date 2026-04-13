export const BRUSH_COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_base;
uniform sampler2D u_brush;     // scratch/stroke texture
uniform int u_blendMode;       // 0=normal,1=multiply,2=screen,3=overlay,4=softLight

vec3 blendNormal(vec3 b, vec3 l) { return l; }
vec3 blendMultiply(vec3 b, vec3 l) { return b * l; }
vec3 blendScreen(vec3 b, vec3 l) { return 1.0 - (1.0 - b) * (1.0 - l); }
vec3 blendOverlay(vec3 b, vec3 l) {
  return vec3(
    b.r < 0.5 ? 2.0*b.r*l.r : 1.0 - 2.0*(1.0-b.r)*(1.0-l.r),
    b.g < 0.5 ? 2.0*b.g*l.g : 1.0 - 2.0*(1.0-b.g)*(1.0-l.g),
    b.b < 0.5 ? 2.0*b.b*l.b : 1.0 - 2.0*(1.0-b.b)*(1.0-l.b)
  );
}
vec3 blendSoftLight(vec3 b, vec3 l) {
  return vec3(
    l.r < 0.5 ? b.r-(1.0-2.0*l.r)*b.r*(1.0-b.r) : b.r+(2.0*l.r-1.0)*(sqrt(b.r)-b.r),
    l.g < 0.5 ? b.g-(1.0-2.0*l.g)*b.g*(1.0-b.g) : b.g+(2.0*l.g-1.0)*(sqrt(b.g)-b.g),
    l.b < 0.5 ? b.b-(1.0-2.0*l.b)*b.b*(1.0-b.b) : b.b+(2.0*l.b-1.0)*(sqrt(b.b)-b.b)
  );
}

void main() {
  vec4 base = texture(u_base, v_texCoord);
  vec4 brush = texture(u_brush, v_texCoord); // premultiplied alpha

  if (brush.a < 0.001) {
    fragColor = base;
    return;
  }

  // Un-premultiply brush color for blend mode calculations
  vec3 brushColor = brush.rgb / brush.a;

  vec3 blended;
  if (u_blendMode == 1) blended = blendMultiply(base.rgb, brushColor);
  else if (u_blendMode == 2) blended = blendScreen(base.rgb, brushColor);
  else if (u_blendMode == 3) blended = blendOverlay(base.rgb, brushColor);
  else if (u_blendMode == 4) blended = blendSoftLight(base.rgb, brushColor);
  else blended = brushColor; // normal: just use the un-premultiplied color

  fragColor = vec4(mix(base.rgb, blended, brush.a), max(base.a, brush.a));
}
`;
