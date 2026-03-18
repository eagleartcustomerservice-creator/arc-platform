/**
 * EFOS Derivative Resize Planner — Tests
 *
 * Covers:
 *  1.  buildResizePlanV1 — 2x upscale happy path
 *  2.  buildResizePlanV1 — identity scale (1x) passes
 *  3.  buildResizePlanV1 — non-integer 1.5x scale
 *  4.  buildResizePlanV1 — large 10x upscale
 *  5.  buildResizePlanV1 — spec_version is 'resize.v1'
 *  6.  buildResizePlanV1 — pixel_type is 'u16_rgb'
 *  7.  buildResizePlanV1 — default kernel is 'bilinear'
 *  8.  buildResizePlanV1 — explicit 'nearest' kernel honored
 *  9.  buildResizePlanV1 — default tile_size is 512
 * 10.  buildResizePlanV1 — explicit tile_size honored
 * 11.  buildResizePlanV1 — plan_hash is 64-char hex
 * 12.  buildResizePlanV1 — plan_hash deterministic (same inputs = same hash)
 * 13.  buildResizePlanV1 — different inputs produce different plan_hash
 * 14.  buildResizePlanV1 — scale_x and scale_y computed correctly
 * 15.  buildResizePlanV1 — target pixels computed from ppm
 * 16.  buildResizePlanV1 — rejects zero source width
 * 17.  buildResizePlanV1 — rejects negative source height
 * 18.  buildResizePlanV1 — rejects zero ppm
 * 19.  buildResizePlanV1 — rejects zero target physical dims
 * 20.  buildResizePlanV1 — rejects downscale (scale < 1.0)
 * 21.  buildResizePlanV1 — rejects aspect ratio mismatch
 * 22.  buildResizePlanV1 — aspect ratio within tolerance passes
 *
 * 22 tests.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildResizePlanV1,
  ASPECT_RATIO_TOLERANCE,
  DEFAULT_KERNEL,
  DEFAULT_TILE_SIZE,
} from '../../src/services/efosResizePlanner.js';

/* ── Helpers ────────────────────────────────────────────────────── */

/**
 * Source with a 1000x1000 image at 11811 ppm (~300 DPI).
 * ppm = 300 DPI × 39.3701 inch/meter ≈ 11811.023
 * For exact math we use 11811 so target pixels are integer.
 */
function makeSource(overrides?: Record<string, unknown>) {
  return {
    master_id: 'master-001',
    width_px: 1000,
    height_px: 1000,
    ppm: 11811,
    ...overrides,
  };
}

/** Target that doubles the physical size: 2/11811 m → 2000 px per axis */
function makeTarget2x(overrides?: Record<string, unknown>) {
  return {
    physical_width_m: 2000 / 11811,    // results in round(2000/11811 * 11811) = 2000 px
    physical_height_m: 2000 / 11811,
    ...overrides,
  };
}

/* ── Tests ──────────────────────────────────────────────────────── */

