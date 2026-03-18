/** Clone stamp tool — Alt+click source, paint sampled pixels at offset */

import { BrushEngine, type BrushDab } from './BrushEngine';
import { BRUSH_PRESETS } from './BrushPresets';

export interface CloneSource {
  x: number;
  y: number;
  set: boolean;
}

export class CloneStampTool {
  engine: BrushEngine;
  source: CloneSource = { x: 0, y: 0, set: false };
  aligned = true;
  private offset = { x: 0, y: 0 };
  private firstStroke = true;

  constructor() {
    this.engine = new BrushEngine(BRUSH_PRESETS[1]); // Round Hard
  }

  setSize(size: number): void {
    this.engine.preset = { ...this.engine.preset, size: Math.max(1, Math.min(500, size)) };
  }

  /** Alt+click to set source point */
  setSource(x: number, y: number): void {
    this.source = { x, y, set: true };
    this.firstStroke = true;
  }

  /**
   * Remove pressure from dab opacity.
   *
   * The clone stamp composite uses MAX-blend mask accumulation, so alpha
   * can never exceed the per-dab maximum.  Unlike SRC_ALPHA blending
   * (used by brush/eraser) where overlapping dabs naturally accumulate
   * (50% → 75% → 87.5%), MAX keeps only the peak value.
   *
   * Mouse events report pressure=0.5 — if we multiply opacity by pressure,
   * max alpha is capped at 0.5 and highlights come out dull/dark.
   * Pressure should only affect SIZE (via BrushEngine.pressureSize), not
   * opacity, for the clone stamp.
   */
  private fixDabOpacity(dabs: BrushDab[]): BrushDab[] {
    const baseOpacity = this.engine.preset.opacity * this.engine.preset.flow;
    for (const dab of dabs) {
      dab.opacity = baseOpacity;
    }
    return dabs;
  }

  onPointerDown(x: number, y: number, pressure: number): { dabs: BrushDab[]; sourceOffset: { x: number; y: number } } | null {
    if (!this.source.set) return null;

    if (this.firstStroke || !this.aligned) {
      this.offset = { x: this.source.x - x, y: this.source.y - y };
      this.firstStroke = false;
    }

    return {
      dabs: this.fixDabOpacity(this.engine.beginStroke(x, y, pressure)),
      sourceOffset: this.offset,
    };
  }

  onPointerMove(x: number, y: number, pressure: number): { dabs: BrushDab[]; sourceOffset: { x: number; y: number } } {
    return {
      dabs: this.fixDabOpacity(this.engine.continueStroke(x, y, pressure)),
      sourceOffset: this.offset,
    };
  }

  onPointerUp(): void {
    this.engine.endStroke();
  }

  isActive(): boolean {
    return this.engine.isActive();
  }

  hasSource(): boolean {
    return this.source.set;
  }
}
