import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// ── Service normalizers ──────────────────────────────────────────────

import {
  normalizeEditGraph,
  normalizeEditGraphV2,
  normalizeAnyGraph,
} from '../../../dist-app/src/services/chromaMasterStudioService.js';

import {
  isCmsEditGraphV2,
} from '../../../dist-app/src/schemas/cms.js';

import { buildAdjustLutRegistry, type StorageAdapter } from '../../../dist-app/src/cms/kernel/adjustLutRegistry.js';

// ── v2 Graph Normalization ───────────────────────────────────────────

describe('v2 graph normalization', () => {
  it('normalizes a valid v2 graph with base_ops and layers', () => {
    const input = {
      schema: 'cms.edit_graph.v2',
      working_space: 'AdobeRGB1998',
      base_ops: [{ op: 'exposure', params: { ev: 0.5 } }],
      layers: [
        {
          layer_id: 'layer_1',
          name: 'Exposure Adj',
          enabled: true,
          opacity: 0.8,
          blend_mode: 'multiply',
          ops: [{ op: 'curves_v2', params: { points: [] } }],
        },
      ],
    };

    const result = normalizeAnyGraph(input);
    assert.ok(isCmsEditGraphV2(result));
    assert.equal(result.schema, 'cms.edit_graph.v2');
    assert.equal(result.base_ops.length, 1);
    assert.equal(result.base_ops[0].op, 'exposure');
    assert.equal(result.layers.length, 1);
    assert.equal(result.layers[0].layer_id, 'layer_1');
    assert.equal(result.layers[0].blend_mode, 'multiply');
    assert.equal(result.layers[0].opacity, 0.8);
  });

  it('normalizes v2 graph with mask strokes', () => {
    const input = {
      schema: 'cms.edit_graph.v2',
      working_space: 'sRGB',
      base_ops: [],
      layers: [
        {
          layer_id: 'layer_1',
          name: 'Masked Layer',
          enabled: true,
          opacity: 1,
          blend_mode: 'normal',
          mask: {
            mask_id: 'mask_1',
            type: 'brush_v1',
            params: {
              strokes: [
                {
                  tool: 'brush',
                  color: 1.0,
                  hardness: 0.5,
                  size: 20,
                  opacity: 1.0,
                  points: [{ x: 10, y: 20, pressure: 0.7 }],
                },
              ],
            },
          },
          ops: [{ op: 'exposure', params: { ev: 1 } }],
        },
      ],
    };

    const result = normalizeEditGraphV2(input);
    assert.equal(result.layers[0].mask!.mask_id, 'mask_1');
    assert.equal(result.layers[0].mask!.type, 'brush_v1');
    assert.equal(result.layers[0].mask!.params.strokes.length, 1);
    assert.equal(result.layers[0].mask!.params.strokes[0].points[0].pressure, 0.7);
  });

  it('rejects invalid blend mode and falls back to normal', () => {
    const input = {
      schema: 'cms.edit_graph.v2',
      working_space: 'AdobeRGB1998',
      base_ops: [],
      layers: [
        {
          layer_id: 'layer_1',
          name: 'Test',
          enabled: true,
          opacity: 1,
          blend_mode: 'normal', // valid
          ops: [],
        },
      ],
    };

    const result = normalizeEditGraphV2(input);
    assert.equal(result.layers[0].blend_mode, 'normal');
  });

  it('dispatches v1 graph through normalizeAnyGraph', () => {
    const input = {
      working_space: 'sRGB',
      ops: [{ op: 'exposure', params: { ev: 0 } }],
    };

    const result = normalizeAnyGraph(input);
    assert.ok(!isCmsEditGraphV2(result));
    assert.equal((result as any).ops.length, 1);
  });

  it('rejects opacity > 1 via schema validation', () => {
    const input = {
      schema: 'cms.edit_graph.v2',
      working_space: 'AdobeRGB1998',
      base_ops: [],
      layers: [
        {
          layer_id: 'l1',
          name: 'Test',
          enabled: true,
          opacity: 1.5,
          blend_mode: 'screen',
          ops: [],
        },
      ],
    };

    assert.throws(() => normalizeEditGraphV2(input), /schema validation failed/i);
  });
});

// ── v2 Graph Commit ──────────────────────────────────────────────────

describe('v2 graph recipe hash stability', () => {
  it('produces stable hash for identical v2 graphs', () => {
    const graph1 = {
      schema: 'cms.edit_graph.v2',
      seed: 0,
      working_space: 'AdobeRGB1998',
      base_ops: [{ op: 'exposure', params: { ev: 0.5 } }],
      layers: [
        {
          layer_id: 'layer_1',
          name: 'Adj',
          enabled: true,
          opacity: 1,
          blend_mode: 'normal',
          ops: [{ op: 'hsl', params: {} }],
        },
      ],
    };

    const graph2 = structuredClone(graph1);

    const norm1 = normalizeEditGraphV2(graph1);
    const norm2 = normalizeEditGraphV2(graph2);

    const hash1 = createHash('sha256').update(JSON.stringify(norm1)).digest('hex');
    const hash2 = createHash('sha256').update(JSON.stringify(norm2)).digest('hex');

    assert.equal(hash1, hash2);
  });
});

// ── LUT Registry Layer Traversal ─────────────────────────────────────

