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
uniform vec2  u_dabCenter;  // 0..1 UV in doc space
uniform float u_radius;     // radius in 0..1 UV space
uniform float u_hardness;   // 0=soft, 1=hard
uniform vec4  u_color;      // RGBA premultiplied
uniform float u_flow;       // 0..1
void main() {
  float d = distance(v_texCoord, u_dabCenter);
  float edge = u_radius;
  float soft = edge * (1.0 - u_hardness);
  float alpha = 1.0 - smoothstep(edge - soft, edge, d);
  alpha *= u_flow;
  fragColor = vec4(u_color.rgb * alpha, alpha);
}
`;

export class BrushEngine {
  private engine: EngineCore;
  private docWidth: number;
  private docHeight: number;
  private paintFBO: ReturnType<EngineCore['createFBO']>;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;

  // Cached uniform locations
  private uDabCenter: WebGLUniformLocation | null;
  private uRadius: WebGLUniformLocation | null;
  private uHardness: WebGLUniformLocation | null;
  private uColor: WebGLUniformLocation | null;
  private uFlow: WebGLUniformLocation | null;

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

    this.uDabCenter = gl.getUniformLocation(this.program, 'u_dabCenter');
    this.uRadius    = gl.getUniformLocation(this.program, 'u_radius');
    this.uHardness  = gl.getUniformLocation(this.program, 'u_hardness');
    this.uColor     = gl.getUniformLocation(this.program, 'u_color');
    this.uFlow      = gl.getUniformLocation(this.program, 'u_flow');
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

  addDab(
    docX: number,
    docY: number,
    radiusPx: number,
    hardness: number,
    color: [number, number, number, number],
    flow: number,
    isEraser = false,
  ): void {
    const { gl } = this.engine;
    const uvX = docX / this.docWidth;
    const uvY = docY / this.docHeight;
    const uvR = radiusPx / Math.min(this.docWidth, this.docHeight);

    // Interpolate dabs along stroke for smooth lines
    const dabs: [number, number][] = [];
    if (this.lastDabPos) {
      const [lx, ly] = this.lastDabPos;
      const dist = Math.hypot(uvX - lx, uvY - ly);
      const spacing = uvR * 0.25;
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

    // Bind paint FBO
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.paintFBO.framebuffer);
    gl.viewport(0, 0, this.docWidth, this.docHeight);
    gl.enable(gl.BLEND);

    // Both brush and eraser accumulate dab coverage into the scratch FBO using
    // premultiplied-OVER blending. For the eraser the scratch alpha is later
    // used as an erase-mask by LayerCompositor rather than as a paint colour.
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.program);
    gl.uniform1f(this.uRadius, uvR);
    gl.uniform1f(this.uHardness, hardness / 100);
    gl.uniform1f(this.uFlow, flow / 100);

    const a = color[3] / 255;
    gl.uniform4f(this.uColor,
      color[0] / 255 * a,
      color[1] / 255 * a,
      color[2] / 255 * a,
      a,
    );

    gl.bindVertexArray(this.vao);
    for (const [cx, cy] of dabs) {
      gl.uniform2f(this.uDabCenter, cx, 1.0 - cy); // flip Y for GL
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Restore screen viewport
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
