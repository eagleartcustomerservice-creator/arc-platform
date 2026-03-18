// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  computeVectorscope,
  rgbToScopeUV,
  buildScopeTargets,
  zoomUV,
  computePhaseAngles,
  type ScopeMode,
} from '../../lib/webgl/VectorscopeComputer';

function makePixels(width: number, height: number, r: number, g: number, b: number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  return data;
}

describe('VectorscopeComputer', () => {
  describe('computeVectorscope', () => {
    it('returns density grid of correct size', () => {
      const pixels = makePixels(4, 4, 128, 128, 128);
      const vs = computeVectorscope(pixels, 64);
      expect(vs.size).toBe(64);
      expect(vs.density.length).toBe(64 * 64);
    });

    it('defaults to gridSize 256', () => {
      const pixels = makePixels(2, 2, 100, 100, 100);
      const vs = computeVectorscope(pixels);
      expect(vs.size).toBe(256);
      expect(vs.density.length).toBe(256 * 256);
    });

    it('places neutral gray at center of grid', () => {
      const pixels = makePixels(4, 4, 128, 128, 128);
      const vs = computeVectorscope(pixels, 64);
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(16);
    });

    it('places pure white at center (achromatic)', () => {
      const pixels = makePixels(2, 2, 255, 255, 255);
      const vs = computeVectorscope(pixels, 64);
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(4);
    });

    it('places pure black at center (achromatic)', () => {
      const pixels = makePixels(2, 2, 0, 0, 0);
      const vs = computeVectorscope(pixels, 64);
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(4);
    });

    it('places saturated red away from center', () => {
      const pixels = makePixels(2, 2, 255, 0, 0);
      const vs = computeVectorscope(pixels, 64);
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(0);
      expect(vs.max).toBe(4);
    });

    it('places saturated blue away from center', () => {
      const pixels = makePixels(2, 2, 0, 0, 255);
      const vs = computeVectorscope(pixels, 64);
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(0);
    });

    it('max tracks the highest density bin', () => {
      const pixels = makePixels(8, 8, 50, 100, 150);
      const vs = computeVectorscope(pixels, 32);
      expect(vs.max).toBe(64);
    });

    it('returns max=0 for empty pixel buffer', () => {
      const pixels = new Uint8Array(0);
      const vs = computeVectorscope(pixels, 16);
      expect(vs.max).toBe(0);
      expect(vs.density.length).toBe(16 * 16);
    });

    it('handles mixed colors producing multiple density bins', () => {
      const pixels = new Uint8Array(16);
      pixels[0] = 255; pixels[1] = 0; pixels[2] = 0; pixels[3] = 255;
      pixels[4] = 0; pixels[5] = 255; pixels[6] = 0; pixels[7] = 255;
      pixels[8] = 0; pixels[9] = 0; pixels[10] = 255; pixels[11] = 255;
      pixels[12] = 255; pixels[13] = 255; pixels[14] = 255; pixels[15] = 255;

      const vs = computeVectorscope(pixels, 32);
      expect(vs.max).toBe(1);
      let total = 0;
      for (let i = 0; i < vs.density.length; i++) total += vs.density[i];
      expect(total).toBe(4);
    });

    it('symmetry: complementary colors plot on opposite sides of center', () => {
      const redPixels = makePixels(1, 1, 255, 0, 0);
      const cyanPixels = makePixels(1, 1, 0, 255, 255);
      const vsR = computeVectorscope(redPixels, 64);
      const vsC = computeVectorscope(cyanPixels, 64);

      let redBin = -1, cyanBin = -1;
      for (let i = 0; i < vsR.density.length; i++) {
        if (vsR.density[i] > 0) redBin = i;
        if (vsC.density[i] > 0) cyanBin = i;
      }
      expect(redBin).not.toBe(-1);
      expect(cyanBin).not.toBe(-1);
      const rX = redBin % 64;
      const cX = cyanBin % 64;
      const center = 31;
      expect(Math.sign(rX - center)).not.toBe(Math.sign(cX - center));
    });

    it('zoom=1 is identity (same result as no zoom)', () => {
      const pixels = makePixels(4, 4, 100, 50, 200);
      const vs1 = computeVectorscope(pixels, 32, 1);
      const vsDefault = computeVectorscope(pixels, 32);
      expect(Array.from(vs1.density)).toEqual(Array.from(vsDefault.density));
      expect(vs1.max).toBe(vsDefault.max);
    });

    it('zoom>1 spreads density away from center', () => {
      // A pastel color: small chroma displacement
      const pixels = makePixels(4, 4, 150, 130, 140);
      const vs1 = computeVectorscope(pixels, 64, 1);
      const vs2 = computeVectorscope(pixels, 64, 2);

      // Find the occupied bin for each
      let bin1 = -1, bin2 = -1;
      for (let i = 0; i < vs1.density.length; i++) {
        if (vs1.density[i] > 0) bin1 = i;
        if (vs2.density[i] > 0) bin2 = i;
      }
      expect(bin1).not.toBe(-1);
      expect(bin2).not.toBe(-1);

      // Compute distance from center for each
      const center = 31;
      const d1 = Math.hypot((bin1 % 64) - center, Math.floor(bin1 / 64) - center);
      const d2 = Math.hypot((bin2 % 64) - center, Math.floor(bin2 / 64) - center);
      expect(d2).toBeGreaterThan(d1);
    });

    it('zoom keeps neutral gray at center', () => {
      const pixels = makePixels(4, 4, 128, 128, 128);
      const vs = computeVectorscope(pixels, 64, 4);
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(16);
    });
  });

  describe('computeVectorscope — ycbcr709 mode', () => {
    it('neutral gray still at center in ycbcr709 mode', () => {
      const pixels = makePixels(4, 4, 128, 128, 128);
      const vs = computeVectorscope(pixels, 64, 1, 'ycbcr709');
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(16);
    });

    it('white is achromatic in ycbcr709 mode', () => {
      const pixels = makePixels(2, 2, 255, 255, 255);
      const vs = computeVectorscope(pixels, 64, 1, 'ycbcr709');
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(4);
    });

    it('saturated red is off-center in ycbcr709 mode', () => {
      const pixels = makePixels(2, 2, 255, 0, 0);
      const vs = computeVectorscope(pixels, 64, 1, 'ycbcr709');
      const centerRegion = { count: 0 };
      for (let y = 28; y <= 35; y++) {
        for (let x = 28; x <= 35; x++) {
          centerRegion.count += vs.density[y * 64 + x];
        }
      }
      expect(centerRegion.count).toBe(0);
    });

    it('ycbcr709 produces different bin positions than uv_simple for saturated colors', () => {
      const pixels = makePixels(1, 1, 255, 0, 0);
      const vsUv = computeVectorscope(pixels, 64, 1, 'uv_simple');
      const vs709 = computeVectorscope(pixels, 64, 1, 'ycbcr709');

      let binUv = -1, bin709 = -1;
      for (let i = 0; i < vsUv.density.length; i++) {
        if (vsUv.density[i] > 0) binUv = i;
        if (vs709.density[i] > 0) bin709 = i;
      }
      // Different scaling → different bin positions
      expect(binUv).not.toBe(bin709);
    });

    it('ycbcr709 targets are closer to center than uv_simple (broadcast scaling)', () => {
      // The broadcast scaling divides by 2*(1-K), compressing chroma range
      // So saturated primaries should be closer to center in ycbcr709
      const uvR = rgbToScopeUV(1, 0, 0, 'uv_simple');
      const y709R = rgbToScopeUV(1, 0, 0, 'ycbcr709');

      // Distance from center
      const dUv = Math.hypot(uvR.u - 0.5, uvR.v - 0.5);
      const d709 = Math.hypot(y709R.u - 0.5, y709R.v - 0.5);
      expect(d709).toBeLessThan(dUv);
    });

    it('complementary symmetry holds in ycbcr709 mode', () => {
      const red = rgbToScopeUV(1, 0, 0, 'ycbcr709');
      const cyan = rgbToScopeUV(0, 1, 1, 'ycbcr709');
      expect(red.u + cyan.u).toBeCloseTo(1, 4);
      expect(red.v + cyan.v).toBeCloseTo(1, 4);
    });

    it('zoom works with ycbcr709 mode', () => {
      const pixels = makePixels(4, 4, 150, 130, 140);
      const vs1 = computeVectorscope(pixels, 64, 1, 'ycbcr709');
      const vs2 = computeVectorscope(pixels, 64, 2, 'ycbcr709');

      let bin1 = -1, bin2 = -1;
      for (let i = 0; i < vs1.density.length; i++) {
        if (vs1.density[i] > 0) bin1 = i;
        if (vs2.density[i] > 0) bin2 = i;
      }
      const center = 31;
      const d1 = Math.hypot((bin1 % 64) - center, Math.floor(bin1 / 64) - center);
      const d2 = Math.hypot((bin2 % 64) - center, Math.floor(bin2 / 64) - center);
      expect(d2).toBeGreaterThan(d1);
    });
  });

  describe('zoomUV', () => {
    it('zoom=1 is identity', () => {
      const { u, v } = zoomUV(0.3, 0.7, 1);
      expect(u).toBeCloseTo(0.3, 5);
      expect(v).toBeCloseTo(0.7, 5);
    });

    it('center stays at center regardless of zoom', () => {
      const { u, v } = zoomUV(0.5, 0.5, 4);
      expect(u).toBeCloseTo(0.5, 5);
      expect(v).toBeCloseTo(0.5, 5);
    });

    it('zoom=2 doubles distance from center', () => {
      const { u, v } = zoomUV(0.6, 0.4, 2);
      // 0.6 is 0.1 from center → 0.2 → 0.7
      expect(u).toBeCloseTo(0.7, 5);
      // 0.4 is -0.1 from center → -0.2 → 0.3
      expect(v).toBeCloseTo(0.3, 5);
    });

    it('clamps to [0..1] when zoom pushes past bounds', () => {
      const { u, v } = zoomUV(0.9, 0.1, 4);
      // 0.9 → (0.9-0.5)*4 = 1.6 → clamp to 1
      expect(u).toBe(1);
      // 0.1 → (0.1-0.5)*4 = -1.6 → clamp to 0
      expect(v).toBe(0);
    });

    it('zoom < 1 is treated as 1', () => {
      const { u, v } = zoomUV(0.3, 0.7, 0.5);
      expect(u).toBeCloseTo(0.3, 5);
      expect(v).toBeCloseTo(0.7, 5);
    });

    it('symmetry: equal distance from center stays equal', () => {
      const a = zoomUV(0.6, 0.5, 3);
      const b = zoomUV(0.4, 0.5, 3);
      // 0.6 and 0.4 are equidistant from 0.5
      expect(a.u + b.u).toBeCloseTo(1, 5);
    });
  });

  describe('rgbToScopeUV', () => {
    it('maps neutral gray to center (0.5, 0.5)', () => {
      const { u, v } = rgbToScopeUV(0.5, 0.5, 0.5);
      expect(u).toBeCloseTo(0.5, 5);
      expect(v).toBeCloseTo(0.5, 5);
    });

    it('maps white to center', () => {
      const { u, v } = rgbToScopeUV(1, 1, 1);
      expect(u).toBeCloseTo(0.5, 5);
      expect(v).toBeCloseTo(0.5, 5);
    });

    it('maps black to center', () => {
      const { u, v } = rgbToScopeUV(0, 0, 0);
      expect(u).toBeCloseTo(0.5, 5);
      expect(v).toBeCloseTo(0.5, 5);
    });

    it('maps pure red: Cr positive (v > 0.5), Cb negative (u < 0.5)', () => {
      const { u, v } = rgbToScopeUV(1, 0, 0);
      expect(u).toBeLessThan(0.5);
      expect(v).toBeGreaterThan(0.5);
    });

    it('maps pure blue: Cb positive (u > 0.5)', () => {
      const { u } = rgbToScopeUV(0, 0, 1);
      expect(u).toBeGreaterThan(0.5);
    });

    it('maps pure green: both Cb and Cr negative', () => {
      const { u, v } = rgbToScopeUV(0, 1, 0);
      expect(u).toBeLessThan(0.5);
      expect(v).toBeLessThan(0.5);
    });

    it('complementary colors are symmetric around center', () => {
      const red = rgbToScopeUV(1, 0, 0);
      const cyan = rgbToScopeUV(0, 1, 1);
      expect(red.u + cyan.u).toBeCloseTo(1, 4);
      expect(red.v + cyan.v).toBeCloseTo(1, 4);
    });

    it('yellow and blue are symmetric around center', () => {
      const yellow = rgbToScopeUV(1, 1, 0);
      const blue = rgbToScopeUV(0, 0, 1);
      expect(yellow.u + blue.u).toBeCloseTo(1, 4);
      expect(yellow.v + blue.v).toBeCloseTo(1, 4);
    });

    it('clamps extreme values to [0..1]', () => {
      const { v } = rgbToScopeUV(1, 0, 0);
      expect(v).toBeLessThanOrEqual(1);
      expect(v).toBeGreaterThanOrEqual(0);
    });
  });

  describe('rgbToScopeUV — ycbcr709 mode', () => {
    it('neutral gray at center in ycbcr709', () => {
      const { u, v } = rgbToScopeUV(0.5, 0.5, 0.5, 'ycbcr709');
      expect(u).toBeCloseTo(0.5, 5);
      expect(v).toBeCloseTo(0.5, 5);
    });

    it('white at center in ycbcr709', () => {
      const { u, v } = rgbToScopeUV(1, 1, 1, 'ycbcr709');
      expect(u).toBeCloseTo(0.5, 5);
      expect(v).toBeCloseTo(0.5, 5);
    });

    it('red still has v > 0.5 and u < 0.5 in ycbcr709', () => {
      const { u, v } = rgbToScopeUV(1, 0, 0, 'ycbcr709');
      expect(u).toBeLessThan(0.5);
      expect(v).toBeGreaterThan(0.5);
    });

    it('ycbcr709 values are within [0..1]', () => {
      const primaries: Array<[number, number, number]> = [
        [1, 0, 0], [0, 1, 0], [0, 0, 1],
        [1, 1, 0], [0, 1, 1], [1, 0, 1],
      ];
      for (const [r, g, b] of primaries) {
        const { u, v } = rgbToScopeUV(r, g, b, 'ycbcr709');
        expect(u).toBeGreaterThanOrEqual(0);
        expect(u).toBeLessThanOrEqual(1);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    });

    it('ycbcr709 produces different positions than uv_simple', () => {
      const uvR = rgbToScopeUV(1, 0, 0, 'uv_simple');
      const y709R = rgbToScopeUV(1, 0, 0, 'ycbcr709');
      // The scaling differs, so positions should differ
      expect(uvR.u).not.toBeCloseTo(y709R.u, 2);
    });

    it('complementary symmetry in ycbcr709', () => {
      const green = rgbToScopeUV(0, 1, 0, 'ycbcr709');
      const magenta = rgbToScopeUV(1, 0, 1, 'ycbcr709');
      expect(green.u + magenta.u).toBeCloseTo(1, 4);
      expect(green.v + magenta.v).toBeCloseTo(1, 4);
    });
  });

  describe('buildScopeTargets', () => {
    it('returns 6 targets (R, G, B, Y, C, M)', () => {
      const targets = buildScopeTargets(256);
      expect(targets.length).toBe(6);
      const keys = targets.map((t) => t.key);
      expect(keys).toContain('R');
      expect(keys).toContain('G');
      expect(keys).toContain('B');
      expect(keys).toContain('Y');
      expect(keys).toContain('C');
      expect(keys).toContain('M');
    });

    it('all coordinates are within canvas bounds', () => {
      const size = 200;
      const targets = buildScopeTargets(size);
      for (const t of targets) {
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x).toBeLessThanOrEqual(size - 1);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeLessThanOrEqual(size - 1);
      }
    });

    it('complementary pairs are on opposite sides of center', () => {
      const size = 256;
      const targets = buildScopeTargets(size);
      const byKey = Object.fromEntries(targets.map((t) => [t.key, t]));
      const center = (size - 1) / 2;

      expect(byKey['R'].x + byKey['C'].x).toBeCloseTo(2 * center, 0);
      expect(byKey['R'].y + byKey['C'].y).toBeCloseTo(2 * center, 0);
      expect(byKey['G'].x + byKey['M'].x).toBeCloseTo(2 * center, 0);
      expect(byKey['G'].y + byKey['M'].y).toBeCloseTo(2 * center, 0);
      expect(byKey['B'].x + byKey['Y'].x).toBeCloseTo(2 * center, 0);
      expect(byKey['B'].y + byKey['Y'].y).toBeCloseTo(2 * center, 0);
    });

    it('targets match where pure colors land in computeVectorscope', () => {
      const size = 64;
      const targets = buildScopeTargets(size);
      const byKey = Object.fromEntries(targets.map((t) => [t.key, t]));

      const redPixels = makePixels(1, 1, 255, 0, 0);
      const vs = computeVectorscope(redPixels, size);

      let redBinX = -1, redBinY = -1;
      for (let i = 0; i < vs.density.length; i++) {
        if (vs.density[i] > 0) {
          redBinX = i % size;
          redBinY = Math.floor(i / size);
        }
      }

      expect(Math.abs(byKey['R'].x - redBinX)).toBeLessThanOrEqual(1);
      expect(Math.abs(byKey['R'].y - redBinY)).toBeLessThanOrEqual(1);
    });

    it('zoom moves targets further from center (when not already clamped)', () => {
      const size = 128;
      const pixels = makePixels(1, 1, 160, 140, 150);
      const vs1 = computeVectorscope(pixels, size, 1);
      const vs2 = computeVectorscope(pixels, size, 2);

      let bin1 = -1, bin2 = -1;
      for (let i = 0; i < vs1.density.length; i++) {
        if (vs1.density[i] > 0) bin1 = i;
        if (vs2.density[i] > 0) bin2 = i;
      }
      const center = (size - 1) / 2;
      const d1 = Math.hypot((bin1 % size) - center, Math.floor(bin1 / size) - center);
      const d2 = Math.hypot((bin2 % size) - center, Math.floor(bin2 / size) - center);
      expect(d2).toBeGreaterThan(d1);
    });

    it('zoomed targets match zoomed density positions', () => {
      const size = 64;
      const zoom = 2;
      const targets = buildScopeTargets(size, zoom);
      const byKey = Object.fromEntries(targets.map((t) => [t.key, t]));

      // Use green (less likely to be clamped)
      const greenPixels = makePixels(1, 1, 0, 255, 0);
      const vs = computeVectorscope(greenPixels, size, zoom);

      let gBinX = -1, gBinY = -1;
      for (let i = 0; i < vs.density.length; i++) {
        if (vs.density[i] > 0) {
          gBinX = i % size;
          gBinY = Math.floor(i / size);
        }
      }

      expect(Math.abs(byKey['G'].x - gBinX)).toBeLessThanOrEqual(1);
      expect(Math.abs(byKey['G'].y - gBinY)).toBeLessThanOrEqual(1);
    });

    it('zoom=1 gives same positions as no zoom', () => {
      const t1 = buildScopeTargets(256, 1);
      const tDefault = buildScopeTargets(256);
      for (let i = 0; i < t1.length; i++) {
        expect(t1[i].x).toBe(tDefault[i].x);
        expect(t1[i].y).toBe(tDefault[i].y);
      }
    });

    it('each target has a non-empty color string', () => {
      const targets = buildScopeTargets(100);
      for (const t of targets) {
        expect(t.color.length).toBeGreaterThan(0);
      }
    });

    it('scales correctly with different canvas sizes', () => {
      const small = buildScopeTargets(64);
      const large = buildScopeTargets(256);

      const sR = small.find((t) => t.key === 'R')!;
      const lR = large.find((t) => t.key === 'R')!;
      expect(sR.x / 63).toBeCloseTo(lR.x / 255, 1);
      expect(sR.y / 63).toBeCloseTo(lR.y / 255, 1);
    });

    it('zoomed targets stay within canvas bounds', () => {
      const size = 128;
      const targets = buildScopeTargets(size, 4);
      for (const t of targets) {
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x).toBeLessThanOrEqual(size - 1);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeLessThanOrEqual(size - 1);
      }
    });
  });

  describe('buildScopeTargets — ycbcr709 mode', () => {
    it('returns 6 targets in ycbcr709 mode', () => {
      const targets = buildScopeTargets(256, 1, 'ycbcr709');
      expect(targets.length).toBe(6);
    });

    it('all coords within bounds in ycbcr709 mode', () => {
      const size = 200;
      const targets = buildScopeTargets(size, 1, 'ycbcr709');
      for (const t of targets) {
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x).toBeLessThanOrEqual(size - 1);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeLessThanOrEqual(size - 1);
      }
    });

    it('ycbcr709 targets differ from uv_simple targets', () => {
      const uvTargets = buildScopeTargets(256, 1, 'uv_simple');
      const y709Targets = buildScopeTargets(256, 1, 'ycbcr709');

      const uvR = uvTargets.find((t) => t.key === 'R')!;
      const y709R = y709Targets.find((t) => t.key === 'R')!;
      // Different scaling should give different positions
      expect(uvR.x).not.toBe(y709R.x);
    });

    it('ycbcr709 targets match ycbcr709 density', () => {
      const size = 64;
      const targets = buildScopeTargets(size, 1, 'ycbcr709');
      const byKey = Object.fromEntries(targets.map((t) => [t.key, t]));

      const redPixels = makePixels(1, 1, 255, 0, 0);
      const vs = computeVectorscope(redPixels, size, 1, 'ycbcr709');

      let binX = -1, binY = -1;
      for (let i = 0; i < vs.density.length; i++) {
        if (vs.density[i] > 0) {
          binX = i % size;
          binY = Math.floor(i / size);
        }
      }
      expect(Math.abs(byKey['R'].x - binX)).toBeLessThanOrEqual(1);
      expect(Math.abs(byKey['R'].y - binY)).toBeLessThanOrEqual(1);
    });

    it('complementary pairs symmetric in ycbcr709', () => {
      const size = 256;
      const targets = buildScopeTargets(size, 1, 'ycbcr709');
      const byKey = Object.fromEntries(targets.map((t) => [t.key, t]));
      const center = (size - 1) / 2;

      expect(byKey['R'].x + byKey['C'].x).toBeCloseTo(2 * center, 0);
      expect(byKey['R'].y + byKey['C'].y).toBeCloseTo(2 * center, 0);
    });

    it('zoomed ycbcr709 targets stay in bounds', () => {
      const size = 128;
      const targets = buildScopeTargets(size, 4, 'ycbcr709');
      for (const t of targets) {
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x).toBeLessThanOrEqual(size - 1);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeLessThanOrEqual(size - 1);
      }
    });
  });

  describe('buildScopeTargets — 75% tolerance levels', () => {
    it('default levels returns only 100% targets with level field', () => {
      const targets = buildScopeTargets(256);
      expect(targets.length).toBe(6);
      for (const t of targets) {
        expect(t.level).toBe('100');
      }
    });

    it('levels=[75] returns 6 targets at 75% saturation', () => {
      const targets = buildScopeTargets(256, 1, 'uv_simple', ['75']);
      expect(targets.length).toBe(6);
      for (const t of targets) {
        expect(t.level).toBe('75');
      }
    });

    it('levels=[100,75] returns 12 targets (6 per level)', () => {
      const targets = buildScopeTargets(256, 1, 'uv_simple', ['100', '75']);
      expect(targets.length).toBe(12);
      const t100 = targets.filter((t) => t.level === '100');
      const t75 = targets.filter((t) => t.level === '75');
      expect(t100.length).toBe(6);
      expect(t75.length).toBe(6);
    });

    it('75% targets are closer to center than 100% targets', () => {
      // Use ycbcr709 mode — uv_simple clamps some primaries to the same edge position
      const size = 256;
      const center = (size - 1) / 2;
      const all = buildScopeTargets(size, 1, 'ycbcr709', ['100', '75']);

      for (const key of ['R', 'G', 'B', 'Y', 'C', 'M']) {
        const t100 = all.find((t) => t.key === key && t.level === '100')!;
        const t75 = all.find((t) => t.key === key && t.level === '75')!;
        const d100 = Math.hypot(t100.x - center, t100.y - center);
        const d75 = Math.hypot(t75.x - center, t75.y - center);
        expect(d75).toBeLessThan(d100);
      }
    });

    it('75% targets are in same angular direction as 100% targets', () => {
      const size = 256;
      const center = (size - 1) / 2;
      const all = buildScopeTargets(size, 1, 'uv_simple', ['100', '75']);

      for (const key of ['R', 'G', 'B', 'Y', 'C', 'M']) {
        const t100 = all.find((t) => t.key === key && t.level === '100')!;
        const t75 = all.find((t) => t.key === key && t.level === '75')!;

        const angle100 = Math.atan2(t100.y - center, t100.x - center);
        const angle75 = Math.atan2(t75.y - center, t75.x - center);
        // Angles should be very close (within a few degrees at most)
        expect(Math.abs(angle100 - angle75)).toBeLessThan(0.15);
      }
    });

    it('75% targets within canvas bounds', () => {
      const size = 200;
      const targets = buildScopeTargets(size, 1, 'uv_simple', ['75']);
      for (const t of targets) {
        expect(t.x).toBeGreaterThanOrEqual(0);
        expect(t.x).toBeLessThanOrEqual(size - 1);
        expect(t.y).toBeGreaterThanOrEqual(0);
        expect(t.y).toBeLessThanOrEqual(size - 1);
      }
    });

    it('75% targets match 75% saturated pixel positions in density', () => {
      const size = 64;
      const targets = buildScopeTargets(size, 1, 'uv_simple', ['75']);
      const byKey = Object.fromEntries(targets.map((t) => [t.key, t]));

      // 75% red = (191, 0, 0) — round(255*0.75) = 191
      const redPixels = makePixels(1, 1, 191, 0, 0);
      const vs = computeVectorscope(redPixels, size);

      let binX = -1, binY = -1;
      for (let i = 0; i < vs.density.length; i++) {
        if (vs.density[i] > 0) {
          binX = i % size;
          binY = Math.floor(i / size);
        }
      }
      expect(Math.abs(byKey['R'].x - binX)).toBeLessThanOrEqual(1);
      expect(Math.abs(byKey['R'].y - binY)).toBeLessThanOrEqual(1);
    });

    it('75% targets work with ycbcr709 mode', () => {
      const size = 256;
      const center = (size - 1) / 2;
      const all = buildScopeTargets(size, 1, 'ycbcr709', ['100', '75']);

      const t100R = all.find((t) => t.key === 'R' && t.level === '100')!;
      const t75R = all.find((t) => t.key === 'R' && t.level === '75')!;

      const d100 = Math.hypot(t100R.x - center, t100R.y - center);
      const d75 = Math.hypot(t75R.x - center, t75R.y - center);
      expect(d75).toBeLessThan(d100);
    });

    it('75% targets work with zoom', () => {
      const size = 128;
      const center = (size - 1) / 2;
      const t75z1 = buildScopeTargets(size, 1, 'uv_simple', ['75']);
      const t75z2 = buildScopeTargets(size, 2, 'uv_simple', ['75']);

      // Pick a target that won't be clamped at zoom=1
      // Use yellow (moderate chroma)
      const y1 = t75z1.find((t) => t.key === 'Y')!;
      const y2 = t75z2.find((t) => t.key === 'Y')!;

      const d1 = Math.hypot(y1.x - center, y1.y - center);
      const d2 = Math.hypot(y2.x - center, y2.y - center);
      // Zoom should push 75% targets further from center
      expect(d2).toBeGreaterThanOrEqual(d1);
    });

    it('complementary 75% pairs are symmetric around center', () => {
      const size = 256;
      const targets = buildScopeTargets(size, 1, 'uv_simple', ['75']);
      const byKey = Object.fromEntries(targets.map((t) => [t.key, t]));
      const center = (size - 1) / 2;

      expect(byKey['R'].x + byKey['C'].x).toBeCloseTo(2 * center, 0);
      expect(byKey['R'].y + byKey['C'].y).toBeCloseTo(2 * center, 0);
      expect(byKey['G'].x + byKey['M'].x).toBeCloseTo(2 * center, 0);
      expect(byKey['G'].y + byKey['M'].y).toBeCloseTo(2 * center, 0);
      expect(byKey['B'].x + byKey['Y'].x).toBeCloseTo(2 * center, 0);
      expect(byKey['B'].y + byKey['Y'].y).toBeCloseTo(2 * center, 0);
    });
  });

  describe('computePhaseAngles', () => {
    it('returns angles for all six primaries/secondaries', () => {
      const angles = computePhaseAngles();
      expect(angles).toHaveProperty('R');
      expect(angles).toHaveProperty('G');
      expect(angles).toHaveProperty('B');
      expect(angles).toHaveProperty('Y');
      expect(angles).toHaveProperty('C');
      expect(angles).toHaveProperty('M');
    });

    it('all angles are in [0, 360) range', () => {
      for (const mode of ['uv_simple', 'ycbcr709'] as ScopeMode[]) {
        const angles = computePhaseAngles(mode);
        for (const key of ['R', 'G', 'B', 'Y', 'C', 'M'] as const) {
          expect(angles[key]).toBeGreaterThanOrEqual(0);
          expect(angles[key]).toBeLessThan(360);
        }
      }
    });

    it('complementary colors are ~180° apart', () => {
      const angles = computePhaseAngles('uv_simple');
      const diff = (a: number, b: number) => {
        let d = Math.abs(a - b);
        if (d > 180) d = 360 - d;
        return d;
      };
      expect(diff(angles.R, angles.C)).toBeCloseTo(180, 0);
      expect(diff(angles.G, angles.M)).toBeCloseTo(180, 0);
      expect(diff(angles.B, angles.Y)).toBeCloseTo(180, 0);
    });

    it('complementary colors are ~180° apart in ycbcr709', () => {
      const angles = computePhaseAngles('ycbcr709');
      const diff = (a: number, b: number) => {
        let d = Math.abs(a - b);
        if (d > 180) d = 360 - d;
        return d;
      };
      expect(diff(angles.R, angles.C)).toBeCloseTo(180, 0);
      expect(diff(angles.G, angles.M)).toBeCloseTo(180, 0);
      expect(diff(angles.B, angles.Y)).toBeCloseTo(180, 0);
    });

    it('all six angles are distinct', () => {
      const angles = computePhaseAngles('ycbcr709');
      const values = Object.values(angles);
      const unique = new Set(values.map((v) => Math.round(v)));
      expect(unique.size).toBe(6);
    });

    it('red is in upper-left quadrant (Cr+, Cb-) → angle between 90° and 180°', () => {
      const angles = computePhaseAngles('uv_simple');
      // Red: u < 0.5, v > 0.5 → dx < 0, dy > 0 → second quadrant → 90°–180°
      expect(angles.R).toBeGreaterThan(90);
      expect(angles.R).toBeLessThan(180);
    });

    it('blue is in lower-right quadrant (Cr-, Cb+) → angle between 270° and 360°', () => {
      const angles = computePhaseAngles('uv_simple');
      // Blue: u > 0.5, v < 0.5 → dx > 0, dy < 0 → fourth quadrant → 270°–360°
      expect(angles.B).toBeGreaterThan(270);
      expect(angles.B).toBeLessThan(360);
    });

    it('ycbcr709 angles differ from uv_simple angles', () => {
      const uvAngles = computePhaseAngles('uv_simple');
      const y709Angles = computePhaseAngles('ycbcr709');
      // At least some angles should differ (red angle changes due to different scaling)
      let anyDifferent = false;
      for (const key of ['R', 'G', 'B', 'Y', 'C', 'M'] as const) {
        if (Math.abs(uvAngles[key] - y709Angles[key]) > 1) anyDifferent = true;
      }
      expect(anyDifferent).toBe(true);
    });

    it('phase angles match rgbToScopeUV positions', () => {
      const mode: ScopeMode = 'ycbcr709';
      const angles = computePhaseAngles(mode);

      // Verify red angle matches atan2 of rgbToScopeUV output
      const { u, v } = rgbToScopeUV(1, 0, 0, mode);
      const dx = u - 0.5;
      const dy = v - 0.5;
      let expected = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (expected < 0) expected += 360;
      expect(angles.R).toBeCloseTo(expected, 5);
    });

    it('angles are evenly spaced for uv_simple mode (roughly 60° apart for adjacent)', () => {
      const angles = computePhaseAngles('uv_simple');
      // Sort angles ascending
      const sorted = Object.values(angles).sort((a, b) => a - b);
      // Check gaps between adjacent sorted angles
      for (let i = 0; i < sorted.length - 1; i++) {
        const gap = sorted[i + 1] - sorted[i];
        // In uv_simple, gaps should be roughly 60° ± tolerance
        expect(gap).toBeGreaterThan(30);
        expect(gap).toBeLessThan(90);
      }
    });
  });
});
