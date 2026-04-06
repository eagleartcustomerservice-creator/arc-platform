# chroma-engine Shared Package — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extract the generic WebGL substrate into `web/chroma-engine/` (`@arc/chroma-engine`) so the CMA portal can initialize a live WebGL2 canvas with pan/zoom without duplicating the CMS engine code.

**Architecture:** Create a new workspace package at `web/chroma-engine/` containing four focused modules: `EngineCore` (WebGL2 bootstrap + fullscreen quad renderer), `TextureManager` (texture lifecycle, copied verbatim from CMS), `ViewportController` (pan/zoom/rotate, copied verbatim from CMS), and three shaders needed for CMA's paint layer primitives. The CMS portal is NOT touched — it continues to use its own local copies. The CMA editor page is wired to display a live, pannable/zoomable canvas in place of the HTML placeholder.

**Tech Stack:** WebGL2, TypeScript, Next.js 15, npm workspaces

---

## File Structure

```
# New package
web/chroma-engine/
  package.json                     @arc/chroma-engine workspace package
  tsconfig.json                    TypeScript config (extends ../tsconfig.base.json)
  src/
    index.ts                       Barrel export (all public API)
    EngineCore.ts                  WebGL2 init, program compiler, FBO pool, fullscreen quad
    TextureManager.ts              Texture lifecycle (exact copy from CMS)
    ViewportController.ts          Pan/zoom/rotate (exact copy from CMS)
    shaders/
      index.ts                     Shader barrel
      dab.glsl.ts                  Brush dab rendering (exact copy from CMS)
      blendModes.glsl.ts           Full 15-mode compositor (exact copy from CMS)
      brushComposite.glsl.ts       Scratch-layer compositing (exact copy from CMS)

# Modified
web/package.json                   Add "chroma-engine" workspace + install
web/chroma-artist-portal/
  app/artist/[docId]/page.tsx      Replace HTML placeholder with live WebGL canvas
  components/CmaCanvas.tsx         NEW — canvas mount/resize/destroy lifecycle
```

---

### Task B.1: Package scaffold

**Files:**
- Create: `web/chroma-engine/package.json`
- Create: `web/chroma-engine/tsconfig.json`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "@arc/chroma-engine",
  "version": "1.0.0",
  "private": true,
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "scripts": {
    "type-check": "tsc --noEmit"
  },
  "devDependencies": {
    "typescript": "^5.6.0"
  }
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true,
    "lib": ["ES2022", "DOM"],
    "paths": {}
  },
  "include": ["src/**/*.ts"]
}
```

- [ ] **Step 3: Add to workspace and install**

In `web/package.json`, add `"chroma-engine"` to the `"workspaces"` array (after `"shared"`):

```json
"workspaces": [
  "shared",
  "chroma-engine",
  ...
]
```

Then run:
```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm install
```
Expected: Clean install, `@arc/chroma-engine` symlinked in `node_modules`

- [ ] **Step 4: Verify package resolves**

```bash
node -e "require.resolve('@arc/chroma-engine/src/index')" 2>&1 || echo "not linked yet"
```

Expected: Path resolves (or "not linked yet" is OK until index.ts exists)

- [ ] **Step 5: Commit**

```bash
git add web/chroma-engine/package.json web/chroma-engine/tsconfig.json web/package.json
git commit -m "feat(chroma-engine): scaffold @arc/chroma-engine workspace package"
```

---

### Task B.2: Copy TextureManager and ViewportController

**Files:**
- Create: `web/chroma-engine/src/TextureManager.ts` (copied from CMS)
- Create: `web/chroma-engine/src/ViewportController.ts` (copied from CMS)

- [ ] **Step 1: Copy TextureManager.ts verbatim**

Source: `web/chroma-portal/lib/webgl/TextureManager.ts`

```typescript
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
    const ext = gl.getExtension('EXT_color_buffer_half_float');
    this.supportsHalfFloat = !!ext;
  }

  loadImage(id: string, image: HTMLImageElement | HTMLCanvasElement): ManagedTexture {
    const { gl } = this;
    this.release(id);
    const texture = gl.createTexture();
    if (!texture) throw new Error('Failed to create WebGL texture');
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const managed: ManagedTexture = { texture, width: image.width, height: image.height, isHalfFloat: false };
    this.textures.set(id, managed);
    return managed;
  }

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
```

- [ ] **Step 2: Copy ViewportController.ts verbatim**

Source: `web/chroma-portal/lib/webgl/ViewportController.ts`

```typescript
/** Handles pan/zoom state for the WebGL canvas viewport */

