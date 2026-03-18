/**
 * EPCV Watermark Engine — Tests
 *
 *  1.  watermark SHA-256 consistent for same input
 *  2.  embed modifies buffer
 *  3.  extract recovers hash
 *  4.  embed -> extract roundtrip
 *  5.  register creates DB record
 *  6.  verify returns true for valid
 *  7.  watermark table exists
 *
 * 7 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { EPCVEngine } from '../../dist-app/src/services/epcvEngine.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let epcv: any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  epcv = new EPCVEngine(db, silent);
});

after(() => { db?.close(); });

/**
 * Create a test buffer with high-frequency content (varying pixels)
 * to ensure enough embedding positions for watermark.
 */
function createTestBuffer(width: number, height: number): Buffer {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      // Checkerboard pattern creates high-frequency content
      const v = ((x + y) % 2 === 0) ? 200 : 50;
      buf[idx] = v;
      buf[idx + 1] = v + 20;
      buf[idx + 2] = v - 20 < 0 ? 0 : v - 20;
    }
  }
  return buf;
}

const testMetadata = {
  artworkId: 'art-001',
  editionNumber: 1,
  ownerId: 'owner-001',
  ripVersion: '2.0.0',
};

describe('EPCVEngine', () => {
  it('1. watermark SHA-256 consistent for same input', () => {
    const hash1 = epcv.generateWatermark(testMetadata);
    const hash2 = epcv.generateWatermark(testMetadata);
    assert.equal(hash1, hash2);
    assert.equal(hash1.length, 64, 'SHA-256 hex should be 64 chars');
  });

  it('2. embed modifies buffer', () => {
    const width = 32;
    const height = 32;
    const buf = createTestBuffer(width, height);
    const hash = epcv.generateWatermark(testMetadata);

    const result = epcv.embedWatermark(buf, width, height, hash);
    assert.equal(result.length, buf.length);
    // At least some pixels should differ (LSB changes in R channel)
    let diffCount = 0;
    for (let i = 0; i < buf.length; i++) {
      if (buf[i] !== result[i]) diffCount++;
    }
    assert.ok(diffCount > 0, 'Embedding should modify at least some pixels');
  });

  it('3. extract recovers a hash string', () => {
    const width = 32;
    const height = 32;
    const buf = createTestBuffer(width, height);
    const hash = epcv.generateWatermark(testMetadata);
    const embedded = epcv.embedWatermark(buf, width, height, hash);

    const extracted = epcv.extractWatermark(embedded, width, height);
    assert.equal(typeof extracted, 'string');
    assert.equal(extracted.length, 64, 'Extracted hash should be 64 hex chars');
  });

  it('4. embed -> extract roundtrip', () => {
    const width = 32;
    const height = 32;
    const buf = createTestBuffer(width, height);
    const hash = epcv.generateWatermark(testMetadata);
    const embedded = epcv.embedWatermark(buf, width, height, hash);

    const extracted = epcv.extractWatermark(embedded, width, height);
    assert.equal(extracted, hash, 'Extracted hash should match embedded hash');
  });

  it('5. register creates DB record', () => {
    const hash = epcv.generateWatermark(testMetadata);

    // Seed a sublimation job for the FK (with foreign_keys OFF, this is optional but clean)
    const jobId = 'test-sub-job-001';
    db.prepare(`
      INSERT OR IGNORE INTO efos_sublimation_jobs (
        sublimation_job_id, print_job_id, device_profile_id,
        material_id, press_profile_id, production_state,
        created_at, updated_at
      ) VALUES (?, 'pj-001', 'sub_dev_f9470', 'mat_chromaluxe_gloss',
                'sub_press_gloss', 'completed', datetime('now'), datetime('now'))
    `).run(jobId);

    const record = epcv.registerPrint(jobId, hash, testMetadata);
    assert.ok(record.watermark_id);
    assert.equal(record.watermark_hash, hash);
    assert.equal(record.artwork_id, 'art-001');
    assert.equal(record.edition_number, 1);
    assert.equal(record.status, 'embedded');
  });

  it('6. verify returns true for valid roundtrip', () => {
    const width = 32;
    const height = 32;
    const buf = createTestBuffer(width, height);
    const hash = epcv.generateWatermark(testMetadata);
    const embedded = epcv.embedWatermark(buf, width, height, hash);

    const result = epcv.verifyPrint(embedded, width, height, hash);
    assert.equal(result.valid, true);
    assert.equal(result.matchRate, 1.0);
    assert.equal(result.extractedHash, hash);
  });

  it('7. watermark table exists', () => {
    const tables = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='efos_print_watermarks'",
    ).all();
    assert.equal(tables.length, 1);
  });
});