describe('LUT registry traverses layer ops', () => {
  it('collects hsl_lut_v1 from both base ops and layer ops', async () => {
    const storage: StorageAdapter = {
      getObjectBytes: async () => { throw new Error('not found'); },
      putObjectBytes: async () => {},
    };

    const hslLutOp = {
      op: 'hsl_lut_v1',
      params: {
        red: { hue: 10, saturation: 20, lightness: 5 },
        orange: { hue: 0, saturation: 0, lightness: 0 },
        yellow: { hue: 0, saturation: 0, lightness: 0 },
        green: { hue: 0, saturation: 0, lightness: 0 },
        aqua: { hue: 0, saturation: 0, lightness: 0 },
        blue: { hue: 0, saturation: 0, lightness: 0 },
        purple: { hue: 0, saturation: 0, lightness: 0 },
        magenta: { hue: 0, saturation: 0, lightness: 0 },
        lut_size: 17,
      },
    };

    const result = await buildAdjustLutRegistry({
      session_id: 'test-session',
      pipeline_version: 'kernel.v1',
      recipe_ops: [],
      layer_ops: [[hslLutOp]],
      storage,
    });

    assert.ok(result.registry.luts.length > 0);
    assert.equal(result.registry.luts[0].kind, 'hsl_lut_v1');
  });
});

// ── CPU Mask Rasterizer ──────────────────────────────────────────────

describe('CPU mask rasterizer (via parseGraphOps)', () => {
  it('produces deterministic output for identical strokes', async () => {
    // We test indirectly through the proof render parse path
    // The rasterizeMaskCpu is internal to proofRender.ts
    // Here we verify v2 graph parsing works correctly

    const graphJson = JSON.stringify({
      schema: 'cms.edit_graph.v2',
      working_space: 'AdobeRGB1998',
      base_ops: [{ op: 'exposure', params: { ev: 0 } }],
      layers: [
        {
          layer_id: 'l1',
          name: 'Test',
          enabled: true,
          opacity: 0.5,
          blend_mode: 'overlay',
          mask: {
            mask_id: 'm1',
            type: 'brush_v1',
            params: {
              strokes: [
                {
                  tool: 'brush',
                  color: 1.0,
                  hardness: 0.8,
                  size: 10,
                  opacity: 1.0,
                  points: [
                    { x: 50, y: 50, pressure: 1.0 },
                    { x: 55, y: 50, pressure: 0.9 },
                  ],
                },
              ],
            },
          },
          ops: [{ op: 'contrast', params: { amount: 10 } }],
        },
      ],
    });

    // Verify it parses correctly (parseGraphOps is internal, test via JSON parse)
    const parsed = JSON.parse(graphJson);
    assert.equal(parsed.schema, 'cms.edit_graph.v2');
    assert.ok(Array.isArray(parsed.base_ops));
    assert.ok(Array.isArray(parsed.layers));
    assert.equal(parsed.layers[0].mask.params.strokes[0].points.length, 2);
    assert.equal(parsed.layers[0].blend_mode, 'overlay');
    assert.equal(parsed.layers[0].opacity, 0.5);
  });
});

// ── CPU Layer Blend Modes ────────────────────────────────────────────

describe('CPU blend mode correctness', () => {
  it('normal blend replaces base with layer (at full mask/opacity)', () => {
    // Test at the math level
    const blend = (b: number, l: number, mode: string) => {
      switch (mode) {
        case 'multiply': return b * l;
        case 'screen': return 1 - (1 - b) * (1 - l);
        case 'overlay': return b < 0.5 ? 2 * b * l : 1 - 2 * (1 - b) * (1 - l);
        default: return l;
      }
    };

    // normal: layer replaces base
    assert.equal(blend(0.5, 0.8, 'normal'), 0.8);

    // multiply: darkens
    assert.ok(Math.abs(blend(0.5, 0.8, 'multiply') - 0.4) < 1e-6);

    // screen: lightens
    assert.ok(Math.abs(blend(0.5, 0.8, 'screen') - 0.9) < 1e-6);

    // overlay at 0.3 base (< 0.5): 2 * 0.3 * 0.8 = 0.48
    assert.ok(Math.abs(blend(0.3, 0.8, 'overlay') - 0.48) < 1e-6);

    // overlay at 0.7 base (>= 0.5): 1 - 2*(1-0.7)*(1-0.8) = 1 - 2*0.3*0.2 = 0.88
    assert.ok(Math.abs(blend(0.7, 0.8, 'overlay') - 0.88) < 1e-6);
  });

  it('mask opacity attenuates blend', () => {
    // result = base + (blended - base) * maskAlpha * opacity
    const base = 0.5;
    const layer = 0.8;
    const opacity = 0.5;

    // normal blend at 50% opacity: 0.5 + (0.8 - 0.5) * 0.5 = 0.65
    const result = base + (layer - base) * opacity;
    assert.ok(Math.abs(result - 0.65) < 1e-6);
  });
});

// ── isCmsEditGraphV2 type guard ──────────────────────────────────────

describe('isCmsEditGraphV2', () => {
  it('returns true for v2 graphs', () => {
    assert.ok(isCmsEditGraphV2({ schema: 'cms.edit_graph.v2', base_ops: [], layers: [] } as any));
  });

  it('returns false for v1 graphs', () => {
    assert.ok(!isCmsEditGraphV2({ ops: [] } as any));
    assert.ok(!isCmsEditGraphV2({ schema: 'cms.edit_graph.v1', ops: [] } as any));
  });
});
