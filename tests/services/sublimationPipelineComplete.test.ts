/**
 * Sublimation Pipeline Complete (8-stage) — Tests
 *
 *  1.  full 8-stage pipeline executes
 *  2.  all stages disabled = only mirror
 *  3.  EPCV metadata triggers embedding
 *  4.  output buffer length matches input
 *
 * 4 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { SublimationPipelineService } from '../../dist-app/src/services/sublimationPipelineService.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let pipeline: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  pipeline = new SublimationPipelineService(db, silent);
});

after(() => { db?.close(); });

/**
 * Create a test buffer with mixed content for pipeline processing.
 */
function createTestBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      buf[idx]     = (x * 37 + y * 13) % 256;
      buf[idx + 1] = (x * 23 + y * 41) % 256;
      buf[idx + 2] = (x * 59 + y * 7) % 256;
    }
  }
  return buf;
}

const mockPressProfile = {
  press_profile_id: 'sub_press_gloss',
  material_id: 'mat_chromaluxe_gloss',
  press_temp_f: 400,
  press_time_s: 60,
  thermal_shift_r: 0,
  thermal_shift_g: 0,
  thermal_shift_b: 0,
  thermal_profile_version: 1,
  status: 'active',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
} as any;

describe('SublimationPipeline Complete', () => {
  it('1. full 8-stage pipeline executes', async () => {
    const width = 16;
    const height = 16;
    const buf = createTestBuffer(width, height);

    const result = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
      {
        enableDotDiffusion: true,
        enableMRRE: true,
        enableHalftone: true,
        enablePSSE: true,
      },
    );

    assert.equal(result.length, buf.length);
    assert.ok(!buf.equals(result), 'Pipeline should modify buffer');
  });

  it('2. all stages disabled = only mirror', async () => {
    const width = 4;
    const height = 4;
    const buf = createTestBuffer(width, height);

    const result = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
      {
        enableDotDiffusion: false,
        enableMRRE: false,
        enableHalftone: false,
        enablePSSE: false,
      },
    );

    assert.equal(result.length, buf.length);
    // With all new stages disabled and no STCC/SIDC engines, only mirror applies.
    // Mirror flops horizontally — verify first row is reversed.
    const ch = 3;
    for (let x = 0; x < width; x++) {
      const mirrorX = width - 1 - x;
      for (let c = 0; c < ch; c++) {
        assert.equal(
          result[x * ch + c],
          buf[mirrorX * ch + c],
          `Row 0 pixel ${x} channel ${c} should be mirrored from pixel ${mirrorX}`,
        );
      }
    }
  });

  it('3. EPCV metadata triggers embedding', async () => {
    const width = 32;
    const height = 32;
    // Create high-frequency content for watermark positions
    const buf = Buffer.alloc(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 3;
        const v = ((x + y) % 2 === 0) ? 200 : 50;
        buf[idx] = v; buf[idx + 1] = v; buf[idx + 2] = v;
      }
    }

    const resultWithout = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
      { enableDotDiffusion: false, enableMRRE: false, enableHalftone: false, enablePSSE: false },
    );

    const resultWith = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
      {
        enableDotDiffusion: false,
        enableMRRE: false,
        enableHalftone: false,
        enablePSSE: false,
        epcvMetadata: {
          artworkId: 'art-pipe-001',
          editionNumber: 1,
          ripVersion: '2.0.0',
        },
      },
    );

    // EPCV should cause at least some pixel differences
    let diffCount = 0;
    for (let i = 0; i < resultWithout.length; i++) {
      if (resultWithout[i] !== resultWith[i]) diffCount++;
    }
    assert.ok(diffCount > 0, 'EPCV metadata should trigger watermark embedding');
  });

  it('4. output buffer length matches input', async () => {
    const width = 12;
    const height = 12;
    const buf = createTestBuffer(width, height);

    const result = await pipeline.processSublimationBuffer(
      buf, width, height, mockPressProfile, null, 3,
    );

    assert.equal(result.length, buf.length, 'Output length should match input');
  });
});
