// web/chroma-engine/src/shaders/adjustments.glsl.ts

export const ADJUSTMENT_VERT = `#version 300 es
precision highp float;
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

export const LEVELS_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform float u_blackPoint;   // 0.0–1.0
uniform float u_whitePoint;   // 0.0–1.0
uniform float u_gamma;        // 0.1–10.0
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_src, v_uv);
  vec3 rgb = clamp((c.rgb - u_blackPoint) / (u_whitePoint - u_blackPoint), 0.0, 1.0);
  rgb = pow(rgb, vec3(1.0 / u_gamma));
  fragColor = vec4(rgb, c.a);
}`;

export const HUE_SAT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform float u_hue;          // -180.0–180.0 degrees
uniform float u_saturation;   // -100.0–100.0
uniform float u_lightness;    // -100.0–100.0
in vec2 v_uv;
out vec4 fragColor;

vec3 rgb2hsl(vec3 c) {
  float mx = max(max(c.r,c.g),c.b);
  float mn = min(min(c.r,c.g),c.b);
  float l = (mx+mn)*0.5;
  if(mx==mn) return vec3(0.0,0.0,l);
  float d = mx-mn;
  float s = l>0.5 ? d/(2.0-mx-mn) : d/(mx+mn);
  float h;
  if(mx==c.r)      h = (c.g-c.b)/d + (c.g<c.b ? 6.0 : 0.0);
  else if(mx==c.g) h = (c.b-c.r)/d + 2.0;
  else             h = (c.r-c.g)/d + 4.0;
  return vec3(h/6.0, s, l);
}

float hue2rgb(float p, float q, float t) {
  if(t<0.0) t+=1.0; if(t>1.0) t-=1.0;
  if(t<1.0/6.0) return p+(q-p)*6.0*t;
  if(t<1.0/2.0) return q;
  if(t<2.0/3.0) return p+(q-p)*(2.0/3.0-t)*6.0;
  return p;
}

vec3 hsl2rgb(vec3 c) {
  if(c.y==0.0) return vec3(c.z);
  float q = c.z<0.5 ? c.z*(1.0+c.y) : c.z+c.y-c.z*c.y;
  float p = 2.0*c.z-q;
  return vec3(hue2rgb(p,q,c.x+1.0/3.0), hue2rgb(p,q,c.x), hue2rgb(p,q,c.x-1.0/3.0));
}

void main() {
  vec4 src = texture(u_src, v_uv);
  vec3 hsl = rgb2hsl(src.rgb);
  hsl.x = fract(hsl.x + u_hue/360.0);
  hsl.y = clamp(hsl.y + u_saturation/100.0, 0.0, 1.0);
  hsl.z = clamp(hsl.z + u_lightness/100.0, 0.0, 1.0);
  fragColor = vec4(hsl2rgb(hsl), src.a);
}`;

export const BRIGHTNESS_CONTRAST_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_src;
uniform float u_brightness;  // -100.0–100.0
uniform float u_contrast;    // -100.0–100.0
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec4 c = texture(u_src, v_uv);
  float b = u_brightness / 100.0;
  float con = (u_contrast / 100.0) + 1.0;
  vec3 rgb = clamp(c.rgb + b, 0.0, 1.0);
  rgb = clamp((rgb - 0.5) * con + 0.5, 0.0, 1.0);
  fragColor = vec4(rgb, c.a);
}`;
