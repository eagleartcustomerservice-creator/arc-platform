import { describe, it, expect } from 'vitest';
import { TesseractTrackball } from '../../lib/tesseract/TesseractTrackball';

describe('TesseractTrackball', () => {
  it('starts in AUTO_ROTATE state', () => {
    const tb = new TesseractTrackball();
    expect(tb.state).toBe('auto');
  });

  it('transitions to DRAGGING on pointerDown', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    expect(tb.state).toBe('dragging');
  });

  it('accumulates rotation during drag', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(120, 110);
    const angles = tb.getUserAngles();
    expect(angles.xy).not.toBe(0);
    expect(angles.xz).not.toBe(0);
  });

  it('transitions to INERTIA on pointerUp', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(120, 110);
    tb.pointerUp();
    expect(tb.state).toBe('inertia');
  });

  it('detects click (not drag) when movement < 4px', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(102, 101);
    const wasClick = tb.pointerUp();
    expect(wasClick).toBe(true);
  });

  it('detects drag (not click) when movement >= 4px', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(110, 110);
    const wasClick = tb.pointerUp();
    expect(wasClick).toBe(false);
  });

  it('velocity decays during inertia update', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(130, 100);
    tb.pointerUp();
    const v1 = tb.getVelocity();
    tb.update(1 / 60);
    const v2 = tb.getVelocity();
    expect(Math.abs(v2.vx)).toBeLessThan(Math.abs(v1.vx));
  });

  it('transitions to blend_back when velocity below threshold', () => {
    const tb = new TesseractTrackball();
    tb.pointerDown(100, 100);
    tb.pointerMove(101, 100);
    tb.pointerUp();
    for (let i = 0; i < 300; i++) tb.update(1 / 60);
    expect(['blend_back', 'auto']).toContain(tb.state);
  });

  it('auto-rotate advances combined angles over time', () => {
    const tb = new TesseractTrackball();
    const before = tb.getCombinedAngles();
    tb.update(1.0);
    const after = tb.getCombinedAngles();
    // At least one angle should have advanced
    const moved = after.xw !== before.xw || after.yw !== before.yw ||
                  after.xz !== before.xz || after.yz !== before.yz;
    expect(moved).toBe(true);
  });
});
