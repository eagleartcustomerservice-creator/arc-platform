import { describe, it, expect } from 'vitest';
import {
  applySelectionMask,
  fillSelectionPixels,
  extractRegionPixels,
  blendRegionInto,
} from '../components/CmaCanvas';
import type { ClipboardData } from '../hooks/useEditorState';

// 4×4 canvas, all pixels white fully opaque
function makeWhite4x4(): Uint8Array {
  const px = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < px.length; i += 4) {
    px[i] = 255; px[i + 1] = 255; px[i + 2] = 255; px[i + 3] = 255;
  }
  return px;
}

describe('applySelectionMask', () => {
  it('rect: pixels inside unchanged, outside alpha=0', () => {
    const px = makeWhite4x4();
    // rect covers top-left 2×2
    applySelectionMask(px, { kind: 'rect', x: 0, y: 0, w: 2, h: 2 }, 4, 4);
    // (0,0) inside → alpha 255
    expect(px[3]).toBe(255);
    // (2,0) outside → alpha 0
    expect(px[(0 * 4 + 2) * 4 + 3]).toBe(0);
    // (0,2) outside → alpha 0
    expect(px[(2 * 4 + 0) * 4 + 3]).toBe(0);
  });

  it('polygon: pixels inside unchanged, outside alpha=0', () => {
    const px = makeWhite4x4();
    // triangle covering the top-left corner
    applySelectionMask(px, {
      kind: 'polygon',
      points: [[0, 0], [3, 0], [0, 3]],
    }, 4, 4);
    // (0,0) is on the edge/inside
    expect(px[3]).toBe(255);
    // (3,3) is outside the triangle
    expect(px[(3 * 4 + 3) * 4 + 3]).toBe(0);
  });

  it('inverted rect: inside alpha=0, outside unchanged', () => {
    const px = makeWhite4x4();
    applySelectionMask(px, { kind: 'rect', x: 0, y: 0, w: 2, h: 2, inverted: true }, 4, 4);
    // (0,0) is inside the rect — inverted → alpha 0
    expect(px[3]).toBe(0);
    // (3,3) is outside the rect — inverted → unchanged alpha 255
    expect(px[(3 * 4 + 3) * 4 + 3]).toBe(255);
  });

  it('null selection: no change', () => {
    const px = makeWhite4x4();
    applySelectionMask(px, null, 4, 4);
    expect(px[3]).toBe(255);
  });
});

describe('fillSelectionPixels', () => {
  it('fills inside rect with (r,g,b,a), outside unchanged', () => {
    const px = makeWhite4x4();
    fillSelectionPixels(px, { kind: 'rect', x: 0, y: 0, w: 2, h: 2 }, 255, 0, 0, 200, 4, 4);
    // (0,0) inside → red
    expect(px[0]).toBe(255);
    expect(px[1]).toBe(0);
    expect(px[2]).toBe(0);
    expect(px[3]).toBe(200);
    // (3,3) outside → still white
    const i = (3 * 4 + 3) * 4;
    expect(px[i]).toBe(255);
    expect(px[i + 1]).toBe(255);
    expect(px[i + 3]).toBe(255);
  });
});

describe('extractRegionPixels', () => {
  it('returns bounding box dimensions and origin', () => {
    const px = makeWhite4x4();
    const clip = extractRegionPixels(px, { kind: 'rect', x: 1, y: 1, w: 2, h: 2 }, 4, 4);
    expect(clip.w).toBe(2);
    expect(clip.h).toBe(2);
    expect(clip.originX).toBe(1);
    expect(clip.originY).toBe(1);
  });

  it('extracts correct pixel values from inside rect', () => {
    const px = new Uint8Array(4 * 4 * 4);
    // Set (1,1) to red
    const i = (1 * 4 + 1) * 4;
    px[i] = 200; px[i + 1] = 50; px[i + 2] = 10; px[i + 3] = 255;
    const clip = extractRegionPixels(px, { kind: 'rect', x: 1, y: 1, w: 2, h: 2 }, 4, 4);
    // (1,1) maps to clip (0,0)
    expect(clip.pixels[0]).toBe(200);
    expect(clip.pixels[1]).toBe(50);
    expect(clip.pixels[2]).toBe(10);
    expect(clip.pixels[3]).toBe(255);
  });

  it('polygon: pixels outside polygon in bounding box have alpha=0', () => {
    const px = makeWhite4x4();
    // Right-angle triangle from (0,0)→(2,0)→(0,2)
    const clip = extractRegionPixels(px, {
      kind: 'polygon',
      points: [[0, 0], [2, 0], [0, 2]],
    }, 4, 4);
    // clip is 3×3 bounding box (0..2, 0..2)
    // (2,2) in clip coords maps to doc (2,2) which is outside the triangle → alpha 0
    const idx = (2 * clip.w + 2) * 4 + 3;
    expect(clip.pixels[idx]).toBe(0);
  });
});

describe('blendRegionInto', () => {
  it('composites opaque clip onto transparent dst', () => {
    const dst = new Uint8Array(4 * 4 * 4); // all transparent
    const clip: ClipboardData = {
      pixels: new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255]), // 2 pixels: red, green
      w: 2, h: 1, originX: 1, originY: 1,
    };
    blendRegionInto(dst, clip, 4, 4);
    const i1 = (1 * 4 + 1) * 4;
    expect(dst[i1]).toBe(255);     // red
    expect(dst[i1 + 3]).toBe(255); // fully opaque
    const i2 = (1 * 4 + 2) * 4;
    expect(dst[i2 + 1]).toBe(255); // green channel
  });

  it('clips at canvas bounds (no out-of-bounds write)', () => {
    const dst = new Uint8Array(2 * 2 * 4); // 2×2 canvas
    const clip: ClipboardData = {
      pixels: new Uint8Array(4 * 4 * 4).fill(255),
      w: 4, h: 4, originX: -1, originY: -1, // extends outside bounds
    };
    // Should not throw
    expect(() => blendRegionInto(dst, clip, 2, 2)).not.toThrow();
  });

  it('transparent clip pixel does not overwrite dst', () => {
    const dst = makeWhite4x4();
    const clip: ClipboardData = {
      pixels: new Uint8Array([255, 0, 0, 0]), // red but alpha=0
      w: 1, h: 1, originX: 0, originY: 0,
    };
    blendRegionInto(dst, clip, 4, 4);
    expect(dst[0]).toBe(255); // still white
    expect(dst[3]).toBe(255);
  });
});
