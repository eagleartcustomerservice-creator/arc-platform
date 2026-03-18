/** Free transform tool — 8-handle bounding box + rotation, computes 2D affine matrix */

export interface TransformState {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;   // degrees
  scaleX: number;
  scaleY: number;
  skewX: number;      // degrees
  skewY: number;      // degrees
  anchorX: number;    // 0-1 reference point
  anchorY: number;    // 0-1 reference point
}

export type HandlePosition = 'tl' | 'tc' | 'tr' | 'ml' | 'mr' | 'bl' | 'bc' | 'br' | 'rotate';

export class FreeTransform {
  state: TransformState;
  private isDragging = false;
  private activeHandle: HandlePosition | 'body' | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private initialState: TransformState | null = null;

  constructor(x: number, y: number, width: number, height: number) {
    this.state = {
      x, y, width, height,
      rotation: 0, scaleX: 1, scaleY: 1,
      skewX: 0, skewY: 0,
      anchorX: 0.5, anchorY: 0.5,
    };
  }

  /** Get the 2D affine transformation matrix (3x3 for CSS/SVG) */
  getMatrix(): number[] {
    const { x, y, width, height, rotation, scaleX, scaleY, skewX, skewY, anchorX, anchorY } = this.state;
    const rad = (rotation * Math.PI) / 180;
    const skxRad = (skewX * Math.PI) / 180;
    const skyRad = (skewY * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const ox = x + width * anchorX;
    const oy = y + height * anchorY;

    // Compose: translate(origin) * rotate * scale * skew * translate(-origin) * translate(pos)
    const a = cos * scaleX + sin * Math.tan(skxRad) * scaleX;
    const b = sin * scaleX;
    const c = -sin * scaleY + cos * Math.tan(skyRad) * scaleY;
    const d = cos * scaleY;
    const tx = ox - a * ox - c * oy + x;
    const ty = oy - b * ox - d * oy + y;

    return [a, b, c, d, tx, ty];
  }

  /** Get handle positions in screen space */
  getHandles(): Array<{ handle: HandlePosition; x: number; y: number }> {
    const { x, y, width: w, height: h } = this.state;
    return [
      { handle: 'tl', x, y },
      { handle: 'tc', x: x + w / 2, y },
      { handle: 'tr', x: x + w, y },
      { handle: 'ml', x, y: y + h / 2 },
      { handle: 'mr', x: x + w, y: y + h / 2 },
      { handle: 'bl', x, y: y + h },
      { handle: 'bc', x: x + w / 2, y: y + h },
      { handle: 'br', x: x + w, y: y + h },
    ];
  }

  startDrag(handle: HandlePosition | 'body', mouseX: number, mouseY: number): void {
    this.isDragging = true;
    this.activeHandle = handle;
    this.dragStartX = mouseX;
    this.dragStartY = mouseY;
    this.initialState = { ...this.state };
  }

  updateDrag(mouseX: number, mouseY: number, shiftHeld: boolean): void {
    if (!this.isDragging || !this.initialState) return;
    const dx = mouseX - this.dragStartX;
    const dy = mouseY - this.dragStartY;
    const init = this.initialState;

    switch (this.activeHandle) {
      case 'body':
        this.state.x = init.x + dx;
        this.state.y = init.y + dy;
        break;
      case 'br':
        this.state.width = Math.max(1, init.width + dx);
        this.state.height = shiftHeld ? this.state.width * (init.height / init.width) : Math.max(1, init.height + dy);
        break;
      case 'bl':
        this.state.x = init.x + dx;
        this.state.width = Math.max(1, init.width - dx);
        this.state.height = shiftHeld ? this.state.width * (init.height / init.width) : Math.max(1, init.height + dy);
        break;
      case 'tr':
        this.state.y = init.y + dy;
        this.state.width = Math.max(1, init.width + dx);
        this.state.height = shiftHeld ? this.state.width * (init.height / init.width) : Math.max(1, init.height - dy);
        break;
      case 'tl':
        this.state.x = init.x + dx;
        this.state.y = init.y + dy;
        this.state.width = Math.max(1, init.width - dx);
        this.state.height = shiftHeld ? this.state.width * (init.height / init.width) : Math.max(1, init.height - dy);
        break;
      case 'tc':
        this.state.y = init.y + dy;
        this.state.height = Math.max(1, init.height - dy);
        break;
      case 'bc':
        this.state.height = Math.max(1, init.height + dy);
        break;
      case 'ml':
        this.state.x = init.x + dx;
        this.state.width = Math.max(1, init.width - dx);
        break;
      case 'mr':
        this.state.width = Math.max(1, init.width + dx);
        break;
      case 'rotate': {
        const cx = init.x + init.width / 2;
        const cy = init.y + init.height / 2;
        const angle = Math.atan2(mouseY - cy, mouseX - cx) * (180 / Math.PI);
        const startAngle = Math.atan2(this.dragStartY - cy, this.dragStartX - cx) * (180 / Math.PI);
        let rot = init.rotation + (angle - startAngle);
        if (shiftHeld) rot = Math.round(rot / 15) * 15; // Snap to 15-degree increments
        this.state.rotation = rot;
        break;
      }
    }
  }

  endDrag(): void {
    this.isDragging = false;
    this.activeHandle = null;
    this.initialState = null;
  }

  isActive(): boolean {
    return this.isDragging;
  }

  /** Set reference/anchor point (0-1 range) */
  setAnchor(x: number, y: number): void {
    this.state.anchorX = x;
    this.state.anchorY = y;
  }
}
