// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { computeWaveform, computeRgbParade } from '../../lib/webgl/WaveformComputer';

function makePixels(width: number, height: number, r: number, g: number, b: number): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  return data;
}

describe('WaveformComputer', () => {
  describe('computeWaveform', () => {
    it('returns density buffer of correct size', () => {
      const pixels = makePixels(8, 4, 128, 128, 128);
      const wf = computeWaveform(pixels, 8, 4);
      expect(wf.density.length).toBe(8 * 256);
      expect(wf.width).toBe(8);
    });

    it('places uniform gray at correct luma row', () => {
      const pixels = makePixels(4, 4, 128, 128, 128);
      const wf = computeWaveform(pixels, 4, 4);
      // luma ~128: BT.601 = round(0.30*128 + 0.59*128 + 0.11*128) = 128
      const row = 255 - 128;
      // All 4 columns should have density=4 (4 rows of pixels) at row 127
      for (let x = 0; x < 4; x++) {
        expect(wf.density[row * 4 + x]).toBe(4);
      }
      expect(wf.max).toBe(4);
    });

    it('maps white pixels to top (row 0)', () => {
      const pixels = makePixels(2, 2, 255, 255, 255);
      const wf = computeWaveform(pixels, 2, 2);
      // luma=255, row=0
      expect(wf.density[0 * 2 + 0]).toBe(2);
      expect(wf.density[0 * 2 + 1]).toBe(2);
    });

    it('maps black pixels to bottom (row 255)', () => {
      const pixels = makePixels(2, 2, 0, 0, 0);
      const wf = computeWaveform(pixels, 2, 2);
      // luma=0, row=255
      expect(wf.density[255 * 2 + 0]).toBe(2);
      expect(wf.density[255 * 2 + 1]).toBe(2);
    });

    it('returns max=0 for empty pixel buffer', () => {
      const pixels = new Uint8Array(0);
      const wf = computeWaveform(pixels, 0, 0);
      expect(wf.max).toBe(0);
    });

    it('total density equals total pixels', () => {
      const w = 4, h = 4;
      const pixels = makePixels(w, h, 100, 50, 200);
      const wf = computeWaveform(pixels, w, h);
      let total = 0;
      for (let i = 0; i < wf.density.length; i++) total += wf.density[i];
      expect(total).toBe(w * h);
    });

    it('handles mixed columns correctly', () => {
      // 2x1 image: pixel(0,0)=white, pixel(1,0)=black
      const pixels = new Uint8Array(8);
      pixels[0] = 255; pixels[1] = 255; pixels[2] = 255; pixels[3] = 255;
      pixels[4] = 0; pixels[5] = 0; pixels[6] = 0; pixels[7] = 255;

      const wf = computeWaveform(pixels, 2, 1);
      // col 0 → luma 255 → row 0
      expect(wf.density[0 * 2 + 0]).toBe(1);
      // col 1 → luma 0 → row 255
      expect(wf.density[255 * 2 + 1]).toBe(1);
      expect(wf.max).toBe(1);
    });

    it('uses BT.601 luma weights', () => {
      // Pure red: luma = round(0.30*255) = 77
      const redPixels = makePixels(1, 1, 255, 0, 0);
      const wf = computeWaveform(redPixels, 1, 1);
      const expectedLuma = Math.round(0.30 * 255);
      const row = 255 - expectedLuma;
      expect(wf.density[row * 1 + 0]).toBe(1);
    });

    it('max tracks highest density column-row', () => {
      // All same pixel → all land in same row for each column
      const pixels = makePixels(4, 8, 50, 50, 50);
      const wf = computeWaveform(pixels, 4, 8);
      // Each column has 8 pixels, all same luma → density=8
      expect(wf.max).toBe(8);
    });
  });

  describe('computeRgbParade', () => {
    it('returns three channel waveforms with correct width', () => {
      const pixels = makePixels(4, 4, 128, 64, 200);
      const parade = computeRgbParade(pixels, 4, 4);
      expect(parade.r.width).toBe(4);
      expect(parade.g.width).toBe(4);
      expect(parade.b.width).toBe(4);
      expect(parade.r.density.length).toBe(4 * 256);
    });

    it('places channel values at correct rows', () => {
      const pixels = makePixels(2, 2, 100, 150, 200);
      const parade = computeRgbParade(pixels, 2, 2);
      // R=100 → row 155, G=150 → row 105, B=200 → row 55
      expect(parade.r.density[155 * 2 + 0]).toBe(2);
      expect(parade.g.density[105 * 2 + 0]).toBe(2);
      expect(parade.b.density[55 * 2 + 0]).toBe(2);
    });

    it('pure red only affects R channel at non-zero row', () => {
      const pixels = makePixels(1, 1, 255, 0, 0);
      const parade = computeRgbParade(pixels, 1, 1);
      // R=255 → row 0, G=0 → row 255, B=0 → row 255
      expect(parade.r.density[0]).toBe(1);
      expect(parade.g.density[255]).toBe(1);
      expect(parade.b.density[255]).toBe(1);
    });

    it('white maps all channels to row 0', () => {
      const pixels = makePixels(1, 1, 255, 255, 255);
      const parade = computeRgbParade(pixels, 1, 1);
      expect(parade.r.density[0]).toBe(1);
      expect(parade.g.density[0]).toBe(1);
      expect(parade.b.density[0]).toBe(1);
    });

    it('black maps all channels to row 255', () => {
      const pixels = makePixels(1, 1, 0, 0, 0);
      const parade = computeRgbParade(pixels, 1, 1);
      expect(parade.r.density[255]).toBe(1);
      expect(parade.g.density[255]).toBe(1);
      expect(parade.b.density[255]).toBe(1);
    });

    it('total density per channel equals pixel count', () => {
      const w = 4, h = 3;
      const pixels = makePixels(w, h, 80, 160, 240);
      const parade = computeRgbParade(pixels, w, h);
      for (const ch of [parade.r, parade.g, parade.b]) {
        let total = 0;
        for (let i = 0; i < ch.density.length; i++) total += ch.density[i];
        expect(total).toBe(w * h);
      }
    });

    it('max is independent per channel', () => {
      // 1x2: pixel(0,0)=red, pixel(0,1)=red → R col has 2 hits, G/B have 2 at row 255
      const pixels = new Uint8Array(8);
      pixels[0] = 255; pixels[1] = 0; pixels[2] = 0; pixels[3] = 255;
      pixels[4] = 255; pixels[5] = 0; pixels[6] = 0; pixels[7] = 255;

      const parade = computeRgbParade(pixels, 1, 2);
      expect(parade.r.max).toBe(2); // row 0, col 0
      expect(parade.g.max).toBe(2); // row 255, col 0
      expect(parade.b.max).toBe(2); // row 255, col 0
    });

    it('empty buffer returns max=0 for all channels', () => {
      const pixels = new Uint8Array(0);
      const parade = computeRgbParade(pixels, 0, 0);
      expect(parade.r.max).toBe(0);
      expect(parade.g.max).toBe(0);
      expect(parade.b.max).toBe(0);
    });
  });
});
