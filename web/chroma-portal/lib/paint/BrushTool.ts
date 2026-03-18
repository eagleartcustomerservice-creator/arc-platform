/** Standard painting brush tool */

import { BrushEngine, type BrushDab } from './BrushEngine';
import { BRUSH_PRESETS, type BlendMode } from './BrushPresets';

export class BrushTool {
  engine: BrushEngine;
  color: [number, number, number] = [1, 1, 1]; // RGB 0-1
  blendMode: BlendMode = 'normal';
  private strokePoints: Array<{ x: number; y: number; pressure: number }> = [];

  constructor() {
    this.engine = new BrushEngine(BRUSH_PRESETS[0]);
  }

  setColor(r: number, g: number, b: number): void {
    this.color = [r, g, b];
  }

  setSize(size: number): void {
    this.engine.preset = { ...this.engine.preset, size: Math.max(1, Math.min(500, size)) };
  }

  setHardness(hardness: number): void {
    this.engine.preset = { ...this.engine.preset, hardness: Math.max(0, Math.min(1, hardness)) };
  }

  setOpacity(opacity: number): void {
    this.engine.preset = { ...this.engine.preset, opacity: Math.max(0, Math.min(1, opacity)) };
  }

  setFlow(flow: number): void {
    this.engine.preset = { ...this.engine.preset, flow: Math.max(0, Math.min(1, flow)) };
  }

  onPointerDown(x: number, y: number, pressure: number): BrushDab[] {
    this.strokePoints = [{ x, y, pressure }];
    return this.engine.beginStroke(x, y, pressure);
  }

  onPointerMove(x: number, y: number, pressure: number): BrushDab[] {
    this.strokePoints.push({ x, y, pressure });
    return this.engine.continueStroke(x, y, pressure);
  }

  onPointerUp(): void {
    this.engine.endStroke();
  }

  isActive(): boolean {
    return this.engine.isActive();
  }

  /** Get the accumulated stroke points for the current/last stroke */
  getCollectedPoints(): Array<{ x: number; y: number; pressure: number }> {
    return this.strokePoints;
  }
}
