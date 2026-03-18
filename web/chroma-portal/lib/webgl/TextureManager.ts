/** Manages WebGL2 texture lifecycle — loading, uploading, and disposing */

export interface ManagedTexture {
  texture: WebGLTexture;
  width: number;
  height: number;
  isHalfFloat: boolean;
}

export class TextureManager {
  private gl: WebGL2RenderingContext;
  private textures = new Map<string, ManagedTexture>();
  private supportsHalfFloat: boolean;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    // Check for HALF_FLOAT render target support
    const ext = gl.getExtension('EXT_color_buffer_half_float');
    this.supportsHalfFloat = !!ext;
  }

  /** Load an image source (HTMLImageElement or HTMLCanvasElement) into a GPU texture */
  loadImage(id: string, image: HTMLImageElement | HTMLCanvasElement): ManagedTexture {
    const { gl } = this;

    // Release previous texture with this id
    this.release(id);

    const texture = gl.createTexture();
    if (!texture) throw new Error('Failed to create WebGL texture');

    gl.bindTexture(gl.TEXTURE_2D, texture);

    // Upload image source to GPU as RGBA8
    // (source data from Image/Canvas is always 8-bit; RGBA16F is used
    //  only for intermediate FBO passes where precision matters)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const managed: ManagedTexture = {
      texture,
      width: image.width,
      height: image.height,
      isHalfFloat: false,
    };

    this.textures.set(id, managed);
    return managed;
  }

  /** Create an empty texture for FBO rendering */
  createRenderTarget(id: string, width: number, height: number): ManagedTexture {
    const { gl } = this;
    this.release(id);

    const texture = gl.createTexture();
    if (!texture) throw new Error('Failed to create render target');

    gl.bindTexture(gl.TEXTURE_2D, texture);

    if (this.supportsHalfFloat) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const managed: ManagedTexture = { texture, width, height, isHalfFloat: this.supportsHalfFloat };
    this.textures.set(id, managed);
    return managed;
  }

  /** Upload raw Float32Array data as a 1D LUT texture */
  createLutTexture(id: string, data: Float32Array, size: number): ManagedTexture {
    const { gl } = this;
    this.release(id);

    const texture = gl.createTexture();
    if (!texture) throw new Error('Failed to create LUT texture');

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, size, 1, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const managed: ManagedTexture = { texture, width: size, height: 1, isHalfFloat: false };
    this.textures.set(id, managed);
    return managed;
  }

  /** Upload a 3D LUT texture (e.g., 33x33x33 for soft proofing) */
  create3DLutTexture(id: string, data: Float32Array, size: number): WebGLTexture {
    const { gl } = this;
    this.release(id);

    const texture = gl.createTexture();
    if (!texture) throw new Error('Failed to create 3D LUT texture');

    gl.bindTexture(gl.TEXTURE_3D, texture);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA32F, size, size, size, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const managed: ManagedTexture = { texture, width: size, height: size, isHalfFloat: false };
    this.textures.set(id, managed);
    return texture;
  }

  /** Load raw RGBA pixel data directly into a GPU texture (bypasses Canvas2D) */
  loadRawPixels(id: string, data: Uint8Array | Uint8ClampedArray, width: number, height: number): ManagedTexture {
    const { gl } = this;
    this.release(id);

    const texture = gl.createTexture();
    if (!texture) throw new Error('Failed to create WebGL texture');

    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);

    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const managed: ManagedTexture = { texture, width, height, isHalfFloat: false };
    this.textures.set(id, managed);
    return managed;
  }

  get(id: string): ManagedTexture | undefined {
    return this.textures.get(id);
  }

  release(id: string): void {
    const managed = this.textures.get(id);
    if (managed) {
      this.gl.deleteTexture(managed.texture);
      this.textures.delete(id);
    }
  }

  destroy(): void {
    for (const [id] of this.textures) {
      this.release(id);
    }
  }
}