export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number;
  rotation: number;
  imageWidth: number;
  imageHeight: number;
  canvasWidth: number;
  canvasHeight: number;
}

export type ViewportChangeHandler = (state: ViewportState) => void;

export class ViewportController {
  private state: ViewportState = {
    panX: 0, panY: 0, zoom: 1, rotation: 0,
    imageWidth: 0, imageHeight: 0, canvasWidth: 0, canvasHeight: 0,
  };

  private canvasEl: HTMLCanvasElement | null = null;
  private onChange: ViewportChangeHandler | null = null;
  private isPanning = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private spaceHeld = false;

  allowPrimaryPan = true;

  private handleWheelBound: (e: WheelEvent) => void;
  private handleKeyDownBound: (e: KeyboardEvent) => void;
  private handleKeyUpBound: (e: KeyboardEvent) => void;
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerMoveBound: (e: PointerEvent) => void;
  private handlePointerUpBound: (e: PointerEvent) => void;

  constructor() {
    this.handleWheelBound = this.handleWheel.bind(this);
    this.handleKeyDownBound = this.handleKeyDown.bind(this);
    this.handleKeyUpBound = this.handleKeyUp.bind(this);
    this.handlePointerDownBound = this.handlePointerDown.bind(this);
    this.handlePointerMoveBound = this.handlePointerMove.bind(this);
    this.handlePointerUpBound = this.handlePointerUp.bind(this);
  }

  attach(canvas: HTMLCanvasElement, onChange: ViewportChangeHandler): void {
    this.onChange = onChange;
    this.canvasEl = canvas;
    canvas.addEventListener('wheel', this.handleWheelBound, { passive: false });
    canvas.addEventListener('pointerdown', this.handlePointerDownBound);
    canvas.addEventListener('pointermove', this.handlePointerMoveBound);
    canvas.addEventListener('pointerup', this.handlePointerUpBound);
    canvas.addEventListener('pointerleave', this.handlePointerUpBound);
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
  }

  detach(canvas: HTMLCanvasElement): void {
    canvas.removeEventListener('wheel', this.handleWheelBound);
    canvas.removeEventListener('pointerdown', this.handlePointerDownBound);
    canvas.removeEventListener('pointermove', this.handlePointerMoveBound);
    canvas.removeEventListener('pointerup', this.handlePointerUpBound);
    canvas.removeEventListener('pointerleave', this.handlePointerUpBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    this.onChange = null;
  }

  zoomAt(screenX: number, screenY: number, factor: number): void {
    const rect = this.canvasEl?.getBoundingClientRect();
    if (!rect) return;
    const cx = screenX - rect.left;
    const cy = screenY - rect.top;
    const newZoom = Math.max(0.1, Math.min(20, this.state.zoom * factor));
    const worldX = (cx - this.state.panX) / this.state.zoom;
    const worldY = (cy - this.state.panY) / this.state.zoom;
    this.state.zoom = newZoom;
    this.state.panX = cx - worldX * newZoom;
    this.state.panY = cy - worldY * newZoom;
    this.notify();
  }

  getCanvasCenter(): { x: number; y: number } {
    const rect = this.canvasEl?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: rect.width / 2, y: rect.height / 2 };
  }

  setRotation(angle: number): void { this.state.rotation = angle; this.notify(); }
  getRotation(): number { return this.state.rotation; }

  setImageSize(width: number, height: number): void {
    this.state.imageWidth = width;
    this.state.imageHeight = height;
  }

  setCanvasSize(width: number, height: number): void {
    this.state.canvasWidth = width;
    this.state.canvasHeight = height;
  }

  getState(): Readonly<ViewportState> { return this.state; }

  get isSpaceHeld(): boolean { return this.spaceHeld; }

  fit(): void {
    const { imageWidth, imageHeight, canvasWidth, canvasHeight } = this.state;
    if (!imageWidth || !imageHeight) return;
    const zoom = Math.min(canvasWidth / imageWidth, canvasHeight / imageHeight) * 0.95;
    this.state.zoom = zoom;
    this.state.panX = (canvasWidth - imageWidth * zoom) / 2;
    this.state.panY = (canvasHeight - imageHeight * zoom) / 2;
    this.notify();
  }

