import { describe, it, expect } from 'vitest';
import { resolveGrainUrl } from '../components/CmaCanvas';

const ASSETS = [
  { asset_id: 'ta_grain_rough_paper',   file_path: 'builtin/textures/grain_rough_paper.png' },
  { asset_id: 'ta_grain_canvas_coarse', file_path: 'builtin/textures/grain_canvas_coarse.png' },
  { asset_id: 'ta_grain_noise',         file_path: 'builtin/textures/grain_noise.png' },
];

describe('resolveGrainUrl', () => {
  it('returns prefixed URL for a known asset ID', () => {
    expect(resolveGrainUrl(ASSETS, 'ta_grain_rough_paper'))
      .toBe('/builtin/textures/grain_rough_paper.png');
  });

  it('returns null for an unknown asset ID', () => {
    expect(resolveGrainUrl(ASSETS, 'ta_unknown')).toBeNull();
  });

  it('returns null for an empty asset list', () => {
    expect(resolveGrainUrl([], 'ta_grain_rough_paper')).toBeNull();
  });

  it('constructs URL with leading slash from file_path', () => {
    expect(resolveGrainUrl(ASSETS, 'ta_grain_canvas_coarse'))
      .toBe('/builtin/textures/grain_canvas_coarse.png');
  });
});
