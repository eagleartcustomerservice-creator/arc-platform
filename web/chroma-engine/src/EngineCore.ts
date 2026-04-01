/**
 * EngineCore — minimal WebGL2 bootstrap for @arc/chroma-engine.
 *
 * Responsibilities:
 *   - Initialize a WebGL2 context with the required extensions
 *   - Compile and link shader programs
 *   - Manage a fullscreen quad VAO (shared by all passes)
 *   - Provide createFBO() for off-screen render targets
 *   - Drive a requestAnimationFrame render loop
 *   - Expose canvas-to-image-space coordinate mapping
 *
 * This class is NOT CMS-specific. It has no knowledge of adjustment ops,
 * LUTs, or CMS session data.
 */

import { TextureManager } from './TextureManager';
import { ViewportController } from './ViewportController';

// ── Vertex shader used by every fullscreen-quad pass ────────────
const FULLSCREEN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;
out vec2 v_texCoord;
void main() {
  v_texCoord = a_position * 0.5 + 0.5;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

// ── Passthrough fragment (copy a texture to screen / FBO) ───────
const PASSTHROUGH_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform mat4 u_transform;  // viewport transform (pan/zoom)
void main() {
  // Remap v_texCoord through inverse viewport transform to sample the source
  // texture at the correct image-space position.
  // u_transform maps image coords → NDC; we invert to get texcoord from screen.
  vec4 tc = u_transform * vec4(v_texCoord * 2.0 - 1.0, 0.0, 1.0);
  vec2 imgUV = tc.xy * 0.5 + 0.5;
  if (imgUV.x < 0.0 || imgUV.x > 1.0 || imgUV.y < 0.0 || imgUV.y > 1.0) {
    fragColor = vec4(0.12, 0.12, 0.12, 1.0); // canvas background
    return;
  }
  fragColor = texture(u_texture, imgUV);
}
`;

// ── Simple checkerboard for transparent-background canvases ────
const CHECKER_FRAG = `#version 300 es
precision mediump float;
in vec2 v_texCoord;
out vec4 fragColor;
void main() {
  float size = 0.025;
  float cx = floor(v_texCoord.x / size);
  float cy = floor(v_texCoord.y / size);
  float c = mod(cx + cy, 2.0) < 1.0 ? 0.85 : 0.75;
  fragColor = vec4(c, c, c, 1.0);
}
`;

export interface FBO {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

export class EngineCore {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly textures: TextureManager;
  readonly viewport: ViewportController;

  private quadVAO: WebGLVertexArrayObject;
  private quadVBO: WebGLBuffer;
  private passthroughProgram: WebGLProgram;
  private checkerProgram: WebGLProgram;
  private passthroughTransformLoc: WebGLUniformLocation | null = null;
  private passthroughTextureLoc: WebGLUniformLocation | null = null;

  private rafId: number | null = null;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 not supported');
    this.gl = gl;

    // Required extensions
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_float_linear');

    this.textures = new TextureManager(gl);
    this.viewport = new ViewportController();

    // Fullscreen quad (two triangles covering NDC -1..1)
    const positions = new Float32Array([
      -1, -1,   1, -1,  -1,  1,
      -1,  1,   1, -1,   1,  1,
    ]);
    const vao = gl.createVertexArray()!;
    const vbo = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    this.quadVAO = vao;
    this.quadVBO = vbo;

    this.passthroughProgram = this.createProgram(FULLSCREEN_VERT, PASSTHROUGH_FRAG);
    this.passthroughTransformLoc = gl.getUniformLocation(this.passthroughProgram, 'u_transform');
    this.passthroughTextureLoc = gl.getUniformLocation(this.passthroughProgram, 'u_texture');
    this.checkerProgram = this.createProgram(FULLSCREEN_VERT, CHECKER_FRAG);
  }

  // ── Program compilation ────────────────────────────────────────

  createProgram(vertSrc: string, fragSrc: string): WebGLProgram {
    const { gl } = this;

    const vert = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vert, vertSrc);
    gl.compileShader(vert);
    if (!gl.getShaderParameter(vert, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(vert);
      gl.deleteShader(vert);
      throw new Error(`Vertex shader compile error:\n${log}`);
    }

    const frag = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(frag, fragSrc);
    gl.compileShader(frag);
    if (!gl.getShaderParameter(frag, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(frag);
      gl.deleteShader(frag);
      throw new Error(`Fragment shader compile error:\n${log}`);
    }

    const program = gl.createProgram()!;
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    gl.deleteShader(vert);
    gl.deleteShader(frag);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      throw new Error(`Program link error:\n${log}`);
    }

    return program;
  }

  // ── FBO management ────────────────────────────────────────────

  createFBO(width: number, height: number): FBO {
    const { gl } = this;

    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    return { framebuffer, texture, width, height };
  }

  destroyFBO(fbo: FBO): void {
    this.gl.deleteFramebuffer(fbo.framebuffer);
    this.gl.deleteTexture(fbo.texture);
  }

  // ── Fullscreen quad draw ───────────────────────────────────────

  /**
   * Draw a texture to the current render target (screen or FBO) using the
   * passthrough shader, applying the viewport pan/zoom transform.
   */
  drawWithViewport(texture: WebGLTexture, docWidth: number, docHeight: number): void {
    const { gl } = this;
    const vp = this.viewport.getState();

    // ViewportController pan values are in CSS pixels; use CSS canvas dimensions.
    const dpr = window.devicePixelRatio || 1;
    const cssCw = this.canvas.width / dpr;
    const cssCh = this.canvas.height / dpr;

    // Derivation (Y points down in both screen and image space):
    //   screenNDC.x in [-1,1] → screenCSS.x = (screenNDC.x + 1) / 2 * cssCw
    //   docPx.x = (screenCSS.x - panX) / zoom
    //   docUV.x = docPx.x / docWidth
    //   docNDC.x = docUV.x * 2 - 1
    //
    // Combining: docNDC.x = scaleX * screenNDC.x + transX  where:
    //   scaleX = cssCw / (zoom * docWidth)
    //   transX = (cssCw - 2 * panX) / (zoom * docWidth) - 1
    const scaleX = cssCw / (vp.zoom * docWidth);
    const scaleY = cssCh / (vp.zoom * docHeight);
    const transX = (cssCw - 2 * vp.panX) / (vp.zoom * docWidth) - 1;
    const transY = (cssCh - 2 * vp.panY) / (vp.zoom * docHeight) - 1;

    // column-major mat4 (WebGL convention):
    // [ scaleX  0       0  transX ]
    // [ 0       scaleY  0  transY ]
    // [ 0       0       1  0      ]
    // [ 0       0       0  1      ]
    const m = new Float32Array([
      scaleX, 0,      0, 0,
      0,      scaleY, 0, 0,
      0,      0,      1, 0,
      transX, transY, 0, 1,
    ]);

    gl.useProgram(this.passthroughProgram);
    gl.uniformMatrix4fv(this.passthroughTransformLoc, false, m);
    gl.uniform1i(this.passthroughTextureLoc, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);

    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  /** Draw a simple checkerboard pattern (for transparent canvas backgrounds) */
  drawCheckerboard(): void {
    const { gl } = this;
    gl.useProgram(this.checkerProgram);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
  }

  // ── Render loop ───────────────────────────────────────────────

  /**
   * Start the render loop. The provided callback is called every frame.
   * It's the caller's responsibility to call gl.clear(), draw operations, etc.
   */
  startRenderLoop(onRender: () => void): void {
    const loop = () => {
      if (this.destroyed) return;
      onRender();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stopRenderLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  // ── Resize ─────────────────────────────────────────────────────

  resize(cssWidth: number, cssHeight: number): void {
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    this.viewport.setCanvasSize(cssWidth, cssHeight);
  }

  // ── Coordinate mapping ─────────────────────────────────────────

  /** Convert screen (CSS) coordinates to document pixel coordinates */
  screenToDoc(screenX: number, screenY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const vp = this.viewport.getState();
    // pan values are in CSS pixels; use CSS coordinates throughout
    const cssX = screenX - rect.left;
    const cssY = screenY - rect.top;
    return {
      x: (cssX - vp.panX) / vp.zoom,
      y: (cssY - vp.panY) / vp.zoom,
    };
  }

  // ── Cleanup ────────────────────────────────────────────────────

  destroy(): void {
    this.destroyed = true;
    this.stopRenderLoop();
    this.textures.destroy();
    this.gl.deleteVertexArray(this.quadVAO);
    this.gl.deleteBuffer(this.quadVBO);
    this.gl.deleteProgram(this.passthroughProgram);
    this.gl.deleteProgram(this.checkerProgram);
  }
}
