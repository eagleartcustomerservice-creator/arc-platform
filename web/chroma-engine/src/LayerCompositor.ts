// web/chroma-engine/src/LayerCompositor.ts
import type { EngineCore, FBO } from './EngineCore';
import type { LayerState, BlendMode } from './LayerManager';
import { AdjustmentRenderer } from './AdjustmentRenderer';

const BLEND_MODE_INT: Record<BlendMode, number> = {
  'normal': 0, 'multiply': 1, 'screen': 2, 'overlay': 3,
  'soft-light': 4, 'hard-light': 5, 'color-dodge': 6, 'color-burn': 7,
  'darken': 8, 'lighten': 9, 'difference': 10, 'exclusion': 11,
};

// Fullscreen vert (same quad as EngineCore)
const VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

// Fragment: blend one layer (u_layer) onto an accumulator (u_base).
// If u_hasScratch is true, first composites the scratch texture onto u_layer
// to show the live brush preview.
const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_base;
uniform sampler2D u_layer;
uniform float     u_opacity;      // 0.0-1.0
uniform int       u_blendMode;
uniform sampler2D u_scratch;
uniform bool      u_hasScratch;
uniform bool      u_isEraser;   // true when the live scratch is an erase stroke

vec3 blendNormal(vec3 b,vec3 s){return s;}
vec3 blendMultiply(vec3 b,vec3 s){return b*s;}
vec3 blendScreen(vec3 b,vec3 s){return 1.0-(1.0-b)*(1.0-s);}
vec3 blendOverlay(vec3 b,vec3 s){
  return vec3(
    b.r<0.5?2.0*b.r*s.r:1.0-2.0*(1.0-b.r)*(1.0-s.r),
    b.g<0.5?2.0*b.g*s.g:1.0-2.0*(1.0-b.g)*(1.0-s.g),
    b.b<0.5?2.0*b.b*s.b:1.0-2.0*(1.0-b.b)*(1.0-s.b));}
vec3 blendSoftLight(vec3 b,vec3 s){
  return vec3(
    s.r<0.5?b.r-(1.0-2.0*s.r)*b.r*(1.0-b.r):b.r+(2.0*s.r-1.0)*(sqrt(b.r)-b.r),
    s.g<0.5?b.g-(1.0-2.0*s.g)*b.g*(1.0-b.g):b.g+(2.0*s.g-1.0)*(sqrt(b.g)-b.g),
    s.b<0.5?b.b-(1.0-2.0*s.b)*b.b*(1.0-b.b):b.b+(2.0*s.b-1.0)*(sqrt(b.b)-b.b));}
vec3 blendHardLight(vec3 b,vec3 s){return blendOverlay(s,b);}
vec3 blendColorDodge(vec3 b,vec3 s){return min(b/max(1.0-s,0.001),vec3(1.0));}
vec3 blendColorBurn(vec3 b,vec3 s){return 1.0-min((1.0-b)/max(s,0.001),vec3(1.0));}
vec3 blendDarken(vec3 b,vec3 s){return min(b,s);}
vec3 blendLighten(vec3 b,vec3 s){return max(b,s);}
vec3 blendDifference(vec3 b,vec3 s){return abs(b-s);}
vec3 blendExclusion(vec3 b,vec3 s){return b+s-2.0*b*s;}

vec3 applyBlend(int m,vec3 b,vec3 s){
  if(m==0)return blendNormal(b,s);
  if(m==1)return blendMultiply(b,s);
  if(m==2)return blendScreen(b,s);
  if(m==3)return blendOverlay(b,s);
  if(m==4)return blendSoftLight(b,s);
  if(m==5)return blendHardLight(b,s);
  if(m==6)return blendColorDodge(b,s);
  if(m==7)return blendColorBurn(b,s);
  if(m==8)return blendDarken(b,s);
  if(m==9)return blendLighten(b,s);
  if(m==10)return blendDifference(b,s);
  if(m==11)return blendExclusion(b,s);
  return s;
}

// Porter-Duff over (straight alpha)
vec4 over(vec4 src,vec4 dst){
  float a=src.a+dst.a*(1.0-src.a);
  if(a<0.001)return vec4(0.0);
  return vec4((src.rgb*src.a+dst.rgb*dst.a*(1.0-src.a))/a,a);
}