  fitRect(rect: { x: number; y: number; w: number; h: number }): void {
    const { imageWidth, imageHeight, canvasWidth, canvasHeight } = this.state;
    if (!imageWidth || !imageHeight || rect.w <= 0 || rect.h <= 0) return;
    const regionW = rect.w * imageWidth;
    const regionH = rect.h * imageHeight;
    const zoom = Math.min(canvasWidth / regionW, canvasHeight / regionH) * 0.95;
    const regionCenterX = (rect.x + rect.w / 2) * imageWidth;
    const regionCenterY = (rect.y + rect.h / 2) * imageHeight;
    this.state.zoom = zoom;
    this.state.panX = canvasWidth / 2 - regionCenterX * zoom;
    this.state.panY = canvasHeight / 2 - regionCenterY * zoom;
    this.notify();
  }

  actual(): void {
    const { imageWidth, imageHeight, canvasWidth, canvasHeight } = this.state;
    if (!imageWidth || !imageHeight) return;
    this.state.zoom = 1;
    this.state.panX = (canvasWidth - imageWidth) / 2;
    this.state.panY = (canvasHeight - imageHeight) / 2;
    this.notify();
  }

  setZoom(zoomPercent: number): void {
    const { canvasWidth, canvasHeight } = this.state;
    const newZoom = zoomPercent / 100;
    const cx = canvasWidth / 2;
    const cy = canvasHeight / 2;
    const wx = (cx - this.state.panX) / this.state.zoom;
    const wy = (cy - this.state.panY) / this.state.zoom;
    this.state.zoom = newZoom;
    this.state.panX = cx - wx * newZoom;
    this.state.panY = cy - wy * newZoom;
    this.notify();
  }

  getZoomPercent(): number { return Math.round(this.state.zoom * 100); }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = Math.max(0.1, Math.min(20, this.state.zoom * factor));
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const wx = (cx - this.state.panX) / this.state.zoom;
    const wy = (cy - this.state.panY) / this.state.zoom;
    this.state.zoom = newZoom;
    this.state.panX = cx - wx * newZoom;
    this.state.panY = cy - wy * newZoom;
    this.notify();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Space' && !e.repeat) this.spaceHeld = true;
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (e.code === 'Space') { this.spaceHeld = false; this.isPanning = false; }
  }

  private handlePointerDown(e: PointerEvent): void {
    const canPan = e.button === 1 || this.spaceHeld || (e.button === 0 && this.allowPrimaryPan);
    if (canPan) {
      this.isPanning = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.isPanning) return;
    this.state.panX += e.clientX - this.lastPointerX;
    this.state.panY += e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.notify();
  }

  private handlePointerUp(_e: PointerEvent): void { this.isPanning = false; }

  private notify(): void { this.onChange?.({ ...this.state }); }
}
```

- [ ] **Step 3: Commit**

```bash
git add web/chroma-engine/src/TextureManager.ts web/chroma-engine/src/ViewportController.ts
git commit -m "feat(chroma-engine): add TextureManager and ViewportController"
```

---

### Task B.3: Copy shaders

**Files:**
- Create: `web/chroma-engine/src/shaders/dab.glsl.ts`
- Create: `web/chroma-engine/src/shaders/blendModes.glsl.ts`
- Create: `web/chroma-engine/src/shaders/brushComposite.glsl.ts`
- Create: `web/chroma-engine/src/shaders/index.ts`

- [ ] **Step 1: Copy dab.glsl.ts verbatim**

Source: `web/chroma-portal/lib/webgl/shaders/dab.glsl.ts`

```typescript
/** Dab rendering shader — paints circular brush dabs into the scratch FBO */

export const DAB_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a_position;

uniform vec2 u_dabCenter;
uniform float u_dabRadius;
uniform vec2 u_resolution;

out vec2 v_texCoord;
out vec2 v_dabUV;

void main() {
  vec2 imgPos = u_dabCenter + a_position * u_dabRadius;
  vec2 ndc = imgPos / u_resolution * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_texCoord = imgPos / u_resolution;
  v_dabUV = a_position;
}
`;

export const DAB_FRAGMENT = `#version 300 es
precision highp float;

in vec2 v_texCoord;
in vec2 v_dabUV;

uniform vec3 u_color;
uniform float u_opacity;
uniform float u_hardness;

out vec4 fragColor;

void main() {
  float dist = length(v_dabUV);
  if (dist > 1.0) discard;
  float inner = u_hardness;
  float t = smoothstep(inner, 1.0, dist);
  float alpha = (1.0 - t) * u_opacity;
  fragColor = vec4(u_color * alpha, alpha);
}
`;
```

