// web/chroma-engine/tests/ColorManager.test.ts
import { describe, it } from 'vitest';
import { expect } from 'vitest';
import { ColorManager } from '../src/ColorManager';

describe('ColorManager', () => {
  it('cmykToRgb converts black (100K) to rgb(0,0,0)', () => {
    const mgr = new ColorManager();
    const rgb = mgr.cmykToRgb({ c: 0, m: 0, y: 0, k: 100 });
    expect(rgb).toEqual({ r: 0, g: 0, b: 0 });
  });

  it('cmykToRgb converts white (0,0,0,0) to rgb(255,255,255)', () => {
    const mgr = new ColorManager();
    expect(mgr.cmykToRgb({ c: 0, m: 0, y: 0, k: 0 })).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('cmykToRgb converts pure cyan (100,0,0,0)', () => {
    const mgr = new ColorManager();
    const rgb = mgr.cmykToRgb({ c: 100, m: 0, y: 0, k: 0 });
    expect(rgb.r).toBe(0);
    expect(rgb.g).toBe(255);
    expect(rgb.b).toBe(255);
  });

  it('rgbToCmyk round-trips cyan approximately', () => {
    const mgr = new ColorManager();
    const cmyk = mgr.rgbToCmyk({ r: 0, g: 255, b: 255 });
    expect(cmyk.c).toBeGreaterThan(90);
    expect(cmyk.m).toBe(0);
    expect(cmyk.y).toBe(0);
    expect(cmyk.k).toBe(0);
  });

  it('rgbToCmyk converts black rgb(0,0,0) to 100K', () => {
    const mgr = new ColorManager();
    const cmyk = mgr.rgbToCmyk({ r: 0, g: 0, b: 0 });
    expect(cmyk.k).toBe(100);
  });

  it('getProfile returns default sRGB', () => {
    const mgr = new ColorManager();
    expect(mgr.getProfile()).toBe('sRGB');
  });

  it('setProfile updates profile and iccPath', () => {
    const mgr = new ColorManager();
    mgr.setProfile('AdobeRGB', '/icc/adobe.icc');
    expect(mgr.getProfile()).toBe('AdobeRGB');
    expect(mgr.getIccPath()).toBe('/icc/adobe.icc');
  });
});
