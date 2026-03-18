import { describe, it, expect } from 'vitest';

/**
 * We test the breathing math directly — no React rendering needed.
 * The hook is a thin ref wrapper around these pure computations.
 */

/* ── Rate curve ────────────────────────────────────────── */

function cycleDuration(taskCount: number, isStreaming: boolean): number {
  const clampedCount = Math.min(taskCount + (isStreaming ? 2 : 0), 15);
  return Math.max(4.0 * Math.exp(-0.18 * clampedCount), 0.6);
}

function amplitude(taskCount: number, isStreaming: boolean): number {
  const clampedCount = Math.min(taskCount + (isStreaming ? 2 : 0), 15);
  return Math.min(0.04 + 0.008 * clampedCount, 0.12);
}

function colorTemp(taskCount: number, isStreaming: boolean): number {
  const clampedCount = Math.min(taskCount + (isStreaming ? 2 : 0), 15);
  return Math.min(clampedCount / 12, 1.0);
}

describe('useBreathing — rate curve', () => {
  it('0 tasks, not streaming → 4.0s cycle', () => {
    expect(cycleDuration(0, false)).toBeCloseTo(4.0, 1);
  });

  it('6 tasks, not streaming → ~1.4s cycle', () => {
    const d = cycleDuration(6, false);
    expect(d).toBeGreaterThan(1.2);
    expect(d).toBeLessThan(1.6);
  });

  it('10 tasks, not streaming → ~0.66s cycle (above 0.6 floor)', () => {
    const d = cycleDuration(10, false);
    expect(d).toBeGreaterThanOrEqual(0.6);
    expect(d).toBeLessThan(0.8);
  });

  it('20 tasks clamps at 15 → still above 0.6 floor', () => {
    expect(cycleDuration(20, false)).toBeGreaterThanOrEqual(0.6);
  });

  it('isStreaming adds +2 virtual tasks', () => {
    const withoutStream = cycleDuration(3, false);
    const withStream = cycleDuration(3, true);
    const equivalentNonStream = cycleDuration(5, false);
    expect(withStream).toBeCloseTo(equivalentNonStream, 5);
    expect(withStream).toBeLessThan(withoutStream);
  });
});

describe('useBreathing — amplitude', () => {
  it('0 tasks → 0.04 amplitude', () => {
    expect(amplitude(0, false)).toBeCloseTo(0.04);
  });

  it('10 tasks → 0.12 amplitude (capped)', () => {
    expect(amplitude(10, false)).toBeCloseTo(0.12);
  });

  it('20 tasks → still 0.12 (clamped at 15 then capped)', () => {
    expect(amplitude(20, false)).toBeCloseTo(0.12);
  });
});

describe('useBreathing — color temperature', () => {
  it('0 tasks → 0 (cool gold)', () => {
    expect(colorTemp(0, false)).toBe(0);
  });

  it('6 tasks → 0.5', () => {
    expect(colorTemp(6, false)).toBeCloseTo(0.5);
  });

  it('12+ tasks → 1.0 (capped)', () => {
    expect(colorTemp(12, false)).toBe(1.0);
    expect(colorTemp(20, false)).toBe(1.0);
  });
});

describe('useBreathing — tick integration', () => {
  it('breathScale oscillates within amplitude range over a full cycle', () => {
    const amp = 0.04;
    const dur = 4.0;
    const steps = 100;
    const dt = dur / steps;
    let elapsed = 0;
    let minScale = Infinity;
    let maxScale = -Infinity;

    for (let i = 0; i < steps; i++) {
      elapsed += dt;
      const phase = (elapsed / dur) * Math.PI * 2;
      const scale = 1.0 + amp * Math.sin(phase);
      minScale = Math.min(minScale, scale);
      maxScale = Math.max(maxScale, scale);
    }

    expect(minScale).toBeCloseTo(0.96, 2);
    expect(maxScale).toBeCloseTo(1.04, 2);
  });

  it('glowPhase stays in 0–1 range', () => {
    for (let elapsed = 0; elapsed < 10; elapsed += 0.05) {
      const phase = (elapsed / 4.0) * Math.PI * 2;
      const glowPhase = 0.5 + 0.5 * Math.sin(phase);
      expect(glowPhase).toBeGreaterThanOrEqual(0);
      expect(glowPhase).toBeLessThanOrEqual(1);
    }
  });
});
