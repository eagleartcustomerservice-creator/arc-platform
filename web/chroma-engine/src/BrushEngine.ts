// web/chroma-engine/src/BrushEngine.ts
import type { EngineCore } from './EngineCore';

const DAB_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_texCoord;
void main() {
  v_texCoord = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const DAB_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform vec2      u_dabCenter;
uniform float     u_radius;
uniform float     u_hardness;
uniform vec4      u_color;
uniform float     u_flow;
uniform float     u_tipAspect;
uniform float     u_tipAngle;
uniform sampler2D u_grain;
uniform float     u_grainDepth;
uniform float     u_grainScale;
uniform bool      u_hasGrain;

void main() {
  vec2 d = v_texCoord - u_dabCenter;
  float c = cos(-u_tipAngle);
  float s = sin(-u_tipAngle);
  vec2 dr = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  dr.y /= max(u_tipAspect, 0.01);
  float dist = length(dr);

  float edge = u_radius;
  float soft = edge * (1.0 - u_hardness);
  float alpha = 1.0 - smoothstep(edge - soft, edge, dist);
  alpha *= u_flow;

  if (u_hasGrain) {
    vec2 grainUv = v_texCoord * u_grainScale;
    float g = texture(u_grain, grainUv).r;
    alpha *= mix(1.0, g, u_grainDepth);
  }

  fragColor = vec4(u_color.rgb * alpha, alpha);
}
`;

export interface BrushDabParams {
  docX: number;
  docY: number;
  radiusPx: number;
  hardness: number;
  color: [number, number, number, number];
  flow: number;
  isEraser?: boolean;
  tipAspect?: number;      // 0.1–1.0, default 1.0 (circle)
  tipAngle?: number;       // degrees, default 0
  scatter?: number;        // px random offset per dab, default 0
  grainTexture?: WebGLTexture | null;
  grainScale?: number;     // UV scale for grain repeat, default 1.0
  grainDepth?: number;     // 0–1 blend weight, default 0
}

export class BrushEngine {
  private engine: EngineCore;
  private docWidth: number;
  private docHeight: number;
  private paintFBO: ReturnType<EngineCore['createFBO']>;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;

  private uDabCenter: WebGLUniformLocation | null;
  private uRadius: WebGLUniformLocation | null;
  private uHardness: WebGLUniformLocation | null;
  private uColor: WebGLUniformLocation | null;
  private uFlow: WebGLUniformLocation | null;
  private uTipAspect: WebGLUniformLocation | null;
  private uTipAngle: WebGLUniformLocation | null;
  private uGrain: WebGLUniformLocation | null;
  private uGrainDepth: WebGLUniformLocation | null;
  private uGrainScale: WebGLUniformLocation | null;
  private uHasGrain: WebGLUniformLocation | null;

  private lastDabPos: [number, number] | null = null;

  constructor(engine: EngineCore, docWidth: number, docHeight: number) {
    this.engine = engine;
    this.docWidth = docWidth;
    this.docHeight = docHeight;

    this.paintFBO = engine.createFBO(docWidth, docHeight);
    this.program = engine.createProgram(DAB_VERT, DAB_FRAG);

    const { gl } = engine;
    const positions = new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]);
    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.uDabCenter  = gl.getUniformLocation(this.program, 'u_dabCenter');
    this.uRadius     = gl.getUniformLocation(this.program, 'u_radius');
    this.uHardness   = gl.getUniformLocation(this.program, 'u_hardness');
    this.uColor      = gl.getUniformLocation(this.program, 'u_color');
    this.uFlow       = gl.getUniformLocation(this.program, 'u_flow');
    this.uTipAspect  = gl.getUniformLocation(this.program, 'u_tipAspect');
    this.uTipAngle   = gl.getUniformLocation(this.program, 'u_tipAngle');
    this.uGrain      = gl.getUniformLocation(this.program, 'u_grain');
    this.uGrainDepth = gl.getUniformLocation(this.program, 'u_grainDepth');
    this.uGrainScale = gl.getUniformLocation(this.program, 'u_grainScale');
    this.uHasGrain   = gl.getUniformLocation(this.program, 'u_hasGrain');
  }

  beginStroke(): void {
    const { gl } = this.engine;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.paintFBO.framebuffer);
    gl.viewport(0, 0, this.docWidth, this.docHeight);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.engine.canvas.width, this.engine.canvas.height);
    this.lastDabPos = null;
  }

  addDab(params: BrushDabParams): void {
    const { gl } = this.engine;
    const {
      docX, docY, radiusPx, hardness, color, flow,
      tipAspect = 1.0,
      tipAngle = 0,
      scatter = 0,
      grainTexture = null,
      grainScale = 1.0,
      grainDepth = 0,
    } = params;

    const uvX = docX / this.docWidth;
    const uvY = docY / this.docHeight;
    const uvR = radiusPx / Math.min(this.docWidth, this.docHeight);
    const uvScatter = scatter / Math.min(this.docWidth, this.docHeight);

    const spacing = uvR * 0.25;
    const dabs: [number, number][] = [];
    if (this.lastDabPos) {
      const [lx, ly] = this.lastDabPos;
      const dist = Math.hypot(uvX - lx, uvY - ly);
      if (dist > spacing) {
        const steps = Math.floor(dist / spacing);
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          dabs.push([lx + (uvX - lx) * t, ly + (uvY - ly) * t]);
        }
      }
    }
    dabs.push([uvX, uvY]);
    this.lastDabPos = [uvX, uvY];

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.paintFBO.framebuffer);
    gl.viewport(0, 0, this.docWidth, this.docHeight);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.program);
    gl.uniform1f(this.uRadius,    uvR);
    gl.uniform1f(this.uHardness,  hardness / 100);
    gl.uniform1f(this.uFlow,      flow / 100);
    gl.uniform1f(this.uTipAspect, tipAspect);
    gl.uniform1f(this.uTipAngle,  (tipAngle * Math.PI) / 180);
    gl.uniform1f(this.uGrainDepth, grainDepth);
    gl.uniform1f(this.uGrainScale, grainScale);
    gl.uniform1i(this.uHasGrain,   grainTexture ? 1 : 0);

    if (grainTexture) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, grainTexture);
      gl.uniform1i(this.uGrain, 0);
    }

    const a = color[3] / 255;
    gl.uniform4f(this.uColor,
      color[0] / 255 * a,
      color[1] / 255 * a,
      color[2] / 255 * a,
      a,
    );

    gl.bindVertexArray(this.vao);
    for (const [cx, cy] of dabs) {
      const sx = uvScatter > 0 ? (Math.random() - 0.5) * 2 * uvScatter : 0;
      const sy = uvScatter > 0 ? (Math.random() - 0.5) * 2 * uvScatter : 0;
      gl.uniform2f(this.uDabCenter, cx + sx, 1.0 - (cy + sy));
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const { canvas } = this.engine;
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  endStroke(): Uint8Array {
    const { gl } = this.engine;
    const { width, height, framebuffer } = this.paintFBO;
    const pixels = new Uint8Array(width * height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.lastDabPos = null;
    return pixels;
  }

  getTexture(): WebGLTexture {
    return this.paintFBO.texture;
  }

  restoreSnapshot(pixels: Uint8Array): void {
    const { gl } = this.engine;
    const { width, height, texture } = this.paintFBO;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  destroy(): void {
    const { gl } = this.engine;
    this.engine.destroyFBO(this.paintFBO);
    gl.deleteProgram(this.program);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.vbo);
  }
}
