/** Core WebGL2 rendering engine for Chroma Master Studio */

import { TextureManager, type ManagedTexture } from './TextureManager';
import { ViewportController } from './ViewportController';
import { ShaderPipeline } from './ShaderPipeline';
import type { CmsEditGraphOp, CmsEditGraph, CmsEditGraphV2, CmsAnyGraph } from '@arc/shared/lib/types';
import { isCmsEditGraphV2 } from '@arc/shared/lib/types';
import type { Layer } from '../layers/LayerStack';
import { PASSTHROUGH_VERTEX, PASSTHROUGH_FRAGMENT, FULLSCREEN_VERTEX } from './shaders';
import { DAB_VERTEX, DAB_FRAGMENT } from './shaders/dab.glsl';
import { CLONE_MASK_FRAGMENT, CLONE_COMPOSITE_FRAGMENT, CLONE_DAB_FRAGMENT } from './shaders/cloneStamp.glsl';
import { DODGE_BURN_DAB_FRAGMENT } from './shaders/dodgeBurn.glsl';
import { BRUSH_COMPOSITE_FRAG } from './shaders/brushComposite.glsl';
import { POISSON_BLEND_FRAG } from './shaders/poissonBlend.glsl';
import { getSourceToSrgbFloat32 } from '../color/primaryMatrix';

export class WebGLEngine {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext;
  readonly textures: TextureManager;
  readonly viewport: ViewportController;
  readonly pipeline: ShaderPipeline;

  private passthroughProgram: WebGLProgram;
  private quadVAO: WebGLVertexArrayObject;
  private quadPosBuf: WebGLBuffer;
  private fullscreenVAO: WebGLVertexArrayObject;
  private rafId: number | null = null;
  imageLoaded = false;
  destroyed = false;
  private renderCallbacks: Array<() => void> = [];
  private activeLayers: Layer[] = [];
  private activeLayerId: string | null = null;

  // Selection mask texture (for masked adjustments)
  private selectionMaskTexture: WebGLTexture | null = null;
  /** CPU-side copy of the selection mask for overlay rendering (image-space, row 0 = top) */
  selectionMaskData: Float32Array | null = null;
  selectionMaskWidth = 0;
  selectionMaskHeight = 0;

  // Scratch layer for paint ops
  private scratchLayerTexture: WebGLTexture | null = null;
  private scratchFBO: WebGLFramebuffer | null = null;
  scratchWidth = 0;
  scratchHeight = 0;

  /** Source image dimensions (set on load) */
  get sourceWidth(): number {
    return this.textures.get('source')?.width ?? 0;
  }
  get sourceHeight(): number {
    return this.textures.get('source')?.height ?? 0;
  }

  /**
   * Cached Canvas2D pixel data for selection tools.
   * Guarantees image-space RGBA8 without any WebGL readback ambiguity.
   */
  private sourcePixelCache: { data: Uint8ClampedArray; width: number; height: number } | null = null;

  // Analysis FBO: persistent 256×256 RGBA8 for histogram/waveform readback
  private static readonly ANALYSIS_SIZE = 256;
  private analysisFbo: WebGLFramebuffer | null = null;
  private analysisReadFbo: WebGLFramebuffer | null = null;
  private analysisTex: WebGLTexture | null = null;
  private analysisPixels: Uint8Array | null = null;

  // Selection readback FBO: full-res RGBA8 for selection tools (magic wand, quick select, etc.)
  private selectionReadFbo: WebGLFramebuffer | null = null;
  private selectionReadTex: WebGLTexture | null = null;
  private selectionReadW = 0;
  private selectionReadH = 0;

  // LUT texture caches (pinned artifact textures resolved from committed recipes)
  private curvesLutTexCache = new Map<string, WebGLTexture>();
  private hslLutTexCache = new Map<string, { tex: WebGLTexture; size: number; width: number; height: number }>();
  private lutFetchInFlight = new Map<string, Promise<void>>();

  // Dab rendering pipeline (programs are invalidated when shader sources change for HMR)
  private dabProgram: WebGLProgram | null = null;
  private dabProgramKey = '';
  private dabQuadVAO: WebGLVertexArrayObject | null = null;
  private compositeProgram: WebGLProgram | null = null;
  private compositeProgramKey = '';
  private cloneDabProgram: WebGLProgram | null = null;
  private cloneDabProgramKey = '';
  private dodgeBurnDabProgram: WebGLProgram | null = null;
  private dodgeBurnProgramKey = '';
  private poissonBlendProgram: WebGLProgram | null = null;
  /** True when the scratch FBO has uncommitted dab content (enables live preview) */
  private scratchHasContent = false;
  /** Blend mode for live scratch preview: 0=normal, 4=softLight (dodge/burn) */
  private scratchPreviewBlend = 0;
  /** True when scratch contains clone-stamp dabs (needs pipeline-aware preview) */
  private scratchIsClone = false;
  /** Cached temp texture + FBO for clone preview compositing (avoids alloc per frame) */
  private clonePreviewTex: WebGLTexture | null = null;
  private clonePreviewFBO: WebGLFramebuffer | null = null;
  private clonePreviewW = 0;
  private clonePreviewH = 0;
  private clonePreviewIsHalf = false;

