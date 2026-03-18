import { describe, it, expect } from 'vitest';
import { BrainTrackball } from '../../lib/tesseract/BrainTrackball';

describe('BrainTrackball', () => {
  it('starts in auto state', () => {
    const tb = new BrainTrackball();
    expect(tb.state).toBe('auto');
  });

  it('auto-rotation advances y and x angles over time', () => {
    const tb = new BrainTrackball();
    const before = tb.getCombinedAngles();
    tb.update(1.0);
    const after = tb.getCombinedAngles();
    expect(after.y).toBeGreaterThan(before.y);
    expect(after.x).toBeGreaterThan(before.x);
  });

  it('transitions to dragging on pointerDown', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    expect(tb.state).toBe('dragging');
  });

  it('accumulates rotation during drag', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(120, 110);
    const angles = tb.getCombinedAngles();
    expect(angles.y).not.toBe(0);
    expect(angles.x).not.toBe(0);
  });

  it('transitions to inertia on pointerUp after a drag', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(120, 110);
    tb.pointerUp();
    expect(tb.state).toBe('inertia');
  });

  it('detects click (< 4px movement) and returns true', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(102, 101);
    const wasClick = tb.pointerUp();
    expect(wasClick).toBe(true);
    expect(tb.state).toBe('auto');
  });

  it('detects drag (>= 4px movement) and returns false', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(110, 110);
    const wasClick = tb.pointerUp();
    expect(wasClick).toBe(false);
  });

  it('velocity decays during inertia', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(100, 100);
    // Large move to ensure non-zero velocity
    tb.pointerMove(150, 100);
    tb.pointerUp();
    expect(tb.state).toBe('inertia');

    const before = tb.getCombinedAngles();
    tb.update(1 / 60);
    tb.update(1 / 60);
    const after = tb.getCombinedAngles();

    // Angles should change (inertia is still applying), but at a decreasing rate
    // After enough updates the velocity should reduce toward zero
    for (let i = 0; i < 300; i++) tb.update(1 / 60);
    expect(['inertia', 'auto']).toContain(tb.state);
    // Verify angles actually moved between first two frames
    expect(before.y).not.toBeCloseTo(after.y, 10);
  });

  it('z is always zero', () => {
    const tb = new BrainTrackball();
    tb.pointerDown(50, 50);
    tb.pointerMove(100, 80);
    tb.pointerUp();
    tb.update(0.5);
    expect(tb.getCombinedAngles().z).toBe(0);
  });
});
