// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { CalibrationSolver } from '../../lib/calibration/CalibrationSolver';
import type { DetectedPatch } from '../../lib/calibration/ColorCheckerDetector';
import type { ColorPatch } from '../../lib/calibration/ColorCheckerReference';

function makeMeasured(patches: Array<{ row: number; col: number; r: number; g: number; b: number }>): DetectedPatch[] {
  return patches.map((p) => ({
    row: p.row,
    col: p.col,
    avgR: p.r,
    avgG: p.g,
    avgB: p.b,
    centerX: p.col * 100 + 50,
    centerY: p.row * 100 + 50,
  }));
}

function makeReference(patches: Array<{ row: number; col: number; name: string; l: number; a: number; b: number }>): ColorPatch[] {
  return patches.map((p) => ({
    row: p.row,
    col: p.col,
    name: p.name,
    lab: { l: p.l, a: p.a, b: p.b },
  }));
}

describe('CalibrationSolver', () => {
  const solver = new CalibrationSolver();

  it('returns identity matrix when fewer than 4 patches', () => {
    const measured = makeMeasured([
      { row: 0, col: 0, r: 128, g: 128, b: 128 },
    ]);
    const reference = makeReference([
      { row: 0, col: 0, name: 'A1', l: 50, a: 0, b: 0 },
    ]);
    const result = solver.solve(measured, reference);
    expect(result.correctionMatrix).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(result.avgDeltaE).toBe(Infinity);
  });

  it('returns a 9-element correction matrix', () => {
    const measured = makeMeasured([
      { row: 0, col: 0, r: 200, g: 50, b: 50 },
      { row: 0, col: 1, r: 50, g: 200, b: 50 },
      { row: 0, col: 2, r: 50, g: 50, b: 200 },
      { row: 0, col: 3, r: 128, g: 128, b: 128 },
      { row: 0, col: 4, r: 255, g: 255, b: 255 },
    ]);
    const reference = makeReference([
      { row: 0, col: 0, name: 'Red', l: 42, a: 53, b: 28 },
      { row: 0, col: 1, name: 'Green', l: 72, a: -23, b: 57 },
      { row: 0, col: 2, name: 'Blue', l: 28, a: 14, b: -50 },
      { row: 0, col: 3, name: 'Gray', l: 54, a: 0, b: 0 },
      { row: 0, col: 4, name: 'White', l: 96, a: 0, b: 0 },
    ]);
    const result = solver.solve(measured, reference);
    expect(result.correctionMatrix).toHaveLength(9);
    expect(result.avgDeltaE).toBeLessThan(Infinity);
    expect(result.patchDeltaEs).toHaveLength(5);
  });

  it('reports per-patch deltaE', () => {
    const measured = makeMeasured([
      { row: 0, col: 0, r: 200, g: 50, b: 50 },
      { row: 0, col: 1, r: 50, g: 200, b: 50 },
      { row: 0, col: 2, r: 50, g: 50, b: 200 },
      { row: 0, col: 3, r: 128, g: 128, b: 128 },
    ]);
    const reference = makeReference([
      { row: 0, col: 0, name: 'Red', l: 42, a: 53, b: 28 },
      { row: 0, col: 1, name: 'Green', l: 72, a: -23, b: 57 },
      { row: 0, col: 2, name: 'Blue', l: 28, a: 14, b: -50 },
      { row: 0, col: 3, name: 'Gray', l: 54, a: 0, b: 0 },
    ]);
    const result = solver.solve(measured, reference);
    expect(result.patchDeltaEs).toHaveLength(4);
    for (const patch of result.patchDeltaEs) {
      expect(patch.name).toBeTruthy();
      expect(typeof patch.deltaE).toBe('number');
      expect(patch.deltaE).toBeGreaterThanOrEqual(0);
    }
  });

  it('skips unmatched patches', () => {
    const measured = makeMeasured([
      { row: 0, col: 0, r: 200, g: 50, b: 50 },
      { row: 0, col: 1, r: 50, g: 200, b: 50 },
      { row: 0, col: 2, r: 50, g: 50, b: 200 },
      { row: 0, col: 3, r: 128, g: 128, b: 128 },
    ]);
    const reference = makeReference([
      { row: 0, col: 0, name: 'Red', l: 42, a: 53, b: 28 },
      { row: 0, col: 1, name: 'Green', l: 72, a: -23, b: 57 },
      { row: 0, col: 2, name: 'Blue', l: 28, a: 14, b: -50 },
      { row: 0, col: 3, name: 'Gray', l: 54, a: 0, b: 0 },
      { row: 1, col: 0, name: 'Missing', l: 80, a: 10, b: 10 }, // no matching measured
    ]);
    const result = solver.solve(measured, reference);
    expect(result.patchDeltaEs).toHaveLength(4); // 5th not matched
  });

  it('maxDeltaE is the largest per-patch value', () => {
    const measured = makeMeasured([
      { row: 0, col: 0, r: 200, g: 50, b: 50 },
      { row: 0, col: 1, r: 50, g: 200, b: 50 },
      { row: 0, col: 2, r: 50, g: 50, b: 200 },
      { row: 0, col: 3, r: 128, g: 128, b: 128 },
    ]);
    const reference = makeReference([
      { row: 0, col: 0, name: 'Red', l: 42, a: 53, b: 28 },
      { row: 0, col: 1, name: 'Green', l: 72, a: -23, b: 57 },
      { row: 0, col: 2, name: 'Blue', l: 28, a: 14, b: -50 },
      { row: 0, col: 3, name: 'Gray', l: 54, a: 0, b: 0 },
    ]);
    const result = solver.solve(measured, reference);
    const maxPatch = Math.max(...result.patchDeltaEs.map((p) => p.deltaE));
    expect(result.maxDeltaE).toBeCloseTo(maxPatch, 5);
  });
});
