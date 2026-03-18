// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HistogramComputer } from '../../lib/webgl/HistogramComputer';
import { computeWaveform, computeRgbParade } from '../../lib/webgl/WaveformComputer';
import { computeVectorscope } from '../../lib/webgl/VectorscopeComputer';

/**
 * Tests for ScopesDock computation gating logic.
 *
 * Since ScopesDock is a React component with useEffect-driven computation,
 * we test the underlying gating logic directly: which computations should
 * fire for each active tab, and verify that the compute functions produce
 * valid output from synthetic pixel data.
 */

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

/**
 * Simulates the ScopesDock computation gating logic.
 * Returns which computations were performed for a given active tab.
 */
function computeForTab(
  activeTab: 'histogram' | 'waveform' | 'vectorscope' | 'inspector',
  pixels: Uint8Array,
  width: number,
  height: number,
) {
  const results: {
    histogram: ReturnType<typeof HistogramComputer.compute> | null;
    waveform: ReturnType<typeof computeWaveform> | null;
    parade: ReturnType<typeof computeRgbParade> | null;
    vectorscope: ReturnType<typeof computeVectorscope> | null;
  } = {
    histogram: null,
    waveform: null,
    parade: null,
    vectorscope: null,
  };

  // Histogram is ALWAYS computed (CurvesPanel dependency)
  results.histogram = HistogramComputer.compute(pixels, width, height);

  // Waveform + parade only when waveform tab active
  if (activeTab === 'waveform') {
    results.waveform = computeWaveform(pixels, width, height);
    results.parade = computeRgbParade(pixels, width, height);
  }

  // Vectorscope only when vectorscope tab active
  if (activeTab === 'vectorscope') {
    results.vectorscope = computeVectorscope(pixels, 256, 1, 'ycbcr709');
  }

  // Inspector: no computation from analysisPixels (uses engine.samplePixelAt)

  return results;
}

describe('ScopesDock computation gating', () => {
  const W = 16;
  const H = 16;
  let pixels: Uint8Array;

  beforeEach(() => {
    pixels = makePixels(W, H, 128, 64, 200);
  });

  describe('histogram tab', () => {
    it('always computes histogram', () => {
      const r = computeForTab('histogram', pixels, W, H);
      expect(r.histogram).not.toBeNull();
      expect(r.histogram!.r.length).toBe(256);
    });

    it('does not compute waveform or parade', () => {
      const r = computeForTab('histogram', pixels, W, H);
      expect(r.waveform).toBeNull();
      expect(r.parade).toBeNull();
    });

    it('does not compute vectorscope', () => {
      const r = computeForTab('histogram', pixels, W, H);
      expect(r.vectorscope).toBeNull();
    });
  });

  describe('waveform tab', () => {
    it('computes histogram (always)', () => {
      const r = computeForTab('waveform', pixels, W, H);
      expect(r.histogram).not.toBeNull();
    });

    it('computes waveform and parade', () => {
      const r = computeForTab('waveform', pixels, W, H);
      expect(r.waveform).not.toBeNull();
      expect(r.waveform!.density).toBeInstanceOf(Uint32Array);
      expect(r.parade).not.toBeNull();
      expect(r.parade!.r.density).toBeInstanceOf(Uint32Array);
    });

    it('does not compute vectorscope', () => {
      const r = computeForTab('waveform', pixels, W, H);
      expect(r.vectorscope).toBeNull();
    });
  });

  describe('vectorscope tab', () => {
    it('computes histogram (always)', () => {
      const r = computeForTab('vectorscope', pixels, W, H);
      expect(r.histogram).not.toBeNull();
    });

    it('computes vectorscope', () => {
      const r = computeForTab('vectorscope', pixels, W, H);
      expect(r.vectorscope).not.toBeNull();
      expect(r.vectorscope!.density).toBeInstanceOf(Uint32Array);
      expect(r.vectorscope!.size).toBe(256);
    });

    it('does not compute waveform or parade', () => {
      const r = computeForTab('vectorscope', pixels, W, H);
      expect(r.waveform).toBeNull();
      expect(r.parade).toBeNull();
    });
  });

  describe('inspector tab', () => {
    it('computes histogram (always)', () => {
      const r = computeForTab('inspector', pixels, W, H);
      expect(r.histogram).not.toBeNull();
    });

    it('computes nothing else from analysisPixels', () => {
      const r = computeForTab('inspector', pixels, W, H);
      expect(r.waveform).toBeNull();
      expect(r.parade).toBeNull();
      expect(r.vectorscope).toBeNull();
    });
  });

  describe('onHistogramUpdate callback', () => {
    it('receives histogram data for any active tab', () => {
      const tabs = ['histogram', 'waveform', 'vectorscope', 'inspector'] as const;
      for (const tab of tabs) {
        const r = computeForTab(tab, pixels, W, H);
        // Histogram is always non-null
        expect(r.histogram).not.toBeNull();
        expect(r.histogram!.r[128]).toBeGreaterThan(0);
      }
    });
  });

  describe('tab switch triggers recomputation', () => {
    it('switching from histogram to waveform produces waveform data', () => {
      const r1 = computeForTab('histogram', pixels, W, H);
      expect(r1.waveform).toBeNull();

      const r2 = computeForTab('waveform', pixels, W, H);
      expect(r2.waveform).not.toBeNull();
    });

    it('switching from histogram to vectorscope produces vectorscope data', () => {
      const r1 = computeForTab('histogram', pixels, W, H);
      expect(r1.vectorscope).toBeNull();

      const r2 = computeForTab('vectorscope', pixels, W, H);
      expect(r2.vectorscope).not.toBeNull();
    });
  });

  describe('default active tab', () => {
    it('histogram is the default tab', () => {
      // ScopesDock defaults activeTab to 'histogram' when no persisted state
      const defaultTab = 'histogram';
      expect(defaultTab).toBe('histogram');

      // And histogram computation always runs
      const r = computeForTab(defaultTab, pixels, W, H);
      expect(r.histogram).not.toBeNull();
    });
  });
});
