// web/chroma-engine/src/TextureLayerRenderer.ts

export interface TextureLayerConfig {
  assetId:   string;
  scale:     number;   // e.g. 1.0 = natural size, 2.0 = 2x zoom
  offsetX:   number;   // 0.0–1.0 (UV offset)
  offsetY:   number;
}

const VERT = `#version 300 es
precision highp float;
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_tex;
uniform float u_scale;
uniform vec2  u_offset;
in vec2 v_uv;
out vec4 fragColor;
void main() {
  vec2 tiled = fract((v_uv + u_offset) * u_scale);
  fragColor = texture(u_tex, tiled);
}`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`Shader compile error: ${gl.getShaderInfoLog(s)}`);
  }
  return s;
}

export class TextureLayerRenderer {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private textures = new Map<string, WebGLTexture>();

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    const vs = compileShader(gl, gl.VERTEX_SHADER,   VERT);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
    }
    this.program = prog;
  }

  async loadTexture(assetId: string, imageUrl: string): Promise<void> {
    const { gl } = this;
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(`Failed to load texture: ${imageUrl}`));
      img.src = imageUrl;
    });
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    this.textures.set(assetId, tex);
  }

  hasTexture(assetId: string): boolean {
    return this.textures.has(assetId);
  }

  render(
    targetFBO: WebGLFramebuffer | null,
    config: TextureLayerConfig,
    quadVAO: WebGLVertexArrayObject,
  ): void {
    const { gl } = this;
    const tex = this.textures.get(config.assetId);
    if (!tex) return;

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFBO);
    gl.useProgram(this.program);

    const uTex    = gl.getUniformLocation(this.program, 'u_tex');
    const uScale  = gl.getUniformLocation(this.program, 'u_scale');
    const uOffset = gl.getUniformLocation(this.program, 'u_offset');

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(uTex, 0);
    gl.uniform1f(uScale, config.scale);
    gl.uniform2f(uOffset, config.offsetX, config.offsetY);

    gl.bindVertexArray(quadVAO);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  destroy(): void {
    const { gl } = this;
    this.textures.forEach(t => gl.deleteTexture(t));
    this.textures.clear();
    gl.deleteProgram(this.program);
  }
}
