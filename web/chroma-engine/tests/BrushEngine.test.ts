// web/chroma-engine/tests/BrushEngine.test.ts
import { describe, it, expect } from 'vitest';
import type { BrushDabParams } from '../src/BrushEngine';

// BrushEngine requires a real WebGL2 context (not available in jsdom).
// These tests verify the exported BrushDabParams interface shape only.

describe('BrushDabParams interface', () => {
  it('accepts all required fields', () => {
    const params: BrushDabParams = {
      docX: 100,
      docY: 200,
      radiusPx: 15,
      hardness: 80,
      color: [255, 0, 0, 255],
      flow: 100,
    };
    expect(params.docX).toBe(100);
    expect(params.color).toHaveLength(4);
  });

  it('accepts all optional fields', () => {
    const params: BrushDabParams = {
      docX: 0, docY: 0, radiusPx: 5, hardness: 50,
      color: [0, 0, 0, 255], flow: 80,
      isEraser: false,
      tipAspect: 0.5,
      tipAngle: 45,
      scatter: 3,
      grainTexture: null,
      grainScale: 1.5,
      grainDepth: 0.4,
    };
    expect(params.tipAspect).toBe(0.5);
    expect(params.tipAngle).toBe(45);
    expect(params.grainDepth).toBe(0.4);
  });
});
