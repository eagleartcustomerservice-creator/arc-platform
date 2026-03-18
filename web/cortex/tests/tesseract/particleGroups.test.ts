import { describe, it, expect } from 'vitest';
import { SUBSYSTEM_GROUP, GROUP_COLORS } from '../../lib/tesseract/types';

describe('particle group constants', () => {
  it('SUBSYSTEM_GROUP has 16 entries', () => {
    expect(SUBSYSTEM_GROUP).toHaveLength(16);
  });

  it('all group indices are 0–3', () => {
    for (const g of SUBSYSTEM_GROUP) {
      expect(g).toBeGreaterThanOrEqual(0);
      expect(g).toBeLessThanOrEqual(3);
    }
  });

  it('GROUP_COLORS has 4 entries', () => {
    expect(GROUP_COLORS).toHaveLength(4);
  });

  it('each color is a valid RGB triple', () => {
    for (const c of GROUP_COLORS) {
      expect(c).toHaveLength(3);
      for (const v of c) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(255);
      }
    }
  });

  it('maps Memory (0) to Cognitive (0)', () => {
    expect(SUBSYSTEM_GROUP[0]).toBe(0);
  });

  it('maps Tasks (3) to Execution (1)', () => {
    expect(SUBSYSTEM_GROUP[3]).toBe(1);
  });

  it('maps Goals (1) to Strategic (2)', () => {
    expect(SUBSYSTEM_GROUP[1]).toBe(2);
  });

  it('maps Governance (11) to Governance (3)', () => {
    expect(SUBSYSTEM_GROUP[11]).toBe(3);
  });
});

describe('pickGroup — weighted selection', () => {
  function pickGroup(intensities: Float32Array, subsystemGroup: number[]): number {
    let sum = 0;
    const active: number[] = [];
    for (let i = 0; i < 16; i++) {
      if (intensities[i] > 0.2) { active.push(i); sum += intensities[i]; }
    }
    if (active.length === 0) return Math.floor(Math.random() * 4);
    let r = Math.random() * sum;
    for (const idx of active) {
      r -= intensities[idx];
      if (r <= 0) return subsystemGroup[idx];
    }
    return subsystemGroup[active[active.length - 1]];
  }

  it('returns random 0–3 when all intensities are zero', () => {
    const intensities = new Float32Array(16);
    const results = new Set<number>();
    for (let i = 0; i < 100; i++) results.add(pickGroup(intensities, SUBSYSTEM_GROUP));
    expect(results.size).toBeGreaterThanOrEqual(2);
  });

  it('returns random 0–3 when all intensities are below threshold', () => {
    const intensities = new Float32Array(16).fill(0.15);
    const results = new Set<number>();
    for (let i = 0; i < 100; i++) results.add(pickGroup(intensities, SUBSYSTEM_GROUP));
    expect(results.size).toBeGreaterThanOrEqual(2);
  });

  it('heavily favors execution group when only execution subsystems are active', () => {
    const intensities = new Float32Array(16).fill(0);
    intensities[3] = 0.8;
    intensities[2] = 0.6;
    let execCount = 0;
    for (let i = 0; i < 1000; i++) {
      if (pickGroup(intensities, SUBSYSTEM_GROUP) === 1) execCount++;
    }
    expect(execCount).toBeGreaterThan(800);
  });
});