void main(){
  vec4 base=texture(u_base,v_uv);
  vec4 layer=texture(u_layer,v_uv);

  // Composite live scratch preview on top of layer texture
  if(u_hasScratch){
    vec4 scratch=texture(u_scratch,v_uv);
    if(u_isEraser){
      // Erase: reduce layer alpha by scratch coverage (scratch alpha = erase mask)
      layer.a *= (1.0 - scratch.a);
    } else if(scratch.a>0.001){
      // Brush paint: composite scratch over layer (premultiplied OVER)
      vec3 scrRgb=scratch.rgb/scratch.a;
      layer=over(vec4(scrRgb,scratch.a),layer);
    }
  }

  // Apply layer opacity
  layer.a*=u_opacity;

  // Apply blend mode to RGB
  vec3 blended=applyBlend(u_blendMode,base.rgb,layer.rgb);
  vec4 result=over(vec4(blended,layer.a),base);
  fragColor=result;
}`;

export class LayerCompositor {
  private engine: EngineCore;
  private docWidth: number;
  private docHeight: number;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;
  private fboA: FBO;
  private fboB: FBO;
  private adjustmentRenderer: AdjustmentRenderer;

  // Uniform locations
  private uBase: WebGLUniformLocation | null;
  private uLayer: WebGLUniformLocation | null;
  private uOpacity: WebGLUniformLocation | null;
  private uBlendMode: WebGLUniformLocation | null;
  private uScratch: WebGLUniformLocation | null;
  private uHasScratch: WebGLUniformLocation | null;
  private uIsEraser: WebGLUniformLocation | null;

  constructor(engine: EngineCore, docWidth: number, docHeight: number) {
    this.engine = engine;
    this.docWidth = docWidth;
    this.docHeight = docHeight;

    const { gl } = engine;
    this.program = engine.createProgram(VERT, FRAG);

    // Fullscreen quad VAO
    const positions = new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.fboA = engine.createFBO(docWidth, docHeight);
    this.fboB = engine.createFBO(docWidth, docHeight);
    this.adjustmentRenderer = new AdjustmentRenderer(engine);

    this.uBase      = gl.getUniformLocation(this.program, 'u_base');
    this.uLayer     = gl.getUniformLocation(this.program, 'u_layer');
    this.uOpacity   = gl.getUniformLocation(this.program, 'u_opacity');
    this.uBlendMode = gl.getUniformLocation(this.program, 'u_blendMode');
    this.uScratch   = gl.getUniformLocation(this.program, 'u_scratch');
    this.uHasScratch = gl.getUniformLocation(this.program, 'u_hasScratch');
    this.uIsEraser  = gl.getUniformLocation(this.program, 'u_isEraser');
  }

  /**
   * Composite all visible layers bottom-to-top over an opaque white base.
   * Returns the WebGLTexture containing the composited result.
   * CmaCanvas should pass this to engine.drawWithViewport().
   *
   * @param scratchTex  Live BrushEngine scratch texture (null when not painting)
   * @param scratchLayerId  Which layer the scratch belongs to
   */
  draw(
    layers: LayerState[],
    scratchTex: WebGLTexture | null,
    scratchLayerId: string,
    isEraserStroke = false,
  ): WebGLTexture {
    const { gl } = this.engine;
    gl.useProgram(this.program);

    // Initialize FBO-A with opaque white (the canvas background)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA.framebuffer);
    gl.viewport(0, 0, this.docWidth, this.docHeight);
    gl.clearColor(1, 1, 1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // Ping-pong: composite each visible layer onto the accumulated result
    let current = this.fboA; // accumulated result lives here
    let target  = this.fboB; // draw into here, then swap

    for (const layer of layers) {
      if (!layer.visible) continue;

      // Adjustment layer: transform accumulated result in-place, no texture needed
      if (layer.layerType === 'adjustment' && layer.adjustmentType) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        gl.viewport(0, 0, this.docWidth, this.docHeight);
        this.adjustmentRenderer.applyGpu(
          current, target,
          layer.adjustmentType,
          (layer.adjustmentParams ?? {}) as Record<string, unknown>,
        );
        [current, target] = [target, current];
        continue;
      }

      if (!layer.gpuTexture) continue;

      gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
      gl.viewport(0, 0, this.docWidth, this.docHeight);
      gl.disable(gl.BLEND); // shader handles all blending

      gl.uniform1i(this.uBase, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, current.texture);

      gl.uniform1i(this.uLayer, 1);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, layer.gpuTexture);

      gl.uniform1f(this.uOpacity, layer.opacity / 100);
      gl.uniform1i(this.uBlendMode, BLEND_MODE_INT[layer.blendMode] ?? 0);

      const hasScratch = scratchTex !== null && layer.id === scratchLayerId;
      gl.uniform1i(this.uHasScratch, hasScratch ? 1 : 0);
      gl.uniform1i(this.uIsEraser, hasScratch && isEraserStroke ? 1 : 0);
      if (hasScratch && scratchTex) {
        gl.uniform1i(this.uScratch, 2);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, scratchTex);
      }

      gl.bindVertexArray(this.vao);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);

      // Swap
      [current, target] = [target, current];
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.engine.canvas.width, this.engine.canvas.height);

    return current.texture; // final composited result
  }

  destroy(): void {
    const { gl } = this.engine;
    this.engine.destroyFBO(this.fboA);
    this.engine.destroyFBO(this.fboB);
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.vbo);
    this.adjustmentRenderer.destroy();
  }
}
