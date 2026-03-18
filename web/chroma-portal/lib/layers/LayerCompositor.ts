/** WebGL multi-pass layer compositor — renders stack bottom-to-top with blend mode shaders */

import type { Layer, LayerStack } from './LayerStack';
import { BLEND_MODE_INDEX } from './LayerStack';
import { BLEND_MODES_FRAG } from '../webgl/shaders/blendModes.glsl';
import { FULLSCREEN_VERTEX } from '../webgl/shaders';

export class LayerCompositor {
  private gl: WebGL2RenderingContext;
  private blendProgram: WebGLProgram | null = null;
  private compositeFBOs: WebGLFramebuffer[] = [];
  private compositeTextures: WebGLTexture[] = [];

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
  }

  /** Composite the layer stack, returning the final output texture */
  composite(
    stack: LayerStack,
    layerTextures: Map<string, WebGLTexture>,
    fullscreenVAO: WebGLVertexArrayObject,
    width: number,
    height: number,
  ): WebGLTexture | null {
    const layers = stack.getLayers().filter((l) => l.visible);
    if (layers.length === 0) return null;

    // Single layer — return its texture directly
    if (layers.length === 1 && layers[0].textureId) {
      return layerTextures.get(layers[0].textureId) ?? null;
    }

    const program = this.getBlendProgram();
    if (!program) return null;

    this.ensureFBOs(layers.length, width, height);
    const { gl } = this;

    let currentComposite: WebGLTexture | null = null;

    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const layerTex = layer.textureId ? layerTextures.get(layer.textureId) : null;

      if (i === 0) {
        // First layer is the base
        currentComposite = layerTex ?? null;
        continue;
      }

      if (!currentComposite || !layerTex) continue;

      // Render composite
      const fbo = this.compositeFBOs[i - 1];
      const outTex = this.compositeTextures[i - 1];

      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
      gl.useProgram(program);

      // Base texture
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, currentComposite);
      gl.uniform1i(gl.getUniformLocation(program, 'u_base'), 0);

      // Layer texture
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, layerTex);
      gl.uniform1i(gl.getUniformLocation(program, 'u_layer'), 1);

      // Uniforms
      gl.uniform1f(gl.getUniformLocation(program, 'u_opacity'), layer.opacity);
      gl.uniform1i(gl.getUniformLocation(program, 'u_blendMode'), BLEND_MODE_INDEX[layer.blendMode]);

      // Mask
      const hasMask = layer.maskEnabled && layer.maskTextureId;
      gl.uniform1i(gl.getUniformLocation(program, 'u_hasMask'), hasMask ? 1 : 0);

      gl.bindVertexArray(fullscreenVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.bindVertexArray(null);

      currentComposite = outTex;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return currentComposite;
  }

  private getBlendProgram(): WebGLProgram | null {
    if (this.blendProgram) return this.blendProgram;
    const { gl } = this;

    const vs = gl.createShader(gl.VERTEX_SHADER)!;
    gl.shaderSource(vs, FULLSCREEN_VERTEX);
    gl.compileShader(vs);

    const fs = gl.createShader(gl.FRAGMENT_SHADER)!;
    gl.shaderSource(fs, BLEND_MODES_FRAG);
    gl.compileShader(fs);

    const program = gl.createProgram()!;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('Blend program link failed:', gl.getProgramInfoLog(program));
      return null;
    }

    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this.blendProgram = program;
    return program;
  }

  private ensureFBOs(count: number, width: number, height: number): void {
    const { gl } = this;
    while (this.compositeFBOs.length < count) {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      this.compositeFBOs.push(fbo);
      this.compositeTextures.push(tex);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  destroy(): void {
    const { gl } = this;
    if (this.blendProgram) gl.deleteProgram(this.blendProgram);
    for (const fbo of this.compositeFBOs) gl.deleteFramebuffer(fbo);
    for (const tex of this.compositeTextures) gl.deleteTexture(tex);
    this.compositeFBOs = [];
    this.compositeTextures = [];
  }
}