- [ ] **Step 2: Copy blendModes.glsl.ts verbatim**

Source: `web/chroma-portal/lib/webgl/shaders/blendModes.glsl.ts`

```typescript
export const BLEND_MODES_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_base;
uniform sampler2D u_layer;
uniform float u_opacity;
uniform int u_blendMode;
uniform sampler2D u_mask;
uniform int u_hasMask;

float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 rgb2hsl(vec3 c) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float l = (mx + mn) * 0.5;
  float s = 0.0, h = 0.0;
  if (mx != mn) {
    float d = mx - mn;
    s = l > 0.5 ? d / (2.0 - mx - mn) : d / (mx + mn);
    if (mx == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (mx == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
  if (t < 1.0/2.0) return q;
  if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  if (hsl.y == 0.0) return vec3(hsl.z);
  float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
  float p = 2.0 * hsl.z - q;
  return vec3(hue2rgb(p,q,hsl.x+1.0/3.0), hue2rgb(p,q,hsl.x), hue2rgb(p,q,hsl.x-1.0/3.0));
}

vec3 blendNormal(vec3 b, vec3 l) { return l; }
vec3 blendMultiply(vec3 b, vec3 l) { return b * l; }
vec3 blendScreen(vec3 b, vec3 l) { return 1.0 - (1.0 - b) * (1.0 - l); }
vec3 blendOverlay(vec3 b, vec3 l) {
  return vec3(
    b.r < 0.5 ? 2.0*b.r*l.r : 1.0-2.0*(1.0-b.r)*(1.0-l.r),
    b.g < 0.5 ? 2.0*b.g*l.g : 1.0-2.0*(1.0-b.g)*(1.0-l.g),
    b.b < 0.5 ? 2.0*b.b*l.b : 1.0-2.0*(1.0-b.b)*(1.0-l.b)
  );
}
vec3 blendSoftLight(vec3 b, vec3 l) {
  return vec3(
    l.r < 0.5 ? b.r-(1.0-2.0*l.r)*b.r*(1.0-b.r) : b.r+(2.0*l.r-1.0)*(sqrt(b.r)-b.r),
    l.g < 0.5 ? b.g-(1.0-2.0*l.g)*b.g*(1.0-b.g) : b.g+(2.0*l.g-1.0)*(sqrt(b.g)-b.g),
    l.b < 0.5 ? b.b-(1.0-2.0*l.b)*b.b*(1.0-b.b) : b.b+(2.0*l.b-1.0)*(sqrt(b.b)-b.b)
  );
}
vec3 blendHardLight(vec3 b, vec3 l) { return blendOverlay(l, b); }
vec3 blendColorDodge(vec3 b, vec3 l) { return min(b / max(1.0-l, 0.001), vec3(1.0)); }
vec3 blendColorBurn(vec3 b, vec3 l) { return 1.0 - min((1.0-b) / max(l, 0.001), vec3(1.0)); }
vec3 blendDarken(vec3 b, vec3 l) { return min(b, l); }
vec3 blendLighten(vec3 b, vec3 l) { return max(b, l); }
vec3 blendDifference(vec3 b, vec3 l) { return abs(b - l); }
vec3 blendHue(vec3 b, vec3 l) { return hsl2rgb(vec3(rgb2hsl(l).x, rgb2hsl(b).y, rgb2hsl(b).z)); }
vec3 blendSaturationMode(vec3 b, vec3 l) { return hsl2rgb(vec3(rgb2hsl(b).x, rgb2hsl(l).y, rgb2hsl(b).z)); }
vec3 blendColor(vec3 b, vec3 l) { return hsl2rgb(vec3(rgb2hsl(l).x, rgb2hsl(l).y, rgb2hsl(b).z)); }
vec3 blendLuminosity(vec3 b, vec3 l) { return hsl2rgb(vec3(rgb2hsl(b).x, rgb2hsl(b).y, rgb2hsl(l).z)); }

void main() {
  vec4 base = texture(u_base, v_texCoord);
  vec4 layer = texture(u_layer, v_texCoord);

  vec3 blended;
  if (u_blendMode == 0) blended = blendNormal(base.rgb, layer.rgb);
  else if (u_blendMode == 1) blended = blendMultiply(base.rgb, layer.rgb);
  else if (u_blendMode == 2) blended = blendScreen(base.rgb, layer.rgb);
  else if (u_blendMode == 3) blended = blendOverlay(base.rgb, layer.rgb);
  else if (u_blendMode == 4) blended = blendSoftLight(base.rgb, layer.rgb);
  else if (u_blendMode == 5) blended = blendHardLight(base.rgb, layer.rgb);
  else if (u_blendMode == 6) blended = blendColorDodge(base.rgb, layer.rgb);
  else if (u_blendMode == 7) blended = blendColorBurn(base.rgb, layer.rgb);
  else if (u_blendMode == 8) blended = blendDarken(base.rgb, layer.rgb);
  else if (u_blendMode == 9) blended = blendLighten(base.rgb, layer.rgb);
  else if (u_blendMode == 10) blended = blendDifference(base.rgb, layer.rgb);
  else if (u_blendMode == 11) blended = blendHue(base.rgb, layer.rgb);
  else if (u_blendMode == 12) blended = blendSaturationMode(base.rgb, layer.rgb);
  else if (u_blendMode == 13) blended = blendColor(base.rgb, layer.rgb);
  else if (u_blendMode == 14) blended = blendLuminosity(base.rgb, layer.rgb);
  else blended = layer.rgb;

  float maskVal = u_hasMask == 1 ? texture(u_mask, v_texCoord).r : 1.0;
  float alpha = layer.a * u_opacity * maskVal;
  fragColor = vec4(mix(base.rgb, blended, alpha), max(base.a, alpha));
}
`;
```

- [ ] **Step 3: Copy brushComposite.glsl.ts verbatim**

Source: `web/chroma-portal/lib/webgl/shaders/brushComposite.glsl.ts`

```typescript
export const BRUSH_COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_base;
uniform sampler2D u_brush;
uniform int u_blendMode;

