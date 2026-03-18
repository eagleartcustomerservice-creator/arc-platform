/** Eraser tool — paints with transparency or background color */

import { BrushEngine, type BrushDab } from './BrushEngine';
import { BRUSH_PRESETS } from './BrushPresets';

export class EraserTool {
  engine: BrushEngine;
  eraseToTransparency = true;
  backgroundColor: [number, number, number] = [1, 1, 1];
  private strokePoints: Array<{ x: number; y: number; pressure: number }> = [];

  constructor() {
    this.engine = new BrushEngine(BRUSH_PRESETS[6]); // Soft Eraser preset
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

  getCollectedPoints(): Array<{ x: number; y: number; pressure: number }> {
    return this.strokePoints;
  }
}