describe('efosResizePlanner', () => {
  it('1. 2x upscale happy path', () => {
    const result = buildResizePlanV1(makeSource(), makeTarget2x());
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.target_width_px, 2000);
    assert.equal(result.plan.target_height_px, 2000);
    assert.ok(result.plan.scale_x >= 1.0);
    assert.ok(result.plan.scale_y >= 1.0);
  });

  it('2. identity scale (1x) passes', () => {
    const source = makeSource();
    const target = {
      physical_width_m: 1000 / 11811,
      physical_height_m: 1000 / 11811,
    };
    const result = buildResizePlanV1(source, target);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.target_width_px, 1000);
    assert.equal(result.plan.target_height_px, 1000);
    assert.ok(Math.abs(result.plan.scale_x - 1.0) < 0.001);
    assert.ok(Math.abs(result.plan.scale_y - 1.0) < 0.001);
  });

  it('3. non-integer 1.5x scale', () => {
    const source = makeSource({ width_px: 1000, height_px: 1000 });
    const target = {
      physical_width_m: 1500 / 11811,
      physical_height_m: 1500 / 11811,
    };
    const result = buildResizePlanV1(source, target);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.target_width_px, 1500);
    assert.equal(result.plan.target_height_px, 1500);
  });

  it('4. large 10x upscale', () => {
    const source = makeSource({ width_px: 100, height_px: 100 });
    const target = {
      physical_width_m: 1000 / 11811,
      physical_height_m: 1000 / 11811,
    };
    const result = buildResizePlanV1(source, target);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.target_width_px, 1000);
    assert.equal(result.plan.target_height_px, 1000);
    assert.ok(result.plan.scale_x >= 9.0);
  });

  it('5. spec_version is resize.v1', () => {
    const result = buildResizePlanV1(makeSource(), makeTarget2x());
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.spec_version, 'resize.v1');
  });

  it('6. pixel_type is u16_rgb', () => {
    const result = buildResizePlanV1(makeSource(), makeTarget2x());
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.pixel_type, 'u16_rgb');
  });

  it('7. default kernel is bilinear', () => {
    const result = buildResizePlanV1(makeSource(), makeTarget2x());
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.kernel, 'bilinear');
    assert.equal(DEFAULT_KERNEL, 'bilinear');
  });

  it('8. explicit nearest kernel honored', () => {
    const result = buildResizePlanV1(
      makeSource(),
      { ...makeTarget2x(), kernel: 'nearest' as const },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.kernel, 'nearest');
  });

  it('9. default tile_size is 512', () => {
    const result = buildResizePlanV1(makeSource(), makeTarget2x());
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.tile_size, 512);
    assert.equal(DEFAULT_TILE_SIZE, 512);
  });

  it('10. explicit tile_size honored', () => {
    const result = buildResizePlanV1(
      makeSource(),
      { ...makeTarget2x(), tile_size: 1024 },
    );
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.tile_size, 1024);
  });

  it('11. plan_hash is 64-char hex', () => {
    const result = buildResizePlanV1(makeSource(), makeTarget2x());
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.plan_hash.length, 64);
    assert.ok(/^[0-9a-f]{64}$/.test(result.plan.plan_hash));
  });

  it('12. plan_hash deterministic (same inputs = same hash)', () => {
    const r1 = buildResizePlanV1(makeSource(), makeTarget2x());
    const r2 = buildResizePlanV1(makeSource(), makeTarget2x());
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    if (!r1.ok || !r2.ok) return;
    assert.equal(r1.plan.plan_hash, r2.plan.plan_hash);
  });

  it('13. different inputs produce different plan_hash', () => {
    const r1 = buildResizePlanV1(makeSource(), makeTarget2x());
    const r2 = buildResizePlanV1(
      makeSource({ master_id: 'master-002' }),
      makeTarget2x(),
    );
    assert.equal(r1.ok, true);
    assert.equal(r2.ok, true);
    if (!r1.ok || !r2.ok) return;
    assert.notEqual(r1.plan.plan_hash, r2.plan.plan_hash);
  });

  it('14. scale_x and scale_y computed correctly', () => {
    const result = buildResizePlanV1(makeSource(), makeTarget2x());
    assert.equal(result.ok, true);
    if (!result.ok) return;
    const expectedScale = 2000 / 1000;
    assert.ok(Math.abs(result.plan.scale_x - expectedScale) < 0.001);
    assert.ok(Math.abs(result.plan.scale_y - expectedScale) < 0.001);
  });

  it('15. target pixels computed from ppm', () => {
    // 500x500 source at 1000 ppm, target physical 1.0m × 1.0m
    // target_px = round(1.0 * 1000) = 1000
    const source = makeSource({ width_px: 500, height_px: 500, ppm: 1000 });
    const target = { physical_width_m: 1.0, physical_height_m: 1.0 };
    const result = buildResizePlanV1(source, target);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.plan.target_width_px, 1000);
    assert.equal(result.plan.target_height_px, 1000);
    assert.equal(result.plan.source_ppm, 1000);
  });

  it('16. rejects zero source width', () => {
    const result = buildResizePlanV1(
      makeSource({ width_px: 0 }),
      makeTarget2x(),
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, 'resize.source_dimensions_invalid');
  });

  it('17. rejects negative source height', () => {
    const result = buildResizePlanV1(
      makeSource({ height_px: -1 }),
      makeTarget2x(),
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, 'resize.source_dimensions_invalid');
  });

  it('18. rejects zero ppm', () => {
    const result = buildResizePlanV1(
      makeSource({ ppm: 0 }),
      makeTarget2x(),
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, 'resize.source_ppm_invalid');
  });

  it('19. rejects zero target physical dims', () => {
    const result = buildResizePlanV1(
      makeSource(),
      { physical_width_m: 0, physical_height_m: 1 },
    );
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, 'resize.target_dimensions_invalid');
  });

  it('20. rejects downscale (scale < 1.0)', () => {
    // Target smaller than source
    const source = makeSource({ width_px: 2000, height_px: 2000 });
    const target = {
      physical_width_m: 1000 / 11811,
      physical_height_m: 1000 / 11811,
    };
    const result = buildResizePlanV1(source, target);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, 'resize.downscale_rejected');
  });

  it('21. rejects aspect ratio mismatch', () => {
    // Non-square source, but target has different aspect ratio
    const source = makeSource({ width_px: 1000, height_px: 500, ppm: 1000 });
    // target: 2.0 × 1.5 → 2000 × 1500 → scale_x=2.0, scale_y=3.0 → mismatch
    const target = { physical_width_m: 2.0, physical_height_m: 1.5 };
    const result = buildResizePlanV1(source, target);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.code, 'resize.aspect_ratio_mismatch');
  });

  it('22. aspect ratio within tolerance passes', () => {
    // Carefully construct inputs where scale_x ≈ scale_y within tolerance
    const source = makeSource({ width_px: 1000, height_px: 1000, ppm: 1000 });
    const target = { physical_width_m: 2.0, physical_height_m: 2.0 };
    const result = buildResizePlanV1(source, target);
    assert.equal(result.ok, true);
    assert.ok(ASPECT_RATIO_TOLERANCE > 0);
  });
});
