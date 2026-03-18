/** Spot healing brush — auto texture synthesis from surrounding area */

import { BrushEngine, type BrushDab } from '../paint/BrushEngine';
import { BRUSH_PRESETS } from '../paint/BrushPresets';

export class SpotHealingBrush {
  engine: BrushEngine;
  private healingRadius = 1.5; // multiplier of brush size for sampling area

  constructor() {
    this.engine = new BrushEngine({ ...BRUSH_PRESETS[0], spacing: 0.25 });
  }

  setSize(size: number): void {
    this.engine.preset = { ...this.engine.preset, size: Math.max(1, Math.min(500, size)) };
  }

  /** Compute healing data for a set of dabs — returns source sampling rectangles */
  computeHealing(
    dabs: BrushDab[],
    pixels: Uint8Array,
    width: number,
    height: number,
  ): Array<{ dab: BrushDab; sampleX: number; sampleY: number }> {
    const results: Array<{ dab: BrushDab; sampleX: number; sampleY: number }> = [];

    for (const dab of dabs) {
      const radius = dab.size * this.healingRadius;
      // Find the best matching patch around the dab by sampling the ring
      let bestX = dab.x;
      let bestY = dab.y;
      let bestDiff = Infinity;

      const steps = 8;
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const sx = Math.floor(dab.x + Math.cos(angle) * radius);
        const sy = Math.floor(dab.y + Math.sin(angle) * radius);

        if (sx < 0 || sx >= width || sy < 0 || sy >= height) continue;

        // Compare color similarity (simplified)
        const dabIdx = (Math.floor(dab.y) * width + Math.floor(dab.x)) * 4;
        const srcIdx = (sy * width + sx) * 4;

        const diff = Math.abs(pixels[dabIdx] - pixels[srcIdx]) +
                     Math.abs(pixels[dabIdx + 1] - pixels[srcIdx + 1]) +
                     Math.abs(pixels[dabIdx + 2] - pixels[srcIdx + 2]);

        if (diff < bestDiff) {
          bestDiff = diff;
          bestX = sx;
          bestY = sy;
        }
      }

      results.push({ dab, sampleX: bestX, sampleY: bestY });
    }

    return results;
  }

  onPointerDown(x: number, y: number, pressure: number): BrushDab[] {
    return this.engine.beginStroke(x, y, pressure);
  }

  onPointerMove(x: number, y: number, pressure: number): BrushDab[] {
    return this.engine.continueStroke(x, y, pressure);
  }

  onPointerUp(): void {
    this.engine.endStroke();
  }

  isActive(): boolean {
    return this.engine.isActive();
  }
}
