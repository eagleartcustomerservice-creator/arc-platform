// web/chroma-engine/src/VectorRenderer.ts

export type VectorObjectType = 'rect' | 'ellipse' | 'polygon' | 'star' | 'line' | 'path' | 'text';

export interface VectorObject {
  id: string;
  type: VectorObjectType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;   // degrees
  fill: string | null;
  stroke: string | null;
  strokeWidth: number;
  opacity: number;    // 0–1
  props: Record<string, unknown>;  // type-specific (cornerRadius, sides, etc.)
}

export class VectorRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    this.canvas.style.cssText = 'position:absolute;top:0;left:0;pointer-events:none;';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas2D context unavailable');
    this.ctx = ctx;
  }

  getOverlayCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  clear(): void {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  renderObjects(objects: VectorObject[]): void {
    this.clear();
    for (const obj of objects) {
      this.renderObject(obj);
    }
  }

  hitTest(objects: VectorObject[], x: number, y: number): VectorObject | null {
    for (let i = objects.length - 1; i >= 0; i--) {
      const o = objects[i];
      if (x >= o.x && x <= o.x + o.width && y >= o.y && y <= o.y + o.height) {
        return o;
      }
    }
    return null;
  }

  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
  }

  destroy(): void {
    this.canvas.remove();
  }

  private renderObject(obj: VectorObject): void {
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = obj.opacity;
    // Translate to object center, rotate, translate back
    ctx.translate(obj.x + obj.width / 2, obj.y + obj.height / 2);
    ctx.rotate((obj.rotation * Math.PI) / 180);
    ctx.translate(-obj.width / 2, -obj.height / 2);

    switch (obj.type) {
      case 'rect':    this.drawRect(obj);    break;
      case 'ellipse': this.drawEllipse(obj); break;
      // polygon, star, line, path, text — implemented in Phase 3
      default: break;
    }
    ctx.restore();
  }

  private applyFillStroke(obj: VectorObject): void {
    if (obj.fill) {
      this.ctx.fillStyle = obj.fill;
      this.ctx.fill();
    }
    if (obj.stroke && obj.strokeWidth > 0) {
      this.ctx.strokeStyle = obj.stroke;
      this.ctx.lineWidth = obj.strokeWidth;
      this.ctx.stroke();
    }
  }

  private drawRect(obj: VectorObject): void {
    const radius = (obj.props.cornerRadius as number) ?? 0;
    this.ctx.beginPath();
    if (radius > 0 && this.ctx.roundRect) {
      this.ctx.roundRect(0, 0, obj.width, obj.height, radius);
    } else {
      this.ctx.rect(0, 0, obj.width, obj.height);
    }
    this.applyFillStroke(obj);
  }

  private drawEllipse(obj: VectorObject): void {
    this.ctx.beginPath();
    this.ctx.ellipse(obj.width / 2, obj.height / 2, obj.width / 2, obj.height / 2, 0, 0, Math.PI * 2);
    this.applyFillStroke(obj);
  }
}
