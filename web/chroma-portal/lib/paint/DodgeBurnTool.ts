/** Dodge (lighten) and Burn (darken) tool with tonal range targeting */

import { BrushEngine, type BrushDab } from './BrushEngine';
import { BRUSH_PRESETS } from './BrushPresets';

export type DodgeBurnMode = 'dodge' | 'burn';
export type TonalRange = 'shadows' | 'midtones' | 'highlights';

export class DodgeBurnTool {
  engine: BrushEngine;
  mode: DodgeBurnMode = 'dodge';
  range: TonalRange = 'midtones';
  exposure = 50; // 0-100%

  constructor() {
    // Opacity and flow are driven by exposure — start at sensible defaults
    this.engine = new BrushEngine({ ...BRUSH_PRESETS[0], opacity: 1.0, flow: 1.0 });
  }

  setSize(size: number): void {
    this.engine.preset = { ...this.engine.preset, size: Math.max(1, Math.min(500, size)) };
  }

  setExposure(exposure: number): void {
    this.exposure = Math.max(0, Math.min(100, exposure));
    // Drive the brush engine opacity from exposure so dab alpha carries the strength
    this.engine.preset = { ...this.engine.preset, opacity: this.exposure / 100 };
  }

  /** Get the luminosity adjustment factor for a given pixel luminance */
  getAdjustmentFactor(pixelLuminance: number): number {
    const factor = this.exposure / 100;
    let rangeWeight = 1;

    switch (this.range) {
      case 'shadows':
        rangeWeight = 1 - smoothstep(0, 0.5, pixelLuminance);
        break;
      case 'midtones':
        rangeWeight = 1 - Math.abs(pixelLuminance - 0.5) * 2;
        rangeWeight = Math.max(0, rangeWeight);
        break;
      case 'highlights':
        rangeWeight = smoothstep(0.5, 1, pixelLuminance);
        break;
    }

    return (this.mode === 'dodge' ? factor : -factor) * rangeWeight;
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

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
