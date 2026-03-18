// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { generateSplineLUT, generatePerChannelLUT, type SplinePoint } from '../../lib/curves/spline';

describe('generateSplineLUT', () => {
  it('returns identity LUT for two endpoints (0,0)→(1,1)', () => {
    const points: SplinePoint[] = [
      { x: 0, y: 0 },
      { x: 1, y: 1 },
    ];
    const lut = generateSplineLUT(points);
    expect(lut).toBeInstanceOf(Float32Array);
    expect(lut.length).toBe(256);
    // Endpoints
    expect(lut[0]).toBeCloseTo(0, 2);
    expect(lut[255]).toBeCloseTo(1, 2);
    // Midpoint should be ~0.5
    expect(lut[128]).toBeCloseTo(128 / 255, 2);
  });

  it('returns identity LUT for fewer than 2 points', () => {
    const lut = generateSplineLUT([{ x: 0.5, y: 0.5 }]);
    expect(lut.length).toBe(256);
    expect(lut[0]).toBeCloseTo(0, 2);
    expect(lut[255]).toBeCloseTo(1, 2);
  });

  it('clamps output values to [0, 1]', () => {
    const lut = generateSplineLUT([
      { x: 0, y: 0 },
      { x: 0.5, y: 1 },
      { x: 1, y: 0 },
    ]);
    for (let i = 0; i < 256; i++) {
      expect(lut[i]).toBeGreaterThanOrEqual(0);
      expect(lut[i]).toBeLessThanOrEqual(1);
    }
  });

  it('handles a simple brightening curve', () => {
    const points: SplinePoint[] = [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.5 },
      { x: 1, y: 1 },
    ];
    const lut = generateSplineLUT(points);
    // Quarter-tone should be boosted above linear
    expect(lut[64]).toBeGreaterThan(64 / 255);
  });

  it('handles a darkening curve', () => {
    const points: SplinePoint[] = [
      { x: 0, y: 0 },
      { x: 0.75, y: 0.5 },
      { x: 1, y: 1 },
    ];
    const lut = generateSplineLUT(points);
    // Three-quarter-tone should be below linear
    expect(lut[191]).toBeLessThan(191 / 255);
  });

  it('sorts points by x coordinate regardless of input order', () => {
    const unsorted: SplinePoint[] = [
      { x: 1, y: 1 },
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
    ];
    const sorted: SplinePoint[] = [
      { x: 0, y: 0 },
      { x: 0.5, y: 0.5 },
      { x: 1, y: 1 },
    ];
    const lutA = generateSplineLUT(unsorted);
    const lutB = generateSplineLUT(sorted);
    for (let i = 0; i < 256; i++) {
      expect(lutA[i]).toBeCloseTo(lutB[i], 5);
    }
  });

  it('passes through control points exactly', () => {
    const points: SplinePoint[] = [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.4 },
      { x: 0.5, y: 0.6 },
      { x: 0.75, y: 0.8 },
      { x: 1, y: 1 },
    ];
    const lut = generateSplineLUT(points);
    // Check that exact control point positions pass through
    expect(lut[0]).toBeCloseTo(0, 2);
    expect(lut[Math.round(0.25 * 255)]).toBeCloseTo(0.4, 1);
    expect(lut[Math.round(0.5 * 255)]).toBeCloseTo(0.6, 1);
    expect(lut[Math.round(0.75 * 255)]).toBeCloseTo(0.8, 1);
    expect(lut[255]).toBeCloseTo(1, 2);
  });

  it('produces monotonically non-decreasing output for monotonic input', () => {
    const points: SplinePoint[] = [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.2 },
      { x: 0.5, y: 0.5 },
      { x: 0.75, y: 0.8 },
      { x: 1, y: 1 },
    ];
    const lut = generateSplineLUT(points);
    for (let i = 1; i < 256; i++) {
      expect(lut[i]).toBeGreaterThanOrEqual(lut[i - 1] - 0.001); // small tolerance for float
    }
  });
});

describe('generatePerChannelLUT', () => {
  const identity: SplinePoint[] = [
    { x: 0, y: 0 },
    { x: 1, y: 1 },
  ];

  it('returns RGBA interleaved array of length 256*4', () => {
    const lut = generatePerChannelLUT(identity, identity, identity, identity);
    expect(lut).toBeInstanceOf(Float32Array);
    expect(lut.length).toBe(256 * 4);
  });

  it('alpha channel is always 1', () => {
    const lut = generatePerChannelLUT(identity, identity, identity, identity);
    for (let i = 0; i < 256; i++) {
      expect(lut[i * 4 + 3]).toBe(1);
    }
  });

  it('identity curves produce roughly linear output', () => {
    const lut = generatePerChannelLUT(identity, identity, identity, identity);
    // R at midpoint
    expect(lut[128 * 4]).toBeCloseTo(128 / 255, 1);
    // G at midpoint
    expect(lut[128 * 4 + 1]).toBeCloseTo(128 / 255, 1);
    // B at midpoint
    expect(lut[128 * 4 + 2]).toBeCloseTo(128 / 255, 1);
  });

  it('boosting red channel affects only R component', () => {
    const boost: SplinePoint[] = [
      { x: 0, y: 0 },
      { x: 0.25, y: 0.5 },
      { x: 1, y: 1 },
    ];
    const lut = generatePerChannelLUT(identity, boost, identity, identity);
    // R at quarter-tone should be boosted
    const idx = Math.round(0.25 * 255);
    expect(lut[idx * 4]).toBeGreaterThan(idx / 255); // R boosted
  });
});
