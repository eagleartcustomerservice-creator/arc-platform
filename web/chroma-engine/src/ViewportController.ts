/** Handles pan/zoom state for the WebGL canvas viewport */

export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number;
  rotation: number; // radians
  imageWidth: number;
  imageHeight: number;
  canvasWidth: number;
  canvasHeight: number;
}

export type ViewportChangeHandler = (state: ViewportState) => void;

export class ViewportController {
  private state: ViewportState = {
    panX: 0,
    panY: 0,
    zoom: 1,
    rotation: 0,
    imageWidth: 0,
    imageHeight: 0,
    canvasWidth: 0,
    canvasHeight: 0,
  };

  private canvasEl: HTMLCanvasElement | null = null;

  private onChange: ViewportChangeHandler | null = null;
  private isPanning = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private spaceHeld = false;

  /** When false, left-button drag is suppressed (Space+drag and middle-button still work) */
  allowPrimaryPan = true;

  // Bound event handlers for cleanup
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

  /** Zoom toward a specific screen point by the given factor (e.g. 1.5 = zoom in, 0.667 = zoom out) */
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

  /** Get canvas center in screen coordinates */
  getCanvasCenter(): { x: number; y: number } {
    const rect = this.canvasEl?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: rect.width / 2, y: rect.height / 2 };
  }

  /** Set viewport rotation (radians) */
  setRotation(angle: number): void {
    this.state.rotation = angle;
    this.notify();
  }

  /** Get current rotation (radians) */
  getRotation(): number {
    return this.state.rotation;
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

  setImageSize(width: number, height: number): void {
    this.state.imageWidth = width;
    this.state.imageHeight = height;
  }

  setCanvasSize(width: number, height: number): void {
    this.state.canvasWidth = width;
    this.state.canvasHeight = height;
  }

  getState(): Readonly<ViewportState> {
    return this.state;
  }

  get isSpaceHeld(): boolean {
    return this.spaceHeld;
  }

  /** Fit image to canvas */
  fit(): void {
    const { imageWidth, imageHeight, canvasWidth, canvasHeight } = this.state;
    if (!imageWidth || !imageHeight) return;

    const scaleX = canvasWidth / imageWidth;
    const scaleY = canvasHeight / imageHeight;
    const zoom = Math.min(scaleX, scaleY) * 0.95; // 5% margin

    this.state.zoom = zoom;
    this.state.panX = (canvasWidth - imageWidth * zoom) / 2;
    this.state.panY = (canvasHeight - imageHeight * zoom) / 2;
    this.notify();
  }

  /** Fit a normalized sub-region (0–1) of the image into the canvas */
  fitRect(rect: { x: number; y: number; w: number; h: number }): void {
    const { imageWidth, imageHeight, canvasWidth, canvasHeight } = this.state;
    if (!imageWidth || !imageHeight || rect.w <= 0 || rect.h <= 0) return;

    const regionW = rect.w * imageWidth;
    const regionH = rect.h * imageHeight;
    const scaleX = canvasWidth / regionW;
    const scaleY = canvasHeight / regionH;
    const zoom = Math.min(scaleX, scaleY) * 0.95;

    const regionCenterX = (rect.x + rect.w / 2) * imageWidth;
    const regionCenterY = (rect.y + rect.h / 2) * imageHeight;

    this.state.zoom = zoom;
    this.state.panX = canvasWidth / 2 - regionCenterX * zoom;
    this.state.panY = canvasHeight / 2 - regionCenterY * zoom;
    this.notify();
  }

  /** Set zoom to show image at 100% (1:1 pixel) */
  actual(): void {
    const { imageWidth, imageHeight, canvasWidth, canvasHeight } = this.state;
    if (!imageWidth || !imageHeight) return;

    this.state.zoom = 1;
    this.state.panX = (canvasWidth - imageWidth) / 2;
    this.state.panY = (canvasHeight - imageHeight) / 2;
    this.notify();
  }

  /** Set zoom level programmatically (percentage) */
  setZoom(zoomPercent: number): void {
    const { canvasWidth, canvasHeight, imageWidth, imageHeight } = this.state;
    const newZoom = zoomPercent / 100;
    const centerX = canvasWidth / 2;
    const centerY = canvasHeight / 2;

    // Zoom toward center
    const worldCenterX = (centerX - this.state.panX) / this.state.zoom;
    const worldCenterY = (centerY - this.state.panY) / this.state.zoom;

    this.state.zoom = newZoom;
    this.state.panX = centerX - worldCenterX * newZoom;
    this.state.panY = centerY - worldCenterY * newZoom;
    this.notify();
  }

  /** Get zoom as percentage */
  getZoomPercent(): number {
    return Math.round(this.state.zoom * 100);
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    const zoomFactor = e.deltaY > 0 ? 0.9 : 1.1;
    const newZoom = Math.max(0.1, Math.min(20, this.state.zoom * zoomFactor));

    // Zoom toward cursor
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    const worldX = (cx - this.state.panX) / this.state.zoom;
    const worldY = (cy - this.state.panY) / this.state.zoom;

    this.state.zoom = newZoom;
    this.state.panX = cx - worldX * newZoom;
    this.state.panY = cy - worldY * newZoom;
    this.notify();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'Space' && !e.repeat) {
      this.spaceHeld = true;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (e.code === 'Space') {
      this.spaceHeld = false;
      this.isPanning = false;
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    // Space+drag and middle-button always pan; left-button drag only pans when allowPrimaryPan is true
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
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    this.state.panX += dx;
    this.state.panY += dy;
    this.notify();
  }

  private handlePointerUp(_e: PointerEvent): void {
    this.isPanning = false;
  }

  /** Pan by a screen-space delta (CSS pixels). Used by canvas tools that drive panning manually. */
  panBy(dx: number, dy: number): void {
    this.state.panX += dx;
    this.state.panY += dy;
    this.notify();
  }

  private notify(): void {
    this.onChange?.({ ...this.state });
  }
}
