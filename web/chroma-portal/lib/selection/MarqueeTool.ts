/** Rectangular and elliptical marquee selection tool */

import { SelectionMask, type SelectionMode } from './SelectionMask';

export type MarqueeShape = 'rectangle' | 'ellipse';

export interface MarqueeState {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  shape: MarqueeShape;
  constrain: boolean;   // Shift = constrain to square/circle
  fromCenter: boolean;  // Alt = draw from center
}

export class MarqueeTool {
  private state: MarqueeState | null = null;
  shape: MarqueeShape = 'rectangle';
  feather = 0;
  antiAlias = true;
  mode: SelectionMode = 'new';

  startDrag(x: number, y: number, constrain: boolean, fromCenter: boolean): void {
    this.state = {
      startX: x,
      startY: y,
      endX: x,
      endY: y,
      shape: this.shape,
      constrain,
      fromCenter,
    };
  }

  updateDrag(x: number, y: number, constrain: boolean, fromCenter: boolean): void {
    if (!this.state) return;
    this.state.endX = x;
    this.state.endY = y;
    this.state.constrain = constrain;
    this.state.fromCenter = fromCenter;
  }

  endDrag(imageWidth: number, imageHeight: number): SelectionMask | null {
    if (!this.state) return null;
    const { startX, startY, endX, endY, shape, constrain, fromCenter } = this.state;
    this.state = null;

    let x1 = Math.min(startX, endX);
    let y1 = Math.min(startY, endY);
    let x2 = Math.max(startX, endX);
    let y2 = Math.max(startY, endY);

    if (constrain) {
      const size = Math.max(x2 - x1, y2 - y1);
      x2 = x1 + size;
      y2 = y1 + size;
    }

    if (fromCenter) {
      const hw = (x2 - x1) / 2;
      const hh = (y2 - y1) / 2;
      x1 = startX - hw;
      y1 = startY - hh;
      x2 = startX + hw;
      y2 = startY + hh;
    }

    const mask = new SelectionMask(imageWidth, imageHeight);

    const ix1 = Math.max(0, Math.floor(x1));
    const iy1 = Math.max(0, Math.floor(y1));
    const ix2 = Math.min(imageWidth - 1, Math.ceil(x2));
    const iy2 = Math.min(imageHeight - 1, Math.ceil(y2));

    if (shape === 'rectangle') {
      for (let y = iy1; y <= iy2; y++) {
        for (let x = ix1; x <= ix2; x++) {
          let val = 1;
          if (this.antiAlias) {
            // Anti-alias at edges
            val = Math.min(1,
              Math.min(x - x1 + 0.5, x2 - x + 0.5, y - y1 + 0.5, y2 - y + 0.5)
            );
            val = Math.max(0, Math.min(1, val));
          }
          mask.set(x, y, val);
        }
      }
    } else {
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2;
      const rx = (x2 - x1) / 2;
      const ry = (y2 - y1) / 2;

      for (let y = iy1; y <= iy2; y++) {
        for (let x = ix1; x <= ix2; x++) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const dist = dx * dx + dy * dy;
          if (dist <= 1) {
            let val = 1;
            if (this.antiAlias && dist > 0.95) {
              val = (1 - dist) / 0.05;
            }
            mask.set(x, y, val);
          }
        }
      }
    }

    if (this.feather > 0) mask.feather(this.feather);
    return mask;
  }

  getPreviewRect(): { x1: number; y1: number; x2: number; y2: number } | null {
    if (!this.state) return null;
    return {
      x1: Math.min(this.state.startX, this.state.endX),
      y1: Math.min(this.state.startY, this.state.endY),
      x2: Math.max(this.state.startX, this.state.endX),
      y2: Math.max(this.state.startY, this.state.endY),
    };
  }

  isActive(): boolean {
    return this.state !== null;
  }
}
