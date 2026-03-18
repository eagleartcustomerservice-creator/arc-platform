/** Brush stroke rendering engine: pointer events -> Catmull-Rom spline -> dab spacing -> texture */

import type { BrushPreset } from './BrushPresets';

export interface BrushDab {
  x: number;
  y: number;
  pressure: number;
  size: number;
  opacity: number;
}

export interface StrokePoint {
  x: number;
  y: number;
  pressure: number;
}

export class BrushEngine {
  private strokePoints: StrokePoint[] = [];
  private isStroking = false;
  private lastDabDist = 0;
  preset: BrushPreset;

  constructor(preset: BrushPreset) {
    this.preset = preset;
  }

  beginStroke(x: number, y: number, pressure: number): BrushDab[] {
    this.strokePoints = [{ x, y, pressure }];
    this.isStroking = true;
    this.lastDabDist = 0;
    // Place initial dab
    return [{
      x, y,
      pressure,
      size: this.preset.size * this.pressureSize(pressure),
      opacity: this.preset.opacity * this.preset.flow * pressure,
    }];
  }

  continueStroke(x: number, y: number, pressure: number): BrushDab[] {
    if (!this.isStroking) return [];

    this.strokePoints.push({ x, y, pressure });
    const dabs: BrushDab[] = [];

    // Interpolate between last two points using Catmull-Rom if we have enough points
    const pts = this.strokePoints;
    const n = pts.length;
    if (n < 2) return dabs;

    const p0 = n >= 3 ? pts[n - 3] : pts[n - 2];
    const p1 = pts[n - 2];
    const p2 = pts[n - 1];
    const p3 = p2; // extrapolate

    const spacing = this.preset.spacing * this.preset.size;
    const segLen = Math.sqrt((p2.x - p1.x) ** 2 + (p2.y - p1.y) ** 2);
    const steps = Math.ceil(segLen / Math.max(spacing * 0.5, 1));

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;

      // Catmull-Rom interpolation
      const ix = catmullRom(p0.x, p1.x, p2.x, p3.x, t);
      const iy = catmullRom(p0.y, p1.y, p2.y, p3.y, t);
      const ip = lerp(p1.pressure, p2.pressure, t);

      this.lastDabDist += segLen / steps;

      if (this.lastDabDist >= spacing) {
        this.lastDabDist -= spacing;
        dabs.push({
          x: ix,
          y: iy,
          pressure: ip,
          size: this.preset.size * this.pressureSize(ip),
          opacity: this.preset.opacity * this.preset.flow * ip,
        });
      }
    }

    return dabs;
  }

  endStroke(): void {
    this.isStroking = false;
    this.strokePoints = [];
  }

  isActive(): boolean {
    return this.isStroking;
  }

  private pressureSize(pressure: number): number {
    return 0.3 + 0.7 * pressure; // Min 30% of brush size at zero pressure
  }

  /** Generate a soft-edge brush tip alpha mask */
  static generateBrushTip(size: number, hardness: number): Float32Array {
    const data = new Float32Array(size * size);
    const center = size / 2;
    const radius = size / 2;
    const softRadius = radius * (1 - hardness);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - center + 0.5;
        const dy = y - center + 0.5;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist >= radius) {
          data[y * size + x] = 0;
        } else if (dist <= radius - softRadius) {
          data[y * size + x] = 1;
        } else {
          // Smooth falloff in the soft region
          const t = (radius - dist) / softRadius;
          data[y * size + x] = t * t * (3 - 2 * t); // smoothstep
        }
      }
    }

    return data;
  }
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