  /**
   * Clone stamp snapshot: a frozen copy of the source texture taken at stroke
   * start. Clone dabs sample from this snapshot (so overlapping source/dest
   * areas don't cause feedback) and write directly to the source texture,
   * completely bypassing the scratch-FBO premultiplied-alpha pipeline.
   */
  private cloneSnapshotTex: WebGLTexture | null = null;
  private cloneSnapshotFBO: WebGLFramebuffer | null = null;
  /** FBO with source texture attached as color target for direct clone writes */
  private cloneDirectFBO: WebGLFramebuffer | null = null;
  /** True while a clone stroke is in progress */
  private cloneStrokeActive = false;
  /** R16F mask texture — accumulates peak dab alpha per pixel via MAX blending */
  private cloneMaskTex: WebGLTexture | null = null;
  private cloneMaskFBO: WebGLFramebuffer | null = null;
  /** Compiled clone composite program (linear-space blend) */
  private cloneCompositeProgram: WebGLProgram | null = null;
  private cloneCompositeProgramKey = '';
  /** Compiled clone mask-dab program */
  private cloneMaskDabProgram: WebGLProgram | null = null;
  private cloneMaskDabProgramKey = '';

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
    });
    if (!gl) throw new Error('WebGL2 not supported');
    this.gl = gl;

    // Extensions
    gl.getExtension('EXT_color_buffer_half_float');
    gl.getExtension('OES_texture_half_float_linear');
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');

    this.textures = new TextureManager(gl);
    this.viewport = new ViewportController();
    this.pipeline = new ShaderPipeline(gl, this.textures);

    // Create passthrough shader
    this.passthroughProgram = this.createProgram(PASSTHROUGH_VERTEX, PASSTHROUGH_FRAGMENT);

    // Create positioned quad VAO (for viewport rendering)
    const { vao: quadVAO, posBuf } = this.createQuadVAO();
    this.quadVAO = quadVAO;
    this.quadPosBuf = posBuf;

    // Create fullscreen quad VAO (for shader passes)
    this.fullscreenVAO = this.createFullscreenQuadVAO();

    // Attach viewport controller
    this.viewport.attach(canvas, () => this.render());
  }

  /** Load a proxy image from URL */
  async loadImage(url: string): Promise<void> {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to load proxy image'));
      img.src = url;
    });

    // Ensure canvas dimensions are measured before fit()
    this.measureCanvas();

    this.textures.loadImage('source', img);
    this.viewport.setImageSize(img.width, img.height);
    this.imageLoaded = true;
    this.cacheSourcePixels(img);

    // Initialize scratch layer
    this.initScratchLayer(img.width, img.height);

    this.viewport.fit();
    this.render();
  }

  /** Load image from HTMLImageElement or HTMLCanvasElement directly */
  loadImageElement(img: HTMLImageElement | HTMLCanvasElement): void {
    // Ensure canvas dimensions are measured before fit()
    this.measureCanvas();

    // Guard against images that exceed GPU max texture size
    const maxSize = this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number;
    let source: HTMLImageElement | HTMLCanvasElement = img;
    if (img.width > maxSize || img.height > maxSize) {
      console.warn(`[Studio] Image ${img.width}x${img.height} exceeds MAX_TEXTURE_SIZE (${maxSize}), downscaling`);
      source = this.downscaleToLimit(img, maxSize);
    }

    this.textures.loadImage('source', source);
    this.viewport.setImageSize(source.width, source.height);
    this.imageLoaded = true;
    this.cacheSourcePixels(source);
    this.initScratchLayer(source.width, source.height);
    this.viewport.fit();
    this.render();
  }

  /** Downscale an image/canvas so neither dimension exceeds limit */
  private downscaleToLimit(img: HTMLImageElement | HTMLCanvasElement, limit: number): HTMLCanvasElement {
    const scale = Math.min(limit / img.width, limit / img.height);
    const w = Math.floor(img.width * scale);
    const h = Math.floor(img.height * scale);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Cannot create 2D context for downscale');
    ctx.drawImage(img, 0, 0, w, h);
    return c;
  }

  /** Load raw RGBA pixel data directly (bypasses Canvas2D entirely) */
  loadRawPixels(data: Uint8Array | Uint8ClampedArray, width: number, height: number): void {
    this.measureCanvas();

    // Guard against images that exceed GPU max texture size
    const maxSize = this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE) as number;
    if (width > maxSize || height > maxSize) {
      console.warn(`[WebGL] Image ${width}x${height} exceeds MAX_TEXTURE_SIZE (${maxSize}), downscaling via canvas`);
      // Fall back to canvas-based downscale for oversized images
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const ctx = c.getContext('2d');
      if (ctx) {
        const id = new ImageData(new Uint8ClampedArray(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength), width, height);
        ctx.putImageData(id, 0, 0);
        this.loadImageElement(this.downscaleToLimit(c, maxSize));
        return;
      }
    }

    this.textures.loadRawPixels('source', data, width, height);
    this.viewport.setImageSize(width, height);
    this.imageLoaded = true;
    // Cache raw pixels directly (already image-space RGBA)
    this.sourcePixelCache = {
      data: new Uint8ClampedArray(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)),
      width, height,
    };
    this.initScratchLayer(width, height);
    this.viewport.fit();
    this.render();
  }

  /** Set the source image profile for correct linearization and primary conversion, then re-render */
  setSourceProfile(mode: 0 | 1 | 2): void {
    this.pipeline.setSourceProfile(mode);
    // Chain primary matrix: convert source primaries→sRGB
    const ws = ({ 0: 'sRGB', 1: 'AdobeRGB1998', 2: 'ProPhotoRGB' } as const)[mode];
    this.pipeline.setPrimaryMatrix(getSourceToSrgbFloat32(ws));
    this.render();
  }

  /** Update edit ops and re-render (instant, no backend round-trip) */
  updateOps(ops: CmsEditGraphOp[]): void {
    this.pipeline.setOps(ops);
    this.render();
  }

  /** Update active layers for compositor and re-render */
  updateLayers(layers: Layer[]): void {
    this.activeLayers = layers;
    this.render();
  }

  /** Set render view mode for QA solo inspection */
  setRenderViewMode(mode: 'normal' | 'solo_isolate' | 'solo_effect'): void {
    this.pipeline.setRenderViewMode(mode);
    this.render();
  }

  /** Set the active layer ID (used by solo view modes when no explicit solo flag) */
  setActiveLayerId(id: string | null): void {
    this.activeLayerId = id;
  }

  /** Configure delta viewer (mode + gain) and re-render */
  setDeltaView(opts: { mode?: 'abs' | 'signed' | 'luma' | 'chroma'; gain?: number }): void {
    this.pipeline.setDeltaView(opts);
    this.render();
  }

  /**
   * Unified graph update: sets ops + layers from a CmsAnyGraph and re-renders.
   * Consolidates updateOps + updateLayers into a single call.
   */
  updateGraph(graph: CmsAnyGraph, layers?: Layer[]): void {
    if (isCmsEditGraphV2(graph)) {
      this.pipeline.setOps(graph.base_ops);
    } else {
      this.pipeline.setOps(graph.ops);
    }
    if (layers) {
      this.activeLayers = layers;
    }

    // Push current LUT bindings immediately (shader skips stages if missing)
    this.pipeline.setLutBindings({
      curves: this.curvesLutTexCache,
      hsl: this.hslLutTexCache,
    });

    // Async load any missing LUTs, then repaint
    void this.ensureLutsLoaded(graph);

    this.render();
  }

  /**
   * Convert screen (client) coordinates to normalized image coordinates [0..1].
   * Returns null if no image is loaded or pointer is outside image bounds.
   */
  screenToImageNorm(clientX: number, clientY: number): { x01: number; y01: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const { panX, panY, zoom, imageWidth, imageHeight } = this.viewport.getState();
    if (!imageWidth || !imageHeight || !zoom) return null;

    const canvasX = clientX - rect.left;
    const canvasY = clientY - rect.top;
    const imgX = (canvasX - panX) / zoom;
    const imgY = (canvasY - panY) / zoom;

    // Hit test inside image bounds
    if (imgX < 0 || imgY < 0 || imgX > imageWidth || imgY > imageHeight) return null;

    return {
      x01: imgX / imageWidth,
      y01: imgY / imageHeight,
    };
  }

  /**
   * Get a 64×64 PNG data URL thumbnail of a layer's mask.
   * Returns null if the layer has no rendered mask texture.
   */
  getLayerMaskThumbnail(layer: Layer): string | null {
    const source = this.textures.get('source');
    if (!source) return null;
    return this.pipeline.getMaskThumbnailDataUrl(layer, source.width, source.height);
  }

  /** Configure mask view overlay (UI-only diagnostic) and re-render */
  setMaskView(opts: {
    enabled: boolean;
    opacity?: number;
    layerId?: string | null;
    mode?: 'final' | 'add' | 'sub';
    edge?: boolean;
    showAll?: boolean;
  }): void {
    this.pipeline.setMaskView(opts);
    this.render();
  }

  /** Set selection mask for masked adjustments */
  /**
   * Set a selection mask for visualization (marching ants) only.
   * Does NOT feed the mask into the shader pipeline — tonal adjustments
   * remain unaffected. Use setSelectionMaskWithPipeline() to also
   * constrain shader adjustments to the masked region.
   */
  setSelectionMask(mask: Float32Array | null, width: number, height: number): void {
    const { gl } = this;
    if (this.selectionMaskTexture) {
      gl.deleteTexture(this.selectionMaskTexture);
      this.selectionMaskTexture = null;
    }
    // Store a copy for CPU-side readback (marching ants overlay)
    this.selectionMaskData = mask ? new Float32Array(mask) : null;
    this.selectionMaskWidth = width;
    this.selectionMaskHeight = height;

    // Clear any previous pipeline mask so tonal shaders aren't constrained
    this.pipeline.setSelectionMask(null);
    this.render();
  }

  /**
   * Set a selection mask that also constrains the shader pipeline.
   * Use for gradient fills, masked adjustments, etc. where the effect
   * should only apply within the masked region.
   */
  setSelectionMaskWithPipeline(mask: Float32Array | null, width: number, height: number): void {
    const { gl } = this;
    if (this.selectionMaskTexture) {
      gl.deleteTexture(this.selectionMaskTexture);
      this.selectionMaskTexture = null;
    }
    this.selectionMaskData = mask ? new Float32Array(mask) : null;
    this.selectionMaskWidth = width;
    this.selectionMaskHeight = height;

    if (mask) {
      // Freeze the current pipeline output BEFORE setting the mask.
      // This snapshot becomes the "base" for mask compositing, so creating a
      // selection has zero visual impact — only subsequent slider changes are masked.
      const source = this.textures.get('source');
      if (source) {
        const currentOutput = this.pipeline.getOutputTexture() ?? source.texture;
        this.pipeline.freezeBase(currentOutput, source.width, source.height);
      }

      const tex = gl.createTexture();
      if (!tex) return;
      // Convert float mask (0.0–1.0) to unsigned byte (0–255) for R8 texture.
      // R8 is universally supported without extensions; R32F + LINEAR filtering
      // requires OES_texture_float_linear which isn't available on all GPUs.
      const u8 = new Uint8Array(mask.length);
      for (let i = 0; i < mask.length; i++) {
        u8[i] = Math.round(Math.min(1, Math.max(0, mask[i])) * 255);
      }
      // Bind on dedicated unit to avoid overwriting the source texture on TEXTURE0
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, width, height, 0, gl.RED, gl.UNSIGNED_BYTE, u8);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.activeTexture(gl.TEXTURE0);
      this.selectionMaskTexture = tex;
    }
    this.pipeline.setSelectionMask(this.selectionMaskTexture);
    this.render();
  }

  /** Initialize scratch layer for paint ops */
  private initScratchLayer(width: number, height: number): void {
    const { gl } = this;
    if (this.scratchLayerTexture) gl.deleteTexture(this.scratchLayerTexture);
    if (this.scratchFBO) gl.deleteFramebuffer(this.scratchFBO);

    const tex = gl.createTexture();
    if (!tex) return;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.scratchLayerTexture = tex;
    this.scratchWidth = width;
    this.scratchHeight = height;

    const fbo = gl.createFramebuffer();
    if (!fbo) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    // Clear scratch layer to transparent
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.scratchFBO = fbo;
  }

  /** Get the scratch layer FBO for painting */
  getScratchFBO(): WebGLFramebuffer | null {
    return this.scratchFBO;
  }

  /** Get the scratch layer texture */
  getScratchTexture(): WebGLTexture | null {
    return this.scratchLayerTexture;
  }

  /** Paint an array of dabs into the scratch FBO */
  paintDabs(dabs: Array<{ x: number; y: number; size: number; opacity: number }>, color: [number, number, number], hardness: number): void {
    const { gl } = this;
    if (!this.scratchFBO) return;

    // Lazily compile dab shader + quad (re-compiles if source changed, e.g. HMR)
    const dabKey = DAB_VERTEX + DAB_FRAGMENT;
    if (!this.dabProgram || this.dabProgramKey !== dabKey) {
      if (this.dabProgram) gl.deleteProgram(this.dabProgram);
      this.dabProgram = this.createProgram(DAB_VERTEX, DAB_FRAGMENT);
      this.dabProgramKey = dabKey;
    }
    if (!this.dabQuadVAO) {
      this.dabQuadVAO = this.createDabQuadVAO();
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scratchFBO);
    gl.viewport(0, 0, this.scratchWidth, this.scratchHeight);
    gl.enable(gl.BLEND);
    // Max blending: max(src, dst) for alpha prevents over-darkening on overlapping dabs within a single stroke
    // Premultiplied-over compositing: dab shaders output premultiplied alpha
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.blendEquation(gl.FUNC_ADD);

    gl.useProgram(this.dabProgram);

    const resLoc = gl.getUniformLocation(this.dabProgram, 'u_resolution');
    const centerLoc = gl.getUniformLocation(this.dabProgram, 'u_dabCenter');
    const radiusLoc = gl.getUniformLocation(this.dabProgram, 'u_dabRadius');
    const colorLoc = gl.getUniformLocation(this.dabProgram, 'u_color');
    const opacityLoc = gl.getUniformLocation(this.dabProgram, 'u_opacity');
    const hardnessLoc = gl.getUniformLocation(this.dabProgram, 'u_hardness');

    gl.uniform2f(resLoc, this.scratchWidth, this.scratchHeight);
    gl.uniform3f(colorLoc, color[0], color[1], color[2]);
    gl.uniform1f(hardnessLoc, hardness);

    gl.bindVertexArray(this.dabQuadVAO);

    for (const dab of dabs) {
      gl.uniform2f(centerLoc, dab.x, dab.y);
      gl.uniform1f(radiusLoc, dab.size / 2);
      gl.uniform1f(opacityLoc, dab.opacity);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.scratchHasContent = true;
    this.scratchPreviewBlend = 0;
    this.render();
  }

  /**
   * Paint clone stamp dabs — mask-accumulate + linear-space composite.
   *
   * Two-pass approach that eliminates gamma-space blending artefacts:
   *
   * Pass 1: Render dab alpha falloff to an R16F mask using MAX blending.
   *         Each pixel stores the peak opacity from all overlapping dabs.
   *
   * Pass 2: Fullscreen composite reads the frozen snapshot at source and
   *         dest UVs, linearises both (pow 2.2), blends using mask alpha,
   *         then re-encodes to sRGB (pow 1/2.2).  Hardware blending is
   *         OFF — the shader writes final pixel values directly.
   *
   * Because the composite always reads the snapshot (frozen at stroke
   * start), re-running the composite after each batch is idempotent for
   * unchanged mask pixels and produces progressively correct results as
   * new dabs accumulate.
   */
  paintCloneDabs(
    dabs: Array<{ x: number; y: number; size: number; opacity: number }>,
    sourceOffset: { x: number; y: number },
    hardness: number,
  ): void {
    const { gl } = this;
    const source = this.textures.get('source');
    if (!source) return;

    const w = source.width;
    const h = source.height;

    // ── Snapshot + mask on first dab batch of stroke ─────────────────
    if (!this.cloneStrokeActive) {
      this.cloneStrokeActive = true;

      // Create/resize snapshot texture (RGBA8 to match source exactly)
      if (!this.cloneSnapshotTex) {
        this.cloneSnapshotTex = gl.createTexture()!;
        this.cloneSnapshotFBO = gl.createFramebuffer()!;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.cloneSnapshotTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloneSnapshotFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.cloneSnapshotTex, 0);

      // Blit source → snapshot (bit-exact same-format copy)
      if (!this.cloneDirectFBO) {
        this.cloneDirectFBO = gl.createFramebuffer()!;
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.cloneDirectFBO);
      gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, source.texture, 0);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.cloneSnapshotFBO);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

      // Create/resize R16F mask texture — cleared to 0
      if (!this.cloneMaskTex) {
        this.cloneMaskTex = gl.createTexture()!;
        this.cloneMaskFBO = gl.createFramebuffer()!;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.cloneMaskTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloneMaskFBO);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.cloneMaskTex, 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    // ── Pass 1: render dab alpha to mask via MAX blending ────────────
    const maskKey = DAB_VERTEX + CLONE_MASK_FRAGMENT;
    if (!this.cloneMaskDabProgram || this.cloneMaskDabProgramKey !== maskKey) {
      if (this.cloneMaskDabProgram) gl.deleteProgram(this.cloneMaskDabProgram);
      this.cloneMaskDabProgram = this.createProgram(DAB_VERTEX, CLONE_MASK_FRAGMENT);
      this.cloneMaskDabProgramKey = maskKey;
    }
    if (!this.dabQuadVAO) {
      this.dabQuadVAO = this.createDabQuadVAO();
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloneMaskFBO);
    gl.viewport(0, 0, w, h);

    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MAX);              // keep peak alpha
    gl.blendFunc(gl.ONE, gl.ONE);          // passthrough for MAX

    gl.useProgram(this.cloneMaskDabProgram);

    const mResLoc = gl.getUniformLocation(this.cloneMaskDabProgram, 'u_resolution');
    const mCenterLoc = gl.getUniformLocation(this.cloneMaskDabProgram, 'u_dabCenter');
    const mRadiusLoc = gl.getUniformLocation(this.cloneMaskDabProgram, 'u_dabRadius');
    const mOpacityLoc = gl.getUniformLocation(this.cloneMaskDabProgram, 'u_opacity');
    const mHardnessLoc = gl.getUniformLocation(this.cloneMaskDabProgram, 'u_hardness');

    gl.uniform2f(mResLoc, w, h);
    gl.uniform1f(mHardnessLoc, hardness);

    gl.bindVertexArray(this.dabQuadVAO);
    for (const dab of dabs) {
      gl.uniform2f(mCenterLoc, dab.x, dab.y);
      gl.uniform1f(mRadiusLoc, dab.size / 2);
      gl.uniform1f(mOpacityLoc, dab.opacity);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    gl.bindVertexArray(null);

    gl.disable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ── Pass 2: linear-space composite (snapshot + mask → source) ────
    const compKey = FULLSCREEN_VERTEX + CLONE_COMPOSITE_FRAGMENT;
    if (!this.cloneCompositeProgram || this.cloneCompositeProgramKey !== compKey) {
      if (this.cloneCompositeProgram) gl.deleteProgram(this.cloneCompositeProgram);
      this.cloneCompositeProgram = this.createProgram(FULLSCREEN_VERTEX, CLONE_COMPOSITE_FRAGMENT);
      this.cloneCompositeProgramKey = compKey;
    }

    // Write directly to source — no hardware blending
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloneDirectFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, source.texture, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);

    gl.useProgram(this.cloneCompositeProgram);

    const cSnapshotLoc = gl.getUniformLocation(this.cloneCompositeProgram, 'u_snapshot');
    const cMaskLoc = gl.getUniformLocation(this.cloneCompositeProgram, 'u_mask');
    const cOffsetLoc = gl.getUniformLocation(this.cloneCompositeProgram, 'u_sourceOffset');

    gl.uniform2f(cOffsetLoc, sourceOffset.x / w, sourceOffset.y / h);

    // Texture unit 0 = snapshot, unit 1 = mask
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.cloneSnapshotTex);
    gl.uniform1i(cSnapshotLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.cloneMaskTex);
    gl.uniform1i(cMaskLoc, 1);

    gl.bindVertexArray(this.fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Re-render — the pipeline processes the now-modified source uniformly.
    this.render();
  }

  /**
   * Paint healing brush dabs into the SCRATCH layer (not direct to source).
   * Healing brush still uses the scratch → Poisson blend → composeScratch path
   * because it needs to seamlessly blend the cloned content with the destination.
   */
  paintHealDabs(
    dabs: Array<{ x: number; y: number; size: number; opacity: number }>,
    sourceOffset: { x: number; y: number },
    hardness: number,
  ): void {
    const { gl } = this;
    if (!this.scratchFBO) return;

    const source = this.textures.get('source');
    if (!source) return;

    // Lazily compile clone dab shader (same shader, just writes to scratch FBO)
    const cloneKey = DAB_VERTEX + CLONE_DAB_FRAGMENT;
    if (!this.cloneDabProgram || this.cloneDabProgramKey !== cloneKey) {
      if (this.cloneDabProgram) gl.deleteProgram(this.cloneDabProgram);
      this.cloneDabProgram = this.createProgram(DAB_VERTEX, CLONE_DAB_FRAGMENT);
      this.cloneDabProgramKey = cloneKey;
    }
    if (!this.dabQuadVAO) {
      this.dabQuadVAO = this.createDabQuadVAO();
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scratchFBO);
    gl.viewport(0, 0, this.scratchWidth, this.scratchHeight);
    gl.enable(gl.BLEND);
    // Straight-alpha for scratch accumulation (shader outputs non-premultiplied)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.blendEquation(gl.FUNC_ADD);

    gl.useProgram(this.cloneDabProgram);

    const resLoc = gl.getUniformLocation(this.cloneDabProgram, 'u_resolution');
    const centerLoc = gl.getUniformLocation(this.cloneDabProgram, 'u_dabCenter');
    const radiusLoc = gl.getUniformLocation(this.cloneDabProgram, 'u_dabRadius');
    const opacityLoc = gl.getUniformLocation(this.cloneDabProgram, 'u_opacity');
    const hardnessLoc = gl.getUniformLocation(this.cloneDabProgram, 'u_hardness');
    const sourceLoc = gl.getUniformLocation(this.cloneDabProgram, 'u_source');
    const offsetLoc = gl.getUniformLocation(this.cloneDabProgram, 'u_sourceOffset');

    gl.uniform2f(resLoc, this.scratchWidth, this.scratchHeight);
    gl.uniform1f(hardnessLoc, hardness);
    gl.uniform2f(offsetLoc, sourceOffset.x / this.scratchWidth, sourceOffset.y / this.scratchHeight);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source.texture);
    gl.uniform1i(sourceLoc, 0);

    gl.bindVertexArray(this.dabQuadVAO);

    for (const dab of dabs) {
      gl.uniform2f(centerLoc, dab.x, dab.y);
      gl.uniform1f(radiusLoc, dab.size / 2);
      gl.uniform1f(opacityLoc, dab.opacity);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.scratchHasContent = true;
    this.scratchPreviewBlend = 0;
    this.scratchIsClone = true;
    this.render();
  }

  /**
   * Compose scratch layer with Poisson blending for healing brush.
   * Runs N Jacobi iterations to seamlessly blend cloned content with the destination.
   */
  composeScratchWithPoissonBlend(iterations = 8): void {
    const { gl } = this;
    if (!this.scratchLayerTexture) return;

    const source = this.textures.get('source');
    if (!source) return;

    const w = source.width;
    const h = source.height;

    // Lazily compile Poisson blend shader
    if (!this.poissonBlendProgram) {
      this.poissonBlendProgram = this.createProgram(FULLSCREEN_VERTEX, POISSON_BLEND_FRAG);
    }

    // We need the clone result (scratch) as source, and the current image as target.
    // Ping-pong between two textures for Jacobi iterations.
    const createTempTex = (): WebGLTexture => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    };

    const texA = createTempTex();
    const texB = createTempTex();
    const fboA = gl.createFramebuffer()!;
    const fboB = gl.createFramebuffer()!;

    gl.bindFramebuffer(gl.FRAMEBUFFER, fboA);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texA, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboB);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texB, 0);

    // Copy base image into texA as initial solution
    const baseFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, baseFbo);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, source.texture, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fboA);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.deleteFramebuffer(baseFbo);

    gl.useProgram(this.poissonBlendProgram);
    gl.uniform2f(gl.getUniformLocation(this.poissonBlendProgram, 'u_resolution'), w, h);

    // u_source = scratch (clone result), u_mask = scratch alpha, u_target = ping-pong
    const srcLoc = gl.getUniformLocation(this.poissonBlendProgram, 'u_source');
    const tgtLoc = gl.getUniformLocation(this.poissonBlendProgram, 'u_target');
    const maskLoc = gl.getUniformLocation(this.poissonBlendProgram, 'u_mask');
    const iterLoc = gl.getUniformLocation(this.poissonBlendProgram, 'u_iteration');

    gl.bindVertexArray(this.fullscreenVAO);

    for (let i = 0; i < iterations; i++) {
      const readTex = i % 2 === 0 ? texA : texB;
      const writeFbo = i % 2 === 0 ? fboB : fboA;

      gl.bindFramebuffer(gl.FRAMEBUFFER, writeFbo);
      gl.viewport(0, 0, w, h);

      // Bind scratch as source (clone-painted content)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.scratchLayerTexture);
      gl.uniform1i(srcLoc, 0);

      // Bind current solution as target
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, readTex);
      gl.uniform1i(tgtLoc, 1);

      // Bind scratch as mask (alpha channel)
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.scratchLayerTexture);
      gl.uniform1i(maskLoc, 2);

      gl.uniform1i(iterLoc, i);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.bindVertexArray(null);

    // The final result is in the last-written texture
    const resultTex = iterations % 2 === 0 ? texA : texB;

    // Copy result back to source texture
    const copyFboRead = gl.createFramebuffer()!;
    const copyFboWrite = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, copyFboRead);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, resultTex, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, copyFboWrite);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, source.texture, 0);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

    // Cleanup
    gl.deleteFramebuffer(copyFboRead);
    gl.deleteFramebuffer(copyFboWrite);
    gl.deleteFramebuffer(fboA);
    gl.deleteFramebuffer(fboB);
    gl.deleteTexture(texA);
    gl.deleteTexture(texB);

    // Clear scratch
    this.clearScratch();
    this.render();
  }

  /**
   * Paint dodge/burn dabs with tonal range filtering.
   * Reads destination luminance to weight the dodge/burn effect per tonal range.
   */
  paintDodgeBurnDabs(
    dabs: Array<{ x: number; y: number; size: number; opacity: number }>,
    mode: 'dodge' | 'burn',
    range: 'shadows' | 'midtones' | 'highlights',
    exposure: number,
    hardness: number,
  ): void {
    const { gl } = this;
    if (!this.scratchFBO) return;

    const source = this.textures.get('source');
    if (!source) return;

    // Lazily compile dodge/burn shader (re-compiles if source changed, e.g. HMR)
    const dbKey = DAB_VERTEX + DODGE_BURN_DAB_FRAGMENT;
    if (!this.dodgeBurnDabProgram || this.dodgeBurnProgramKey !== dbKey) {
      if (this.dodgeBurnDabProgram) gl.deleteProgram(this.dodgeBurnDabProgram);
      this.dodgeBurnDabProgram = this.createProgram(DAB_VERTEX, DODGE_BURN_DAB_FRAGMENT);
      this.dodgeBurnProgramKey = dbKey;
    }
    if (!this.dabQuadVAO) {
      this.dabQuadVAO = this.createDabQuadVAO();
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scratchFBO);
    gl.viewport(0, 0, this.scratchWidth, this.scratchHeight);
    gl.enable(gl.BLEND);
    // Premultiplied-over compositing: dab shaders output premultiplied alpha
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.blendEquation(gl.FUNC_ADD);

    gl.useProgram(this.dodgeBurnDabProgram);

    const resLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_resolution');
    const centerLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_dabCenter');
    const radiusLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_dabRadius');
    const opacityLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_opacity');
    const hardnessLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_hardness');
    const sourceLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_source');
    const exposureLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_exposure');
    const modeLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_mode');
    const rangeLoc = gl.getUniformLocation(this.dodgeBurnDabProgram, 'u_range');

    gl.uniform2f(resLoc, this.scratchWidth, this.scratchHeight);
    gl.uniform1f(hardnessLoc, hardness);
    gl.uniform1f(exposureLoc, exposure / 100);
    gl.uniform1i(modeLoc, mode === 'dodge' ? 0 : 1);
    gl.uniform1i(rangeLoc, range === 'shadows' ? 0 : range === 'midtones' ? 1 : 2);

    // Bind source image texture for luminance sampling
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source.texture);
    gl.uniform1i(sourceLoc, 0);

    gl.bindVertexArray(this.dabQuadVAO);

    for (const dab of dabs) {
      gl.uniform2f(centerLoc, dab.x, dab.y);
      gl.uniform1f(radiusLoc, dab.size / 2);
      gl.uniform1f(opacityLoc, dab.opacity);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
    gl.blendEquation(gl.FUNC_ADD);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.scratchHasContent = true;
    this.scratchPreviewBlend = 4; // softLight for dodge/burn
    this.render();
  }

  /** Cache source image pixels via Canvas2D (guaranteed image-space, no WebGL ambiguity) */
  private cacheSourcePixels(img: HTMLImageElement | HTMLCanvasElement): void {
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0);
    const imageData = ctx.getImageData(0, 0, img.width, img.height);
    this.sourcePixelCache = { data: imageData.data, width: img.width, height: img.height };
  }

  /**
   * Read full-resolution pixel data from the cached source.
   * Returns RGBA Uint8Array in image-space order (row 0 = top of image).
   * Uses Canvas2D cache — zero WebGL readback ambiguity.
   */
  readFullPixels(): Uint8Array | null {
    if (!this.sourcePixelCache) return null;
    return new Uint8Array(this.sourcePixelCache.data.buffer.slice(
      this.sourcePixelCache.data.byteOffset,
      this.sourcePixelCache.data.byteOffset + this.sourcePixelCache.data.byteLength,
    ));
  }

  /** Clear the scratch FBO to transparent (call at start of each new stroke) */
  clearScratch(): void {
    const { gl } = this;
    if (!this.scratchFBO) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.scratchFBO);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.scratchHasContent = false;
    this.scratchPreviewBlend = 0;
    this.scratchIsClone = false;
    // End any active clone stroke (snapshot can be reused next stroke)
    this.cloneStrokeActive = false;
    // Clear clone mask if it exists (ready for next stroke)
    if (this.cloneMaskFBO) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.cloneMaskFBO);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  /** Composite scratch layer onto the pipeline output using brush composite shader */
  composeScratch(blendMode: number): void {
    const { gl } = this;
    if (!this.scratchLayerTexture) return;

    const source = this.textures.get('source');
    if (!source) return;

    // Always composite against the raw source texture (not pipeline output).
    // The result is blitted back into the source, then render() re-runs the
    // pipeline on it. Using the pipeline output here would double-apply edits
    // (WB, levels, curves etc.) to the painted region, causing color shifts.
    const baseTex = source.texture;
    const w = source.width;
    const h = source.height;

    // Lazily compile composite shader (re-compiles if source changed, e.g. HMR)
    const compKey = FULLSCREEN_VERTEX + BRUSH_COMPOSITE_FRAG;
    if (!this.compositeProgram || this.compositeProgramKey !== compKey) {
      if (this.compositeProgram) gl.deleteProgram(this.compositeProgram);
      this.compositeProgram = this.createProgram(FULLSCREEN_VERTEX, BRUSH_COMPOSITE_FRAG);
      this.compositeProgramKey = compKey;
    }

    // We need an extra FBO to write the composite result; use a temp approach:
    // Render composite into scratch, then copy back. Instead, blit into source texture.
    // Actually: render into a temp FBO, then swap the pipeline output.
    // Simplest approach for Phase 1: read scratch + base, composite, write to source.

    // Create temp texture + FBO for composite output.
    // Match the source texture format (RGBA8) so the blit back is a same-format
    // copy — avoids GPU-specific float→unorm rounding that can darken by 1-2 LSB.
    const srcIsHalf = source.isHalfFloat;
    const tmpTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tmpTex);
    if (srcIsHalf) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const tmpFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tmpTex, 0);
    gl.viewport(0, 0, w, h);

    // Ensure blend is disabled — the composite shader handles alpha math internally.
    // Stale blend state from the pipeline can cause darkening on some paths.
    gl.disable(gl.BLEND);

    gl.useProgram(this.compositeProgram);

    // Bind base image
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, baseTex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_base'), 0);

    // Bind scratch (brush strokes)
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.scratchLayerTexture);
    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_brush'), 1);

    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_blendMode'), blendMode);

    gl.bindVertexArray(this.fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // Copy composite result back into the source texture so subsequent ops chain correctly
    // Use blitFramebuffer: read from tmpFbo, write to source
    const srcFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, tmpFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, srcFbo);
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, source!.texture, 0);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

    // Cleanup temp resources
    gl.deleteFramebuffer(tmpFbo);
    gl.deleteFramebuffer(srcFbo);
    gl.deleteTexture(tmpTex);

    // Clear scratch after compositing
    this.clearScratch();

    // Re-render with updated source
    this.render();
  }

  /** Create a simple quad VAO for dab rendering (-1..1) */
  private createDabQuadVAO(): WebGLVertexArrayObject {
    const { gl } = this;
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('Failed to create dab quad VAO');
    gl.bindVertexArray(vao);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1,  1, -1, -1,  1,
      -1,  1,  1, -1,  1,  1,
    ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
    return vao;
  }

  /** Register a callback to run after each render (e.g., histogram compute) */
  onAfterRender(cb: () => void): () => void {
    this.renderCallbacks.push(cb);
    return () => {
      this.renderCallbacks = this.renderCallbacks.filter((c) => c !== cb);
    };
  }

  /**
   * Read pixel data for selection tools from the **pipeline output** (what the user sees).
   * Returns RGBA Uint8Array in image-space order (row 0 = top of image).
   *
   * Blits the pipeline output (RGBA16F) to a persistent full-res RGBA8 FBO,
   * then reads back. This ensures selection tools operate on the visible
   * (post-adjustment) image, not the raw source.
   */
  readPixels(_targetWidth: number, _targetHeight: number): Uint8Array | null {
    if (!this.imageLoaded) return null;
    const { gl } = this;
    const outputTex = this.pipeline.getOutputTexture();
    const source = this.textures.get('source');
    if (!source) return this.readFullPixels(); // fallback to cache

    const w = source.width;
    const h = source.height;
    const tex = outputTex ?? source.texture;

    // Lazily create / resize the selection readback FBO
    if (!this.selectionReadTex || !this.selectionReadFbo
        || this.selectionReadW !== w || this.selectionReadH !== h) {
      if (this.selectionReadTex) gl.deleteTexture(this.selectionReadTex);
      if (this.selectionReadFbo) gl.deleteFramebuffer(this.selectionReadFbo);

      this.selectionReadTex = gl.createTexture();
      this.selectionReadFbo = gl.createFramebuffer();
      if (!this.selectionReadTex || !this.selectionReadFbo) return this.readFullPixels();

      gl.bindTexture(gl.TEXTURE_2D, this.selectionReadTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, null);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.selectionReadFbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.selectionReadTex, 0,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      this.selectionReadW = w;
      this.selectionReadH = h;
    }

    // Blit pipeline output (RGBA16F) → selection readback (RGBA8)
    const srcFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, srcFbo);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.selectionReadFbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.deleteFramebuffer(srcFbo);

    // Read RGBA8 pixels
    const pixels = new Uint8Array(w * h * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.selectionReadFbo);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // No Y-flip needed: the source texture is uploaded without UNPACK_FLIP_Y,
    // so image-top sits at texel row 0 = FBO y=0 (bottom). gl.readPixels
    // starts at y=0, so the raw data is already in image-space (top-down)
    // order — matching the Canvas2D cache returned by readFullPixels().

    return pixels;
  }

  /**
   * Read downscaled pixels for histogram/waveform analysis.
   *
   * Blits the pipeline output into a persistent 256×256 RGBA8 FBO
   * using gl.blitFramebuffer (hardware-accelerated downscale), then
   * reads 256×256×4 = 262,144 bytes — much cheaper than reading
   * full-resolution pixels from a 50MP image.
   *
   * Returns { pixels, width: 256, height: 256 } or null.
   * Callers should throttle to ~5–10 Hz.
   */
  readAnalysisPixels(): { pixels: Uint8Array; width: number; height: number } | null {
    if (!this.imageLoaded) return null;
    const { gl } = this;
    const outputTex = this.pipeline.getOutputTexture();
    if (!outputTex) return null;

    const source = this.textures.get('source');
    if (!source) return null;

    const S = WebGLEngine.ANALYSIS_SIZE;

    // Lazily create persistent analysis FBO + texture
    if (!this.analysisTex || !this.analysisFbo || !this.analysisReadFbo) {
      this.analysisTex = gl.createTexture();
      this.analysisFbo = gl.createFramebuffer();
      this.analysisReadFbo = gl.createFramebuffer();
      if (!this.analysisTex || !this.analysisFbo || !this.analysisReadFbo) return null;

      gl.bindTexture(gl.TEXTURE_2D, this.analysisTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindTexture(gl.TEXTURE_2D, null);

      // Analysis FBO for blit destination
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.analysisFbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.analysisTex, 0,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      this.analysisPixels = new Uint8Array(S * S * 4);
    }

    // Source FBO: bind the output texture for reading
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.analysisReadFbo);
    gl.framebufferTexture2D(
      gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, outputTex, 0,
    );

    // Destination FBO: the analysis texture
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.analysisFbo);

    // Blit with hardware-accelerated downscale (LINEAR filter)
    gl.blitFramebuffer(
      0, 0, source.width, source.height,   // src rect (full resolution)
      0, 0, S, S,                          // dst rect (256×256)
      gl.COLOR_BUFFER_BIT,
      gl.LINEAR,
    );

    // Read back the small analysis buffer
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.analysisFbo);
    gl.readPixels(0, 0, S, S, gl.RGBA, gl.UNSIGNED_BYTE, this.analysisPixels!);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return { pixels: this.analysisPixels!, width: S, height: S };
  }

  /**
   * Read a single pixel from a pipeline texture at image-space coordinates.
   *
   * Returns [r, g, b, a] as 0–255 values, or null if out of bounds.
   * Uses a temporary FBO for readback — callers should throttle to ≤20 Hz.
   */
  samplePixelAt(
    imgX: number,
    imgY: number,
    texture: WebGLTexture,
  ): [number, number, number, number] | null {
    if (!this.imageLoaded) return null;
    const { gl } = this;

    const source = this.textures.get('source');
    if (!source) return null;

    const x = Math.floor(imgX);
    // Source texture is uploaded without UNPACK_FLIP_Y, so image-top
    // sits at texel row 0 = FBO y=0. No Y-flip needed.
    const y = Math.floor(imgY);

    if (x < 0 || x >= source.width || y < 0 || y >= source.height) return null;

    const fbo = gl.createFramebuffer();
    if (!fbo) return null;

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0,
    );

    // Pipeline textures may be RGBA16F — readPixels with UNSIGNED_BYTE
    // returns zeros on many WebGL2 drivers. Query the implementation's
    // preferred read type for this FBO to pick the correct path.
    // Clear any stale GL errors first.
    while (gl.getError() !== gl.NO_ERROR) { /* drain */ }

    const implType = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) as number;
    let r: number, g: number, b: number, a: number;

    if (implType === gl.FLOAT || implType === gl.HALF_FLOAT) {
      const fpx = new Float32Array(4);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.FLOAT, fpx);
      r = Math.round(Math.max(0, Math.min(1, fpx[0])) * 255);
      g = Math.round(Math.max(0, Math.min(1, fpx[1])) * 255);
      b = Math.round(Math.max(0, Math.min(1, fpx[2])) * 255);
      a = Math.round(Math.max(0, Math.min(1, fpx[3])) * 255);
    } else {
      const px = new Uint8Array(4);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      r = px[0]; g = px[1]; b = px[2]; a = px[3];
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);

    return [r, g, b, a];
  }

  /**
   * Pixel inspector: read both raw source and pipeline output at a point.
   * Returns { source: [r,g,b,a], output: [r,g,b,a] } as 0–255, or null.
   */
  inspectPixel(imgX: number, imgY: number): {
    source: [number, number, number, number];
    output: [number, number, number, number];
  } | null {
    const source = this.textures.get('source');
    if (!source) return null;
    const srcColor = this.samplePixelAt(imgX, imgY, source.texture);
    if (!srcColor) return null;
    const outTex = this.pipeline.getOutputTexture() ?? source.texture;
    const outColor = this.samplePixelAt(imgX, imgY, outTex);
    if (!outColor) return null;
    return { source: srcColor, output: outColor };
  }

  // ── LUT fetch + cache infrastructure ──────────────────────────────────

  /**
   * Fetch LUT bytes from the server by object_key.
   * Uses the generic /v1/cms/luts/object endpoint.
   */
  private async fetchLutObjectBytes(objectKey: string): Promise<ArrayBuffer> {
    const url = `/v1/cms/luts/object?object_key=${encodeURIComponent(objectKey)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`lut_fetch_failed:${res.status}:${objectKey}`);
    return await res.arrayBuffer();
  }

  /** Upload a curves LUT v1 (uint16 R,G,B interleaved) as a 4096×1 RGBA32F texture */
  private uploadCurvesLut4096(bytes: ArrayBuffer): WebGLTexture {
    const gl = this.gl;
    const N = 4096;
    const u16 = new Uint16Array(bytes);
    if (u16.length !== N * 3) throw new Error(`curves_lut_bad_length:${u16.length}`);

    const f32 = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      f32[i * 4 + 0] = u16[i * 3 + 0] / 65535;
      f32[i * 4 + 1] = u16[i * 3 + 1] / 65535;
      f32[i * 4 + 2] = u16[i * 3 + 2] / 65535;
      f32[i * 4 + 3] = 1.0;
    }

    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, 1, 0, gl.RGBA, gl.FLOAT, f32);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  /** Upload an HSL LUT v1 (RGBA8 packed 2D) texture */
  private uploadHslLut2D(bytes: ArrayBuffer, size: number): { tex: WebGLTexture; width: number; height: number } {
    const gl = this.gl;
    const N = size | 0;
    const width = N * N;
    const height = N;
    const u8 = new Uint8Array(bytes);
    const expected = width * height * 4;
    if (u8.length !== expected) throw new Error(`hsl_lut_bad_length:${u8.length}:expected:${expected}`);

    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, u8);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { tex, width, height };
  }

  /**
   * Collect LUT asset references from a graph's layers.
   * Returns de-duplicated list of { kind, key, size? }.
   */
  private collectLutRefsFromGraph(graph: CmsAnyGraph): Array<{ kind: 'curves' | 'hsl'; key: string; size?: number }> {
    const refs: Array<{ kind: 'curves' | 'hsl'; key: string; size?: number }> = [];

    const layers = isCmsEditGraphV2(graph) ? graph.layers : [];
    for (const l of layers) {
      if (!l || l.enabled === false) continue;
      const ops = l.ops ?? [];
      for (const op of ops) {
        if (!op || (op as any).enabled === false) continue;
        const t = (op as any).type ?? (op as any).op ?? '';
        const p = (op as any).params ?? op;

        if ((t === 'curves_v2' || t === 'curves' || t === 'curves_v1') && p?.lut_object_key) {
          refs.push({ kind: 'curves', key: String(p.lut_object_key) });
        }
        if (t === 'hsl_lut_v1' || t === 'hsl') {
          // Collect both size-specific key slots (33 and 17) for progressive bake
          const k33 = p?.lut_object_key_33;
          const k17 = p?.lut_object_key_17;
          if (k33) refs.push({ kind: 'hsl', key: String(k33), size: 33 });
          if (k17) refs.push({ kind: 'hsl', key: String(k17), size: 17 });
          // Legacy single-key fallback
          if (!k33 && !k17 && p?.lut_object_key) {
            refs.push({ kind: 'hsl', key: String(p.lut_object_key), size: Number(p.size ?? 33) });
          }
        }
      }
    }

    // De-duplicate
    const seen = new Set<string>();
    return refs.filter((r) => {
      const id = `${r.kind}:${r.key}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }

  /**
   * Ensure all LUT textures referenced by the graph are loaded and cached.
   * Fetches missing LUTs async, uploads to GPU, caches, then repaints.
   */
  private async ensureLutsLoaded(graph: CmsAnyGraph): Promise<void> {
    const refs = this.collectLutRefsFromGraph(graph);
    const tasks: Promise<void>[] = [];

    for (const r of refs) {
      const inflightKey = `${r.kind}:${r.key}`;

      // Already in-flight?
      if (this.lutFetchInFlight.has(inflightKey)) {
        tasks.push(this.lutFetchInFlight.get(inflightKey)!);
        continue;
      }

      // Already cached?
      if (r.kind === 'curves' && this.curvesLutTexCache.has(r.key)) continue;
      if (r.kind === 'hsl' && this.hslLutTexCache.has(r.key)) continue;

      const p = (async () => {
        try {
          const bytes = await this.fetchLutObjectBytes(r.key);
          if (this.destroyed) return;

          if (r.kind === 'curves') {
            const tex = this.uploadCurvesLut4096(bytes);
            this.curvesLutTexCache.set(r.key, tex);
          } else {
            const size = r.size ?? 33;
            const up = this.uploadHslLut2D(bytes, size);
            this.hslLutTexCache.set(r.key, { tex: up.tex, size, width: up.width, height: up.height });
          }
        } catch (err) {
          // Silently skip — stage will be disabled until LUT is available
          console.warn(`[WebGLEngine] Failed to fetch LUT: ${r.key}`, err);
        }
      })().finally(() => {
        this.lutFetchInFlight.delete(inflightKey);
      });

      this.lutFetchInFlight.set(inflightKey, p);
      tasks.push(p);
    }

    if (tasks.length > 0) {
      await Promise.allSettled(tasks);
      if (!this.destroyed) {
        // Push updated bindings and repaint
        this.pipeline.setLutBindings({
          curves: this.curvesLutTexCache,
          hsl: this.hslLutTexCache,
        });
        this.render();
      }
    }
  }

  /**
   * Draw scratch layer with non-normal blend mode (e.g. soft-light for dodge/burn).
   * Composites base + scratch into a temp FBO using the brush composite shader,
   * then draws the result to screen.
   */
  private drawScratchComposite(baseTex: WebGLTexture, imgW: number, imgH: number, displayW: number, displayH: number): void {
    const { gl } = this;
    if (!this.scratchLayerTexture) return;

    // Ensure composite shader is compiled
    const compKey = FULLSCREEN_VERTEX + BRUSH_COMPOSITE_FRAG;
    if (!this.compositeProgram || this.compositeProgramKey !== compKey) {
      if (this.compositeProgram) gl.deleteProgram(this.compositeProgram);
      this.compositeProgram = this.createProgram(FULLSCREEN_VERTEX, BRUSH_COMPOSITE_FRAG);
      this.compositeProgramKey = compKey;
    }

    // Create temp FBO at image dimensions for the composite
    const tmpTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tmpTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, imgW, imgH, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const tmpFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tmpTex, 0);
    gl.viewport(0, 0, imgW, imgH);

    // Run brush composite shader with the correct blend mode
    gl.useProgram(this.compositeProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, baseTex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_base'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.scratchLayerTexture);
    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_brush'), 1);
    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_blendMode'), this.scratchPreviewBlend);

    gl.bindVertexArray(this.fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    // Redraw the composite result to screen, replacing the base image already drawn.
    // The composite already includes the base, so no blending needed — it overwrites.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, displayW, displayH);

    gl.useProgram(this.passthroughProgram);
    const dpr = window.devicePixelRatio || 1;
    const { panX, panY, zoom } = this.viewport.getState();
    gl.uniform2f(gl.getUniformLocation(this.passthroughProgram, 'u_resolution'), displayW, displayH);
    gl.uniform2f(gl.getUniformLocation(this.passthroughProgram, 'u_pan'), panX * dpr, panY * dpr);
    gl.uniform1f(gl.getUniformLocation(this.passthroughProgram, 'u_zoom'), zoom * dpr);
    gl.uniform1i(gl.getUniformLocation(this.passthroughProgram, 'u_texture'), 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tmpTex);
    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    // Cleanup
    gl.deleteFramebuffer(tmpFbo);
    gl.deleteTexture(tmpTex);
  }

  /**
   * For clone stamp preview: composite scratch onto raw source into a temp
   * texture so the pipeline can process the combined result. This avoids the
   * colour mismatch that occurs when raw-source-sampled clone pixels are
   * GL-blended directly over pipeline-processed output.
   */
  private getClonePreviewSource(source: ManagedTexture): ManagedTexture {
    const { gl } = this;
    const w = source.width;
    const h = source.height;

    // (Re)allocate cached clone preview resources when dimensions change
    if (!this.clonePreviewTex || this.clonePreviewW !== w || this.clonePreviewH !== h) {
      if (this.clonePreviewTex) gl.deleteTexture(this.clonePreviewTex);
      if (this.clonePreviewFBO) gl.deleteFramebuffer(this.clonePreviewFBO);

      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // Match source format exactly — using RGBA16F when source is RGBA8 causes
      // the pipeline to see different precision during preview vs after commit,
      // which amplifies color drift through non-linear reproduction curves.
      const srcIsHalf = source.isHalfFloat;
      if (srcIsHalf) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

      this.clonePreviewTex = tex;
      this.clonePreviewFBO = fbo;
      this.clonePreviewW = w;
      this.clonePreviewH = h;
      this.clonePreviewIsHalf = srcIsHalf;
    }

    // Ensure composite shader is compiled
    const compKey = FULLSCREEN_VERTEX + BRUSH_COMPOSITE_FRAG;
    if (!this.compositeProgram || this.compositeProgramKey !== compKey) {
      if (this.compositeProgram) gl.deleteProgram(this.compositeProgram);
      this.compositeProgram = this.createProgram(FULLSCREEN_VERTEX, BRUSH_COMPOSITE_FRAG);
      this.compositeProgramKey = compKey;
    }

    // Composite scratch (clone dabs) onto raw source
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.clonePreviewFBO);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(this.compositeProgram);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, source.texture);
    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_base'), 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.scratchLayerTexture);
    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_brush'), 1);

    gl.uniform1i(gl.getUniformLocation(this.compositeProgram, 'u_blendMode'), 0);

    gl.bindVertexArray(this.fullscreenVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    return { texture: this.clonePreviewTex, width: w, height: h, isHalfFloat: this.clonePreviewIsHalf };
  }

  /** Render the scene */
  render(): void {
    if (this.destroyed) return;
    const { gl, canvas } = this;

    // Resize canvas to match CSS size (device pixels)
    const dpr = window.devicePixelRatio || 1;
    const displayW = Math.floor(canvas.clientWidth * dpr);
    const displayH = Math.floor(canvas.clientHeight * dpr);
    if (canvas.width !== displayW || canvas.height !== displayH) {
      canvas.width = displayW;
      canvas.height = displayH;
    }

    // Viewport uses CSS pixel coordinates (matches pointer events)
    const cssW = canvas.clientWidth;
    const cssH = canvas.clientHeight;
    this.viewport.setCanvasSize(cssW, cssH);

    gl.viewport(0, 0, displayW, displayH);
    gl.clearColor(0.12, 0.12, 0.12, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (!this.imageLoaded) return;

    const source = this.textures.get('source');
    if (!source) return;

    // For clone stamp preview: composite scratch onto raw source BEFORE the
    // pipeline so cloned pixels go through the same adjustment chain as the
    // surrounding image. This prevents the "darker clone" artefact that occurs
    // when raw-source dabs are blended over pipeline-processed output.
    const clonePreview = this.scratchHasContent && this.scratchIsClone && this.scratchLayerTexture;
    const effectiveSource = clonePreview ? this.getClonePreviewSource(source) : source;

    // Run shader pipeline (edit ops) using fullscreen quad
    this.pipeline.execute(effectiveSource, this.fullscreenVAO);

    // Run layer compositor if layers are active
    let finalTex = this.pipeline.getOutputTexture() ?? source.texture;
    if (this.activeLayers.length > 0) {
      finalTex = this.pipeline.executeLayers(
        finalTex, this.activeLayers, source, this.fullscreenVAO,
        this.activeLayerId ?? undefined,
      );
    }

    // Mask view overlay (UI-only diagnostic — after compositing + proofing)
    finalTex = this.pipeline.renderMaskOverlay(finalTex, this.activeLayers, source, this.fullscreenVAO);

    // Draw the processed result to screen with viewport transform
    const outputTex = finalTex;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, displayW, displayH);

    gl.useProgram(this.passthroughProgram);

    // Convert CSS-pixel viewport state → device-pixel shader uniforms
    const { panX, panY, zoom } = this.viewport.getState();
    const resLoc = gl.getUniformLocation(this.passthroughProgram, 'u_resolution');
    const panLoc = gl.getUniformLocation(this.passthroughProgram, 'u_pan');
    const zoomLoc = gl.getUniformLocation(this.passthroughProgram, 'u_zoom');
    const texLoc = gl.getUniformLocation(this.passthroughProgram, 'u_texture');

    gl.uniform2f(resLoc, displayW, displayH);
    gl.uniform2f(panLoc, panX * dpr, panY * dpr);
    gl.uniform1f(zoomLoc, zoom * dpr);
    gl.uniform1i(texLoc, 0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, outputTex);

    // Update quad vertices for image size (use canvas/resized/cropped dims)
    const canvasResize = this.pipeline.getActiveCanvasResize();
    const resize = this.pipeline.getActiveResize();
    const crop = this.pipeline.getActiveCrop();
    const iw = canvasResize ? canvasResize.width : resize ? resize.width : crop ? Math.round(source.width * crop.w) : source.width;
    const ih = canvasResize ? canvasResize.height : resize ? resize.height : crop ? Math.round(source.height * crop.h) : source.height;
    this.updateQuadVAO(iw, ih);

    // Update viewport image dimensions to match effective output (only when changed)
    const vpState = this.viewport.getState();
    if (vpState.imageWidth !== iw || vpState.imageHeight !== ih) {
      this.viewport.setImageSize(iw, ih);
    }

    gl.bindVertexArray(this.quadVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);

    // Draw scratch layer preview on top during active paint strokes
    // (Clone stamp preview is handled upstream — scratch was composited into
    // effectiveSource before the pipeline ran, so skip overlay here.)
    if (this.scratchHasContent && this.scratchLayerTexture && !clonePreview) {
      if (this.scratchPreviewBlend !== 0) {
        // Non-normal blend (e.g. soft-light for dodge/burn) — need composite shader pass
        // because GPU blend modes can't express soft-light natively.
        this.drawScratchComposite(outputTex, iw, ih, displayW, displayH);
      } else {
        gl.enable(gl.BLEND);
        // Scratch dabs are premultiplied alpha — use premultiplied-over blend
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.scratchLayerTexture);
        gl.bindVertexArray(this.quadVAO);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
      }
    }

    // Run after-render callbacks
    for (const cb of this.renderCallbacks) cb();
  }

  /** Measure canvas CSS dimensions and sync to viewport */
  private measureCanvas(): void {
    const cssW = this.canvas.clientWidth;
    const cssH = this.canvas.clientHeight;
    if (cssW > 0 && cssH > 0) {
      const dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.floor(cssW * dpr);
      this.canvas.height = Math.floor(cssH * dpr);
      this.viewport.setCanvasSize(cssW, cssH);
    }
  }

  /** Resize canvas to container */
  resize(): void {
    this.render();
  }

  /** Clean up all GPU resources */
  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.viewport.detach(this.canvas);
    this.pipeline.destroy();
    this.textures.destroy();
    if (this.selectionMaskTexture) this.gl.deleteTexture(this.selectionMaskTexture);
    if (this.scratchLayerTexture) this.gl.deleteTexture(this.scratchLayerTexture);
    if (this.scratchFBO) this.gl.deleteFramebuffer(this.scratchFBO);
    if (this.analysisTex) this.gl.deleteTexture(this.analysisTex);
    if (this.analysisFbo) this.gl.deleteFramebuffer(this.analysisFbo);
    if (this.analysisReadFbo) this.gl.deleteFramebuffer(this.analysisReadFbo);
    this.analysisPixels = null;
    if (this.selectionReadTex) this.gl.deleteTexture(this.selectionReadTex);
    if (this.selectionReadFbo) this.gl.deleteFramebuffer(this.selectionReadFbo);
    if (this.dabProgram) this.gl.deleteProgram(this.dabProgram);
    if (this.dabQuadVAO) this.gl.deleteVertexArray(this.dabQuadVAO);
    if (this.compositeProgram) this.gl.deleteProgram(this.compositeProgram);
    if (this.clonePreviewTex) this.gl.deleteTexture(this.clonePreviewTex);
    if (this.clonePreviewFBO) this.gl.deleteFramebuffer(this.clonePreviewFBO);
    if (this.cloneSnapshotTex) this.gl.deleteTexture(this.cloneSnapshotTex);
    if (this.cloneSnapshotFBO) this.gl.deleteFramebuffer(this.cloneSnapshotFBO);
    if (this.cloneDirectFBO) this.gl.deleteFramebuffer(this.cloneDirectFBO);
    if (this.cloneMaskTex) this.gl.deleteTexture(this.cloneMaskTex);
    if (this.cloneMaskFBO) this.gl.deleteFramebuffer(this.cloneMaskFBO);
    if (this.cloneMaskDabProgram) this.gl.deleteProgram(this.cloneMaskDabProgram);
    if (this.cloneCompositeProgram) this.gl.deleteProgram(this.cloneCompositeProgram);
    if (this.cloneDabProgram) this.gl.deleteProgram(this.cloneDabProgram);
    if (this.dodgeBurnDabProgram) this.gl.deleteProgram(this.dodgeBurnDabProgram);
    if (this.poissonBlendProgram) this.gl.deleteProgram(this.poissonBlendProgram);
    this.gl.deleteProgram(this.passthroughProgram);
    this.gl.deleteVertexArray(this.quadVAO);
    this.gl.deleteVertexArray(this.fullscreenVAO);
    this.renderCallbacks = [];

    // Release LUT texture caches
    for (const [, tex] of this.curvesLutTexCache) this.gl.deleteTexture(tex);
    this.curvesLutTexCache.clear();
    for (const [, entry] of this.hslLutTexCache) this.gl.deleteTexture(entry.tex);
    this.hslLutTexCache.clear();
    this.lutFetchInFlight.clear();
  }

  /** Check whether a curves LUT texture is loaded in the GPU cache */
  hasCurvesLut(objectKey: string): boolean {
    return this.curvesLutTexCache.has(objectKey);
  }

  /** Check whether an HSL LUT texture is loaded in the GPU cache */
  hasHslLut(objectKey: string): boolean {
    return this.hslLutTexCache.has(objectKey);
  }

  /** Get per-layer fallback flags from the shader pipeline */
  getFallbackFlags(): Map<string, { curvesFallback: boolean; hslFallback: boolean }> {
    return this.pipeline.getLayerFallbackFlags();
  }

  /** Check if any layer is currently using a client-baked fallback LUT */
  hasAnyFallback(): boolean {
    for (const [, cache] of this.pipeline.getLayerFallbackFlags()) {
      if (cache.curvesFallback || cache.hslFallback) return true;
    }
    return false;
  }

  /** Compile and link a shader program */
  createProgram(vertSrc: string, fragSrc: string): WebGLProgram {
    const { gl } = this;
    const vs = this.compileShader(gl.VERTEX_SHADER, vertSrc);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fragSrc);

    const program = gl.createProgram();
    if (!program) throw new Error('Failed to create program');
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program);
      gl.deleteProgram(program);
      throw new Error(`Shader link error: ${log}`);
    }

    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return program;
  }

  private compileShader(type: number, source: string): WebGLShader {
    const { gl } = this;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Failed to create shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compile error: ${log}`);
    }
    return shader;
  }

  /** Create a quad VAO with position and texCoord attributes for viewport rendering */
  private createQuadVAO(): { vao: WebGLVertexArrayObject; posBuf: WebGLBuffer } {
    const { gl } = this;
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('Failed to create VAO');
    gl.bindVertexArray(vao);

    // Position buffer (will be updated per frame)
    const posBuf = gl.createBuffer();
    if (!posBuf) throw new Error('Failed to create position buffer');
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(12), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // TexCoord buffer (static)
    const texBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, texBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      0, 0, 1, 0, 0, 1,
      0, 1, 1, 0, 1, 1,
    ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
    return { vao, posBuf };
  }

  /** Update the quad vertex positions based on image dimensions */
  private updateQuadVAO(width: number, height: number): void {
    const { gl } = this;

    const positions = new Float32Array([
      0, 0, width, 0, 0, height,
      0, height, width, 0, width, height,
    ]);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadPosBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, positions);
  }

  /** Create fullscreen quad VAO for shader passes (-1..1 clip space) */
  private createFullscreenQuadVAO(): WebGLVertexArrayObject {
    const { gl } = this;
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('Failed to create fullscreen VAO');
    gl.bindVertexArray(vao);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
      -1, -1, 1, -1, -1, 1,
      -1, 1, 1, -1, 1, 1,
    ]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
    return vao;
  }
}
