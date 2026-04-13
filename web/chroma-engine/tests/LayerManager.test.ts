// web/chroma-engine/tests/LayerManager.test.ts
import { describe, it } from 'vitest';
import { expect } from 'vitest';
import { LayerManager } from '../src/LayerManager';

// Minimal Layer type for tests (matches useEditorState.Layer)
const makeLayer = (id: string) => ({
  id, name: 'Layer', opacity: 100, blendMode: 'normal' as const, visible: true,
});

describe('LayerManager CPU compositing', () => {
  it('mergeStroke alpha-composites straight-alpha scratch onto transparent layer', () => {
    // 1x1 document
    const mgr = new LayerManager(null as any, 1, 1);
    mgr.addLayerCPU(makeLayer('lyr1'));

    // Scratch: a fully opaque red pixel (premultiplied: r=255*1, g=0, b=0, a=255)
    const scratch = new Uint8Array([255, 0, 0, 255]);
    mgr.mergeStroke('lyr1', scratch, false, null as any);

    const pixels = mgr.getCpuPixels('lyr1')!;
    // After un-premultiply: r=255, g=0, b=0, a=255.
    // Compositing onto transparent (a=0): result should be fully red.
    expect(pixels[0]).toBe(255); // R
    expect(pixels[1]).toBe(0);   // G
    expect(pixels[2]).toBe(0);   // B
    expect(pixels[3]).toBe(255); // A
  });

  it('mergeStroke un-premultiplies before compositing (50% opaque red over white)', () => {
    const mgr = new LayerManager(null as any, 1, 1);
    mgr.addLayerCPU(makeLayer('lyr1'));
    // Seed the layer with white (255, 255, 255, 255)
    const initial = new Uint8Array([255, 255, 255, 255]);
    mgr.getCpuPixels('lyr1')!.set(initial);

    // Scratch: premultiplied 50% opaque red => (128, 0, 0, 128)
    const scratch = new Uint8Array([128, 0, 0, 128]);
    mgr.mergeStroke('lyr1', scratch, false, null as any);

    const pixels = mgr.getCpuPixels('lyr1')!;
    // Un-premultiplied src: r=255, g=0, b=0, a=128 (0.5)
    // Alpha-over onto white: r = 255*0.5 + 255*0.5 = 255, g = 0*0.5 + 255*0.5 = 127, b = 127
    expect(pixels[0]).toBeGreaterThan(200); // R stays high
    expect(pixels[1]).toBeGreaterThan(100); // G partially covered
    expect(pixels[1]).toBeLessThan(150);
    expect(pixels[3]).toBe(255); // A remains fully opaque
  });

  it('mergeStroke eraser destination-out: transparent scratch erases layer pixels', () => {
    const mgr = new LayerManager(null as any, 1, 1);
    mgr.addLayerCPU(makeLayer('lyr1'));
    // Layer is solid red
    mgr.getCpuPixels('lyr1')!.set(new Uint8Array([255, 0, 0, 255]));

    // Eraser scratch: fully opaque white (premultiplied: 255, 255, 255, 255)
    const scratch = new Uint8Array([255, 255, 255, 255]);
    mgr.mergeStroke('lyr1', scratch, true /* eraser */, null as any);

    const pixels = mgr.getCpuPixels('lyr1')!;
    // Fully erased: alpha should be 0
    expect(pixels[3]).toBe(0);
  });

  it('serialize returns a copy of cpuPixels', () => {
    const mgr = new LayerManager(null as any, 2, 2);
    mgr.addLayerCPU(makeLayer('lyr1'));
    mgr.getCpuPixels('lyr1')!.fill(42);
    const copy = mgr.serialize('lyr1');
    expect(copy).toBeInstanceOf(Uint8Array);
    expect(copy[0]).toBe(42);
    // Modifying copy doesn't affect internal
    copy[0] = 0;
    expect(mgr.getCpuPixels('lyr1')![0]).toBe(42);
  });
});

describe('LayerManager.setAdjustmentParams', () => {
  it('updates adjustmentParams on an existing adjustment layer', () => {
    const mgr = new LayerManager(null as any, 1, 1);
    mgr.addLayerCPU({
      id: 'adj1', name: 'Hue/Sat', opacity: 100,
      blendMode: 'normal', visible: true,
      layerType: 'adjustment', adjustmentType: 'hue_sat',
      adjustmentParams: { hue: 0, saturation: 0, lightness: 0 },
    });
    mgr.setAdjustmentParams('adj1', { hue: 90, saturation: 20, lightness: 0 });
    const layers = mgr.getLayers();
    expect(layers[0].adjustmentParams).toEqual({ hue: 90, saturation: 20, lightness: 0 });
  });

  it('is a no-op for unknown layer id', () => {
    const mgr = new LayerManager(null as any, 1, 1);
    expect(() => mgr.setAdjustmentParams('nonexistent', {})).not.toThrow();
  });
});

describe('LayerManager adjustment layer setup', () => {
  it('addLayerCPU with layerType adjustment stores adjustmentType and adjustmentParams', () => {
    const mgr = new LayerManager(null as any, 2, 2);
    mgr.addLayerCPU({
      id: 'adj1', name: 'Curves 1', opacity: 100,
      blendMode: 'normal', visible: true,
      layerType: 'adjustment', adjustmentType: 'curves',
      adjustmentParams: { composite: [[0,0],[255,255]], r: [[0,0],[255,255]], g: [[0,0],[255,255]], b: [[0,0],[255,255]] },
    });
    const layers = mgr.getLayers();
    expect(layers[0].layerType).toBe('adjustment');
    expect(layers[0].adjustmentType).toBe('curves');
    expect(layers[0].adjustmentParams).toEqual({
      composite: [[0,0],[255,255]],
      r: [[0,0],[255,255]],
      g: [[0,0],[255,255]],
      b: [[0,0],[255,255]],
    });
  });
});
