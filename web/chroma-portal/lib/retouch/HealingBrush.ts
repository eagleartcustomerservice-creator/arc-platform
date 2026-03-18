/** Healing brush — clone with luminance matching at boundary */

import { BrushEngine, type BrushDab } from '../paint/BrushEngine';
import { BRUSH_PRESETS } from '../paint/BrushPresets';

export class HealingBrush {
  engine: BrushEngine;
  sourceX = 0;
  sourceY = 0;
  sourceSet = false;
  aligned = true;
  private offset = { x: 0, y: 0 };
  private firstStroke = true;

  constructor() {
    this.engine = new BrushEngine({ ...BRUSH_PRESETS[0], spacing: 0.2 });
  }

  setSize(size: number): void {
    this.engine.preset = { ...this.engine.preset, size: Math.max(1, Math.min(500, size)) };
  }

  setSource(x: number, y: number): void {
    this.sourceX = x;
    this.sourceY = y;
    this.sourceSet = true;
    this.firstStroke = true;
  }

  onPointerDown(x: number, y: number, pressure: number): { dabs: BrushDab[]; offset: { x: number; y: number } } | null {
    if (!this.sourceSet) return null;

    if (this.firstStroke || !this.aligned) {
      this.offset = { x: this.sourceX - x, y: this.sourceY - y };
      this.firstStroke = false;
    }

    return {
      dabs: this.engine.beginStroke(x, y, pressure),
      offset: this.offset,
    };
  }

  onPointerMove(x: number, y: number, pressure: number): { dabs: BrushDab[]; offset: { x: number; y: number } } {
    return {
      dabs: this.engine.continueStroke(x, y, pressure),
      offset: this.offset,
    };
  }

  onPointerUp(): void {
    this.engine.endStroke();
  }

  hasSource(): boolean {
    return this.sourceSet;
  }

  isActive(): boolean {
    return this.engine.isActive();
  }
}