vec3 blendNormal(vec3 b, vec3 l) { return l; }
vec3 blendMultiply(vec3 b, vec3 l) { return b * l; }
vec3 blendScreen(vec3 b, vec3 l) { return 1.0 - (1.0 - b) * (1.0 - l); }
vec3 blendOverlay(vec3 b, vec3 l) {
  return vec3(
    b.r < 0.5 ? 2.0*b.r*l.r : 1.0-2.0*(1.0-b.r)*(1.0-l.r),
    b.g < 0.5 ? 2.0*b.g*l.g : 1.0-2.0*(1.0-b.g)*(1.0-l.g),
    b.b < 0.5 ? 2.0*b.b*l.b : 1.0-2.0*(1.0-b.b)*(1.0-l.b)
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
  vec4 brush = texture(u_brush, v_texCoord);

  if (brush.a < 0.001) {
    fragColor = base;
    return;
  }

  vec3 brushColor = brush.rgb / brush.a;

  vec3 blended;
  if (u_blendMode == 1) blended = blendMultiply(base.rgb, brushColor);
  else if (u_blendMode == 2) blended = blendScreen(base.rgb, brushColor);
  else if (u_blendMode == 3) blended = blendOverlay(base.rgb, brushColor);
  else if (u_blendMode == 4) blended = blendSoftLight(base.rgb, brushColor);
  else blended = brushColor;

  fragColor = vec4(mix(base.rgb, blended, brush.a), max(base.a, brush.a));
}
`;
```

- [ ] **Step 4: Create shaders/index.ts**

```typescript
export { DAB_VERTEX, DAB_FRAGMENT } from './dab.glsl';
export { BLEND_MODES_FRAG } from './blendModes.glsl';
export { BRUSH_COMPOSITE_FRAG } from './brushComposite.glsl';
```

- [ ] **Step 5: Commit**

```bash
git add web/chroma-engine/src/shaders/
git commit -m "feat(chroma-engine): add dab, blendModes, brushComposite shaders"
```

---

### Task B.4: Write EngineCore

**Files:**
- Create: `web/chroma-engine/src/EngineCore.ts`

`EngineCore` is a minimal WebGL2 bootstrap class. It handles: context init, shader program compilation, fullscreen quad geometry, framebuffer creation, and the render loop. It does NOT contain any CMS-specific adjustment ops.

- [ ] **Step 1: Write EngineCore.ts**

```typescript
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
  private passthroughProgram: WebGLProgram;
  private checkerProgram: WebGLProgram;

  private rafId: number | null = null;
  private destroyed = false;
  private _onRender: (() => void) | null = null;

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

    this.passthroughProgram = this.createProgram(FULLSCREEN_VERT, PASSTHROUGH_FRAG);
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
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    // Build a 4×4 matrix that maps screen UV (0..1) → doc UV (0..1)
    // via the pan/zoom state.
    //
    // Screen pixel p = vp.panX + docPixel * vp.zoom
    // docPixel = (p - vp.panX) / vp.zoom
    // docUV = docPixel / docWidth
    //
    // In shader: v_texCoord is screen UV (0..1).
    // screenPx = v_texCoord * canvas_size
    // docPx = (screenPx - pan) / zoom
    // docUV = docPx / docSize
    //
    // We pass this as a uniform transformation vec4 → vec4 (mat4).
    // For 2D this is just scale+translate applied to x,y.
    //
    // Using a mat4 for shader compatibility:
    //   out.x = (in.x * cw - vp.panX) / vp.zoom / docWidth  (mapped to -1..1 range)
    //
    // The passthrough shader expects a mat4 u_transform that maps
    // NDC (input) → NDC (output after pan/zoom).
    // We compute the matrix CPU-side and pass it in.

    const scaleX = (cw / docWidth) / vp.zoom;
    const scaleY = (ch / docHeight) / vp.zoom;
    const transX = -vp.panX / docWidth / vp.zoom * 2;
    const transY = vp.panY / docHeight / vp.zoom * 2;

    // column-major mat4 (WebGL convention):
    // [ scaleX  0       0  transX ]
    // [ 0       scaleY  0  transY ]
    // [ 0       0       1  0      ]
    // [ 0       0       0  1      ]
    const m = new Float32Array([
      scaleX, 0,      0, 0,
      0,      scaleY, 0, 0,
      0,      0,      1, 0,
      transX, -transY, 0, 1,
    ]);

    gl.useProgram(this.passthroughProgram);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.passthroughProgram, 'u_transform'), false, m);
    gl.uniform1i(gl.getUniformLocation(this.passthroughProgram, 'u_texture'), 0);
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
    this._onRender = onRender;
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
    this.viewport.setCanvasSize(this.canvas.width, this.canvas.height);
  }

  // ── Coordinate mapping ─────────────────────────────────────────

  /** Convert screen (CSS) coordinates to document pixel coordinates */
  screenToDoc(screenX: number, screenY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const vp = this.viewport.getState();
    const dpr = window.devicePixelRatio || 1;
    const cx = (screenX - rect.left) * dpr;
    const cy = (screenY - rect.top) * dpr;
    return {
      x: (cx - vp.panX) / vp.zoom,
      y: (cy - vp.panY) / vp.zoom,
    };
  }

  // ── Cleanup ────────────────────────────────────────────────────

  destroy(): void {
    this.destroyed = true;
    this.stopRenderLoop();
    this.textures.destroy();
    this.gl.deleteVertexArray(this.quadVAO);
    this.gl.deleteProgram(this.passthroughProgram);
    this.gl.deleteProgram(this.checkerProgram);
  }
}
```

- [ ] **Step 2: Commit**

```bash
git add web/chroma-engine/src/EngineCore.ts
git commit -m "feat(chroma-engine): add EngineCore (WebGL2 bootstrap + render loop)"
```

---

### Task B.5: Barrel export

**Files:**
- Create: `web/chroma-engine/src/index.ts`

- [ ] **Step 1: Write index.ts**

```typescript
export { EngineCore } from './EngineCore';
export type { FBO } from './EngineCore';
export { TextureManager } from './TextureManager';
export type { ManagedTexture } from './TextureManager';
export { ViewportController } from './ViewportController';
export type { ViewportState, ViewportChangeHandler } from './ViewportController';
export { DAB_VERTEX, DAB_FRAGMENT } from './shaders/dab.glsl';
export { BLEND_MODES_FRAG } from './shaders/blendModes.glsl';
export { BRUSH_COMPOSITE_FRAG } from './shaders/brushComposite.glsl';
```

- [ ] **Step 2: Type-check the package**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-engine
npx tsc --noEmit
```
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add web/chroma-engine/src/index.ts
git commit -m "feat(chroma-engine): barrel export — package complete"
```

---

### Task B.6: Wire engine into CMA editor

**Files:**
- Create: `web/chroma-artist-portal/components/CmaCanvas.tsx`
- Modify: `web/chroma-artist-portal/app/artist/[docId]/page.tsx`
- Modify: `web/chroma-artist-portal/tsconfig.json` (add `@arc/chroma-engine` path alias)

`CmaCanvas` is a client component that mounts a WebGL2 canvas, initialises `EngineCore`, starts a render loop showing a white document rect on a dark background, and handles resize/cleanup. The editor page uses it in place of the current HTML placeholder.

- [ ] **Step 1: Add chroma-engine path alias to portal tsconfig**

In `web/chroma-artist-portal/tsconfig.json`, add under `"paths"`:

```json
"@arc/chroma-engine/*": ["../chroma-engine/src/*"],
"@arc/chroma-engine":   ["../chroma-engine/src/index"]
```

Full `paths` block:
```json
"paths": {
  "@/*":                   ["./app/*", "./*"],
  "@arc/shared/*":         ["../shared/*"],
  "@arc/chroma-engine/*":  ["../chroma-engine/src/*"],
  "@arc/chroma-engine":    ["../chroma-engine/src/index"]
}
```

- [ ] **Step 2: Create components/CmaCanvas.tsx**

```tsx
'use client';

import { useEffect, useRef } from 'react';
import { EngineCore } from '@arc/chroma-engine';

interface CmaCanvasProps {
  docWidth: number;
  docHeight: number;
  /** Called when the engine is ready, receives the EngineCore instance */
  onReady?: (engine: EngineCore) => void;
}

/**
 * CmaCanvas — mounts a WebGL2 canvas for the Chroma Master Artist editor.
 *
 * Lifecycle:
 *   1. Mount: create EngineCore, attach ViewportController, start render loop
 *   2. Resize: ResizeObserver drives EngineCore.resize()
 *   3. Unmount: stop loop, destroy engine
 *
 * What it renders:
 *   - Dark (#1a1a1a) canvas background via gl.clear
 *   - White document rectangle centered according to pan/zoom state
 */
export function CmaCanvas({ docWidth, docHeight, onReady }: CmaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<EngineCore | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // ── Init engine ─────────────────────────────────────────────
    let engine: EngineCore;
    try {
      engine = new EngineCore(canvas);
    } catch (e) {
      console.error('[CmaCanvas] WebGL2 init failed:', e);
      return;
    }
    engineRef.current = engine;

    // Set document size so viewport.fit() has the correct aspect
    engine.viewport.setImageSize(docWidth, docHeight);

    // Attach viewport to canvas (pan/zoom events)
    engine.viewport.attach(canvas, () => {
      // viewport change triggers re-render on next RAF (no-op here — RAF loop handles it)
    });

    // Fit document to canvas initially (after first resize fires)
    let fitted = false;

    // ── Resize ──────────────────────────────────────────────────
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width === 0 || height === 0) return;
      engine.resize(width, height);
      if (!fitted) {
        engine.viewport.fit();
        fitted = true;
      }
    });
    ro.observe(canvas.parentElement ?? canvas);

    // ── Create a white "document" texture ───────────────────────
    // In Phase A-2 this will be replaced by the real layer compositor output.
    const whitePixel = new Uint8Array(docWidth * docHeight * 4);
    whitePixel.fill(255);
    const whiteTex = engine.textures.loadRawPixels('doc_bg', whitePixel, docWidth, docHeight);

    // ── Render loop ─────────────────────────────────────────────
    const { gl } = engine;
    engine.startRenderLoop(() => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.1, 0.1, 0.1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);

      // Draw checkerboard for transparent layer preview
      engine.drawCheckerboard();

      // Draw the white document rectangle with pan/zoom applied
      engine.drawWithViewport(whiteTex.texture, docWidth, docHeight);
    });

    onReady?.(engine);

    // ── Cleanup ─────────────────────────────────────────────────
    return () => {
      ro.disconnect();
      engine.viewport.detach(canvas);
      engine.destroy();
      engineRef.current = null;
    };
  }, [docWidth, docHeight, onReady]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full"
      style={{ display: 'block' }}
    />
  );
}
```

- [ ] **Step 3: Update editor page to use CmaCanvas**

Replace the placeholder canvas section in `web/chroma-artist-portal/app/artist/[docId]/page.tsx`.

Find the canvas area block:
```tsx
        {/* Canvas area (placeholder) */}
        <div className="flex-1 bg-[#141414] flex items-center justify-center overflow-hidden relative">
          <div
            className="bg-white shadow-2xl"
            style={{
              width: 600,
              height: Math.round(600 * (doc.canvas_height_px / doc.canvas_width_px)),
            }}
          >
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-white">
              <svg className="w-10 h-10 text-gray-200" fill="none" stroke="currentColor" strokeWidth={1} viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
              </svg>
              <p className="text-xs text-gray-300 font-medium">Canvas Renderer</p>
              <p className="text-[0.6875rem] text-gray-400">Phase A-2 — Sub-Plan 3</p>
            </div>
          </div>
        </div>
```

Replace with:
```tsx
        {/* Canvas area — live WebGL2 engine */}
        <div className="flex-1 bg-[#1a1a1a] overflow-hidden relative">
          <CmaCanvas
            docWidth={doc.canvas_width_px}
            docHeight={doc.canvas_height_px}
          />
        </div>
```

And add the import at the top of the file (after existing imports):
```tsx
import { CmaCanvas } from '../../components/CmaCanvas';
```

Also update the status badge in the menubar from:
```tsx
          <span className="text-[0.6875rem] text-arc-text-3 px-2 py-0.5 bg-arc-bg-2 rounded">
            Phase A-2 — Canvas coming soon
          </span>
```
to:
```tsx
          <ZoomBadge engine={engineRef} />
```

And add `useRef` import and `ZoomBadge` component at the bottom of the file:
```tsx
import { useRef, useState } from 'react';
import type { EngineCore } from '@arc/chroma-engine';

// ... existing code ...

function ZoomBadge({ engine }: { engine: React.RefObject<EngineCore | null> }) {
  const [zoom, setZoom] = useState(100);
  useEffect(() => {
    const e = engine.current;
    if (!e) return;
    const unsub = e.viewport.attach(e.canvas, (s) => setZoom(Math.round(s.zoom * 100)));
    return unsub;
  }, [engine]);
  return (
    <span className="text-[0.6875rem] text-arc-text-3 px-2 py-0.5 bg-arc-bg-2 rounded font-mono">
      {zoom}%
    </span>
  );
}
```

Wait — `ViewportController.attach()` doesn't return an unsubscribe function and the engine may not be ready when the effect runs. Simplify to just show static "100%" for now; the zoom badge can be wired properly in Sub-Plan 4 (tool system). Replace the ZoomBadge approach with a simple static label update:

Remove the ZoomBadge entirely and just remove the "Phase A-2" badge line:
```tsx
{/* no badge needed — canvas is live */}
```

- [ ] **Step 4: Type-check CMA portal**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-artist-portal
npx tsc --noEmit
```
Expected: 0 errors

- [ ] **Step 5: Type-check chroma-engine package**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web/chroma-engine
npx tsc --noEmit
```
Expected: 0 errors

- [ ] **Step 6: Commit**

```bash
git add web/chroma-artist-portal/components/CmaCanvas.tsx
git add web/chroma-artist-portal/app/artist/[docId]/page.tsx
git add web/chroma-artist-portal/tsconfig.json
git commit -m "feat(cma): wire live WebGL2 canvas via @arc/chroma-engine"
```

---

### Task B.7: Smoke test

- [ ] **Step 1: Start the backend**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
npm run dev
```

- [ ] **Step 2: Start the CMA portal**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core/web
npm run dev:cma
```
Expected: Portal starts on http://localhost:3510

- [ ] **Step 3: Sign in and open an artwork**

1. Navigate to http://localhost:3510
2. Sign in (or use Quick Sign In if dev creds are configured)
3. You should see the document list (or an empty state with "Create Artwork")
4. Click "Create Artwork" — a new document should be created and the editor opens
5. The editor canvas area should show the dark background with a white rectangle (the document)
6. Scroll wheel zooms in/out toward cursor
7. Space + drag (or middle-mouse drag) pans the canvas

- [ ] **Step 4: Verify CMS portal still runs**

```bash
npm run dev:chroma
```
Expected: CMS portal starts on http://localhost:3500 without errors — it still uses its own local engine copy

- [ ] **Step 5: Commit smoke test confirmation**

No code change needed. Mark task complete.

---

## What's next

Step B is complete when the CMA editor shows a live, pannable/zoomable white canvas.

**Sub-Plan 2 (Document Kernel)** is the next step: command system, layer model, history/undo, autosave. This gives the document data structure that the canvas will render in Sub-Plan 3.

**Full CMS engine migration** (moving all 60 files from `chroma-portal/lib/webgl/` into `@arc/chroma-engine`) is intentionally deferred. The CMS portal continues using its own local copies. This migration should be done in a dedicated plan with full regression testing.
