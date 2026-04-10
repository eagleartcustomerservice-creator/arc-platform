// web/chroma-engine/tests/VectorRenderer.test.ts
import { describe, it, beforeEach } from 'vitest';
import { expect } from 'vitest';
import { VectorRenderer, type VectorObject } from '../src/VectorRenderer';

// jsdom provides a Canvas2D stub — VectorRenderer must not throw on construction
describe('VectorRenderer', () => {
  let renderer: VectorRenderer;

  beforeEach(() => {
    renderer = new VectorRenderer(800, 600);
  });

  it('constructs without throwing', () => {
    expect(renderer).toBeTruthy();
  });

  it('getOverlayCanvas returns a canvas element', () => {
    const canvas = renderer.getOverlayCanvas();
    expect(canvas).toBeInstanceOf(HTMLCanvasElement);
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
  });

  it('resize updates overlay canvas dimensions', () => {
    renderer.resize(1920, 1080);
    const canvas = renderer.getOverlayCanvas();
    expect(canvas.width).toBe(1920);
    expect(canvas.height).toBe(1080);
  });

  it('renderObjects does not throw with an empty array', () => {
    expect(() => renderer.renderObjects([])).not.toThrow();
  });

  it('renderObjects does not throw with a rect object', () => {
    const obj: VectorObject = {
      id: 'r1', type: 'rect',
      x: 10, y: 10, width: 100, height: 50,
      rotation: 0, fill: '#ff0000', stroke: null,
      strokeWidth: 0, opacity: 1, props: {},
    };
    expect(() => renderer.renderObjects([obj])).not.toThrow();
  });

  it('renderObjects does not throw with an ellipse object', () => {
    const obj: VectorObject = {
      id: 'e1', type: 'ellipse',
      x: 50, y: 50, width: 80, height: 60,
      rotation: 0, fill: '#0000ff', stroke: '#000',
      strokeWidth: 2, opacity: 0.8, props: {},
    };
    expect(() => renderer.renderObjects([obj])).not.toThrow();
  });

  it('hitTest returns null when no objects', () => {
    expect(renderer.hitTest([], 10, 10)).toBeNull();
  });

  it('hitTest returns object at point (AABB)', () => {
    const obj: VectorObject = {
      id: 'r1', type: 'rect',
      x: 0, y: 0, width: 100, height: 100,
      rotation: 0, fill: '#f00', stroke: null,
      strokeWidth: 0, opacity: 1, props: {},
    };
    expect(renderer.hitTest([obj], 50, 50)).toBe(obj);
    expect(renderer.hitTest([obj], 150, 50)).toBeNull();
  });

  it('hitTest returns topmost (last) object when overlapping', () => {
    const a: VectorObject = { id: 'a', type: 'rect', x: 0, y: 0, width: 100, height: 100, rotation: 0, fill: '#f00', stroke: null, strokeWidth: 0, opacity: 1, props: {} };
    const b: VectorObject = { id: 'b', type: 'rect', x: 0, y: 0, width: 50, height: 50, rotation: 0, fill: '#00f', stroke: null, strokeWidth: 0, opacity: 1, props: {} };
    expect(renderer.hitTest([a, b], 25, 25)).toBe(b);
  });
});
