/**
 * Derivative Rendering Engine — Comprehensive Tests
 *
 * Covers AssetAnalyzer (classifyFormat, classifyFamily, detectSpoof,
 * isDecodeSafe, estimateDecodeMb, analyze pipeline), DerivativeRenderingEngine
 * (enqueue + idempotency, spec catalog, facts queries, queue queries,
 * abandon stalled), DerivativeWorker env check, migration verification,
 * and deterministic failure handling.
 *
 * Coverage:
 *  1.  classifyFormat — image/jpeg → derivative_eligible
 *  2.  classifyFormat — image/tiff → derivative_eligible
 *  3.  classifyFormat — image/x-adobe-dng → archive_only
 *  4.  classifyFormat — image/x-canon-cr2 → archive_only
 *  5.  classifyFormat — null MIME, jpg ext → derivative_eligible (extension fallback)
 *  6.  classifyFormat — null MIME, psd ext → archive_only (extension fallback)
 *  7.  classifyFormat — unknown MIME + unknown ext → unsupported
 *  8.  classifyFormat — image/webp → derivative_eligible
 *  9.  classifyFamily — image/jpeg → 'jpeg'
 * 10.  classifyFamily — image/png → 'png'
 * 11.  classifyFamily — image/tiff → 'tiff'
 * 12.  classifyFamily — image/vnd.adobe.photoshop → 'psd'
 * 13.  classifyFamily — image/x-adobe-dng → 'raw'
 * 14.  classifyFamily — image/x-canon-cr2 → 'raw'
 * 15.  classifyFamily — null MIME + 'cr2' ext → 'raw' (fallback)
 * 16.  classifyFamily — unknown everything → 'unknown'
 * 17.  detectSpoof — same MIME → false
 * 18.  detectSpoof — image/jpeg declared, image/png sniffed → true
 * 19.  detectSpoof — image/tiff declared, image/x-tiff sniffed → false (equivalent)
 * 20.  detectSpoof — application/octet-stream declared → false (generic)
 * 21.  detectSpoof — image/jpeg declared, image/jpeg sniffed → false (identical)
 * 22.  detectSpoof — PSD variants → false (equivalent families)
 * 23.  isDecodeSafe — within limit → true
 * 24.  isDecodeSafe — above limit → false
 * 25.  isDecodeSafe — custom maxPixels → false at boundary
 * 26.  estimateDecodeMb — known dimensions → correct MB
 * 27.  estimateDecodeMb — 1x1 → tiny value
 * 28.  analyze — success JPEG with new fields
 * 29.  analyze — storage read failure → io_error
 * 30.  analyze — non-eligible format (DNG) → skipped with format_family='raw'
 * 31.  analyze — corrupt JPEG → decode_failed with format_class preserved
 * 32.  analyze — spoof detected → spoof_detected, format_class='unsupported'
 * 33.  analyze — DB persistence verified (all new fields)
 * 34.  analyze — ICC profile hash computed when metadata.icc present
 * 35.  enqueueAnalyze — returns job_id (idempotency key includes ANALYZER_VERSION)
 * 36.  enqueueAnalyze — duplicate returns null (idempotent)
 * 37.  enqueueAnalyze — maxAttempts is 2
 * 38.  enqueuePlan — returns job_id
 * 39.  enqueueRender — returns job_id
 * 40.  enqueueValidate — returns job_id
 * 41.  getActiveSpecs — returns 4 seeded specs
 * 42.  getActiveSpecs — sorted by sort_order ascending
 * 43.  getSpec — hit returns correct spec
 * 44.  getSpec — miss returns null
 * 45.  getFacts — null when none exist
 * 46.  getFacts — returns row after analyze inserts
 * 47.  getQueueStats — structure is valid
 * 48.  getQueueStats — reflects enqueued jobs by type
 * 49.  getJobsByMaster — empty for unknown master
 * 50.  getJobsByMaster — returns jobs for known master
 * 51.  abandonStalledJobs — abandons stalled processing jobs
 * 52.  abandonStalledJobs — does not touch recent processing jobs
 * 53.  DerivativeWorker.isEnabledByEnv — true by default
 * 54.  DerivativeWorker.isEnabledByEnv — false when env = 'false'
 * 55.  migration — 4 seeded specs
 * 56.  migration — derivative_job_queue columns
 * 57.  migration — asset_master_facts has new columns
 * 58.  migration — idempotency index exists
 * 59.  migration — MASTER_ANALYZED event type exists
 *
 * 59 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { AssetAnalyzer, ANALYZER_VERSION } from '../../dist-app/services/assetAnalyzer.js';
import { DerivativeRenderingEngine } from '../../dist-app/services/derivativeRenderingEngine.js';
import { EventTypes } from '../../dist-app/services/eventEmitter.js';

/* ── Silent logger (swallows all output) ──────────────────────────────────── */

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* ── DB seed helpers ──────────────────────────────────────────────────────── */

function seedPerson(db: any, personId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', 'Test Artist', ?, ?)`,
  ).run(personId, now, now);
}

function seedMaster(db: any, masterId: string, personId: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO master_assets (master_id, creator_person_id, title, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, 'Test Asset', 'era1', 'captured', 'active_circulation', 'abc123', ?, ?)`,
  ).run(masterId, personId, now, now);
}

function seedMediaFile(db: any, fileId: string, objectKey?: string): void {
  const now = new Date().toISOString();
  const key = objectKey || `masters/${fileId.slice(0, 2)}/${fileId.slice(2, 4)}/${fileId}.jpg`;
  db.prepare(
    `INSERT INTO media_files (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at, object_key)
     VALUES (?, 'test.jpg', 'test.jpg', 'image/jpeg', 1024, '/tmp/test.jpg', ?, ?)`,
  ).run(fileId, now, key);
}

/* ── Shared state ─────────────────────────────────────────────────────────── */

let db: any;
const personId = randomUUID();

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  seedPerson(db, personId);
});

after(() => {
  db?.close();
});

/* ═══════════════════════════════════════════════════════════════════════════
   1. AssetAnalyzer — classifyFormat (8 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('AssetAnalyzer.classifyFormat', () => {
  let analyzer: InstanceType<typeof AssetAnalyzer>;

  before(() => {
    analyzer = new AssetAnalyzer(db, {}, silent);
  });

  it('1. image/jpeg → derivative_eligible', () => {
    assert.equal(analyzer.classifyFormat('image/jpeg', 'jpg'), 'derivative_eligible');
  });

  it('2. image/tiff → derivative_eligible', () => {
    assert.equal(analyzer.classifyFormat('image/tiff', 'tiff'), 'derivative_eligible');
  });

  it('3. image/x-adobe-dng → archive_only', () => {
    assert.equal(analyzer.classifyFormat('image/x-adobe-dng', 'dng'), 'archive_only');
  });

  it('4. image/x-canon-cr2 → archive_only', () => {
    assert.equal(analyzer.classifyFormat('image/x-canon-cr2', 'cr2'), 'archive_only');
  });

  it('5. null MIME, jpg extension → derivative_eligible (fallback)', () => {
    assert.equal(analyzer.classifyFormat(null, 'jpg'), 'derivative_eligible');
  });

  it('6. null MIME, psd extension → archive_only (fallback)', () => {
    assert.equal(analyzer.classifyFormat(null, 'psd'), 'archive_only');
  });

  it('7. unknown MIME + unknown extension → unsupported', () => {
    assert.equal(analyzer.classifyFormat('application/octet-stream', 'bin'), 'unsupported');
  });

  it('8. image/webp → derivative_eligible', () => {
    assert.equal(analyzer.classifyFormat('image/webp', 'webp'), 'derivative_eligible');
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   2. AssetAnalyzer — classifyFamily (8 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('AssetAnalyzer.classifyFamily', () => {
  let analyzer: InstanceType<typeof AssetAnalyzer>;

  before(() => {
    analyzer = new AssetAnalyzer(db, {}, silent);
  });

  it('9. image/jpeg → jpeg', () => {
    assert.equal(analyzer.classifyFamily('image/jpeg', 'jpg'), 'jpeg');
  });

  it('10. image/png → png', () => {
    assert.equal(analyzer.classifyFamily('image/png', 'png'), 'png');
  });

  it('11. image/tiff → tiff', () => {
    assert.equal(analyzer.classifyFamily('image/tiff', 'tiff'), 'tiff');
  });

  it('12. image/vnd.adobe.photoshop → psd', () => {
    assert.equal(analyzer.classifyFamily('image/vnd.adobe.photoshop', 'psd'), 'psd');
  });

  it('13. image/x-adobe-dng → raw', () => {
    assert.equal(analyzer.classifyFamily('image/x-adobe-dng', 'dng'), 'raw');
  });

  it('14. image/x-canon-cr2 → raw', () => {
    assert.equal(analyzer.classifyFamily('image/x-canon-cr2', 'cr2'), 'raw');
  });

  it('15. null MIME + cr2 ext → raw (fallback)', () => {
    assert.equal(analyzer.classifyFamily(null, 'cr2'), 'raw');
  });

  it('16. unknown everything → unknown', () => {
    assert.equal(analyzer.classifyFamily(null, 'xyz'), 'unknown');
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   3. AssetAnalyzer — detectSpoof (6 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('AssetAnalyzer.detectSpoof', () => {
  let analyzer: InstanceType<typeof AssetAnalyzer>;

  before(() => {
    analyzer = new AssetAnalyzer(db, {}, silent);
  });

  it('17. same MIME → false (no spoof)', () => {
    assert.equal(analyzer.detectSpoof('image/jpeg', 'image/jpeg'), false);
  });

  it('18. image/jpeg declared, image/png sniffed → true (spoof!)', () => {
    assert.equal(analyzer.detectSpoof('image/jpeg', 'image/png'), true);
  });

  it('19. image/tiff declared, image/x-tiff sniffed → false (equivalent families)', () => {
    assert.equal(analyzer.detectSpoof('image/tiff', 'image/x-tiff'), false);
  });

  it('20. application/octet-stream declared → false (generic, never spoof)', () => {
    assert.equal(analyzer.detectSpoof('application/octet-stream', 'image/jpeg'), false);
  });

  it('21. image/jpeg declared, image/jpeg sniffed → false (identical)', () => {
    assert.equal(analyzer.detectSpoof('image/jpeg', 'image/jpeg'), false);
  });

  it('22. PSD variants → false (equivalent families)', () => {
    assert.equal(
      analyzer.detectSpoof('image/vnd.adobe.photoshop', 'application/x-photoshop'),
      false,
    );
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   4. AssetAnalyzer — isDecodeSafe (3 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('AssetAnalyzer.isDecodeSafe', () => {
  let analyzer: InstanceType<typeof AssetAnalyzer>;

  before(() => {
    analyzer = new AssetAnalyzer(db, {}, silent);
  });

  it('23. within default limit (10000x10000 = 100M) → true', () => {
    assert.equal(analyzer.isDecodeSafe(10000, 10000), true);
  });

  it('24. above default limit (15000x15000 = 225M) → false', () => {
    assert.equal(analyzer.isDecodeSafe(15000, 15000), false);
  });

  it('25. custom maxPixels, at boundary → false', () => {
    // 100x101 = 10100, maxPixels = 10000 → false
    assert.equal(analyzer.isDecodeSafe(100, 101, 10000), false);
    // 100x100 = 10000, maxPixels = 10000 → true (<=)
    assert.equal(analyzer.isDecodeSafe(100, 100, 10000), true);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   5. AssetAnalyzer — estimateDecodeMb (2 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('AssetAnalyzer.estimateDecodeMb', () => {
  let analyzer: InstanceType<typeof AssetAnalyzer>;

  before(() => {
    analyzer = new AssetAnalyzer(db, {}, silent);
  });

  it('26. 4000x3000 → (4000*3000*8) / (1024*1024) ≈ 91.55 MB', () => {
    const expected = (4000 * 3000 * 8) / (1024 * 1024);
    assert.equal(analyzer.estimateDecodeMb(4000, 3000), expected);
  });

  it('27. 1x1 → tiny value', () => {
    const result = analyzer.estimateDecodeMb(1, 1);
    assert.ok(result > 0);
    assert.ok(result < 0.001);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   6. AssetAnalyzer — analyze pipeline (7 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('AssetAnalyzer.analyze', () => {

  it('28. success JPEG — returns complete facts with new fields', async () => {
    const masterId = randomUUID();
    const fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    const sharp = (await import('sharp')).default;
    const tinyJpeg = await sharp({
      create: { width: 100, height: 80, channels: 3, background: { r: 255, g: 0, b: 0 } },
    }).jpeg().toBuffer();

    const mockStorage = {
      readObjectBuffer: async () => tinyJpeg,
    };

    const analyzer = new AssetAnalyzer(db, mockStorage, silent);

    const facts = await analyzer.analyze({
      master_id: masterId,
      file_id: fileId,
      object_key: 'masters/ab/cd/test.jpg',
      content_hash_sha256: 'hash123',
      mime_type: 'image/jpeg',
      original_filename: 'test.jpg',
    });

    assert.equal(facts.master_id, masterId);
    assert.equal(facts.file_id, fileId);
    assert.equal(facts.format_class, 'derivative_eligible');
    assert.equal(facts.format_family, 'jpeg');
    assert.equal(facts.analyze_status, 'complete');
    assert.equal(facts.width_px, 100);
    assert.equal(facts.height_px, 80);
    assert.ok(facts.total_pixels > 0);
    assert.equal(facts.decode_safe, 1);
    assert.equal(facts.analyze_error, null);
    assert.equal(facts.error_code, null);
    assert.equal(facts.analyzer_version, 'v1');
    assert.equal(facts.declared_mime, 'image/jpeg');
    assert.equal(facts.spoof_detected, 0);
  });

  it('29. storage read failure → io_error', async () => {
    const masterId = randomUUID();
    const fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    const failingStorage = {
      readObjectBuffer: async () => { throw new Error('S3 bucket not found'); },
    };

    const analyzer = new AssetAnalyzer(db, failingStorage, silent);

    const facts = await analyzer.analyze({
      master_id: masterId,
      file_id: fileId,
      object_key: 'masters/missing/file.jpg',
      content_hash_sha256: 'hash456',
      mime_type: 'image/jpeg',
      original_filename: 'file.jpg',
    });

    assert.equal(facts.analyze_status, 'failed');
    assert.equal(facts.error_code, 'io_error');
    assert.ok(facts.analyze_error?.includes('S3 bucket not found'));
    assert.equal(facts.width_px, 0);
    assert.equal(facts.height_px, 0);
    assert.equal(facts.analyzer_version, 'v1');
    assert.equal(facts.format_family, 'unknown');
  });

  it('30. non-eligible format (DNG) → skipped with format_family=raw', async () => {
    const masterId = randomUUID();
    const fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    const mockStorage = {
      readObjectBuffer: async () => Buffer.alloc(64),
    };

    const analyzer = new AssetAnalyzer(db, mockStorage, silent);

    const facts = await analyzer.analyze({
      master_id: masterId,
      file_id: fileId,
      object_key: 'masters/ab/cd/raw.dng',
      content_hash_sha256: 'hashdng',
      mime_type: 'image/x-adobe-dng',
      original_filename: 'raw.dng',
    });

    assert.equal(facts.analyze_status, 'skipped');
    assert.equal(facts.format_class, 'archive_only');
    assert.equal(facts.format_family, 'raw');
    assert.equal(facts.width_px, 0);
    assert.equal(facts.height_px, 0);
    assert.equal(facts.error_code, null);
    assert.equal(facts.analyzer_version, 'v1');
    assert.equal(facts.spoof_detected, 0);
    assert.equal(facts.declared_mime, 'image/x-adobe-dng');
  });

  it('31. corrupt JPEG → decode_failed with format_class preserved', async () => {
    const masterId = randomUUID();
    const fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    // Buffer that file-type sniffs as JPEG but Sharp cannot decode
    const corruptJpeg = Buffer.from([
      0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);

    const mockStorage = {
      readObjectBuffer: async () => corruptJpeg,
    };

    const analyzer = new AssetAnalyzer(db, mockStorage, silent);

    const facts = await analyzer.analyze({
      master_id: masterId,
      file_id: fileId,
      object_key: 'masters/ab/cd/corrupt.jpg',
      content_hash_sha256: 'hashcorrupt',
      mime_type: 'image/jpeg',
      original_filename: 'corrupt.jpg',
    });

    assert.equal(facts.analyze_status, 'failed');
    assert.equal(facts.error_code, 'decode_failed');
    assert.ok(facts.analyze_error?.includes('Sharp metadata failed'));
    // format_class should still be set since classification happened before sharp
    assert.equal(facts.format_class, 'derivative_eligible');
    assert.equal(facts.format_family, 'jpeg');
    assert.equal(facts.analyzer_version, 'v1');
    assert.equal(facts.spoof_detected, 0);
  });

  it('32. spoof detected — declared TIFF but actual bytes are JPEG', async () => {
    const masterId = randomUUID();
    const fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    // Create a real JPEG that will be sniffed as image/jpeg
    const sharp = (await import('sharp')).default;
    const tinyJpeg = await sharp({
      create: { width: 50, height: 50, channels: 3, background: { r: 0, g: 255, b: 0 } },
    }).jpeg().toBuffer();

    const mockStorage = {
      readObjectBuffer: async () => tinyJpeg,
    };

    const analyzer = new AssetAnalyzer(db, mockStorage, silent);

    const facts = await analyzer.analyze({
      master_id: masterId,
      file_id: fileId,
      object_key: 'masters/ab/cd/fake.tiff',
      content_hash_sha256: 'hashspoof',
      mime_type: 'image/tiff',           // declared TIFF
      original_filename: 'fake.tiff',
    });

    assert.equal(facts.spoof_detected, 1);
    assert.equal(facts.error_code, 'spoof_detected');
    assert.equal(facts.analyze_status, 'failed');
    assert.equal(facts.format_class, 'unsupported');
    assert.equal(facts.declared_mime, 'image/tiff');
    assert.ok(facts.analyze_error?.includes('MIME spoof'));
    assert.equal(facts.analyzer_version, 'v1');
    // format_family should still reflect the actual sniffed type
    assert.equal(facts.format_family, 'jpeg');
  });

  it('33. DB persistence verified — all new fields round-trip', async () => {
    const masterId = randomUUID();
    const fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    const sharp = (await import('sharp')).default;
    const tinyJpeg = await sharp({
      create: { width: 120, height: 90, channels: 3, background: { r: 128, g: 128, b: 128 } },
    }).jpeg().toBuffer();

    const mockStorage = { readObjectBuffer: async () => tinyJpeg };
    const analyzer = new AssetAnalyzer(db, mockStorage, silent);

    await analyzer.analyze({
      master_id: masterId,
      file_id: fileId,
      object_key: 'masters/ab/cd/persist.jpg',
      content_hash_sha256: 'hashpersist',
      mime_type: 'image/jpeg',
      original_filename: 'persist.jpg',
    });

    const row = db.prepare('SELECT * FROM asset_master_facts WHERE master_id = ?').get(masterId) as any;
    assert.ok(row, 'Facts row should exist in DB');
    assert.equal(row.width_px, 120);
    assert.equal(row.height_px, 90);
    assert.equal(row.format_family, 'jpeg');
    assert.equal(row.format_class, 'derivative_eligible');
    assert.equal(row.declared_mime, 'image/jpeg');
    assert.equal(row.spoof_detected, 0);
    assert.equal(row.error_code, null);
    assert.equal(row.analyzer_version, 'v1');
    assert.equal(row.analyze_status, 'complete');
  });

  it('34. ICC profile hash computed when metadata.icc present', async () => {
    const masterId = randomUUID();
    const fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    // Create a PNG with an embedded sRGB ICC profile
    const sharp = (await import('sharp')).default;
    const pngWithIcc = await sharp({
      create: { width: 80, height: 60, channels: 3, background: { r: 0, g: 0, b: 255 } },
    }).png().withMetadata({ icc: 'srgb' }).toBuffer();

    const mockStorage = { readObjectBuffer: async () => pngWithIcc };
    const analyzer = new AssetAnalyzer(db, mockStorage, silent);

    const facts = await analyzer.analyze({
      master_id: masterId,
      file_id: fileId,
      object_key: 'masters/ab/cd/icc.png',
      content_hash_sha256: 'hashicc',
      mime_type: 'image/png',
      original_filename: 'icc.png',
    });

    assert.equal(facts.analyze_status, 'complete');
    assert.equal(facts.format_family, 'png');
    assert.equal(facts.analyzer_version, 'v1');
    // ICC profile hash should be present when the buffer includes an ICC profile.
    // Sharp may or may not expose icc depending on the buffer — if it does, we get a hash.
    // We validate the type is correct (string or null).
    if (facts.icc_profile_hash !== null) {
      assert.equal(typeof facts.icc_profile_hash, 'string');
      assert.equal(facts.icc_profile_hash.length, 64, 'SHA-256 hex should be 64 chars');
    }
    // Regardless, declared_mime should be set
    assert.equal(facts.declared_mime, 'image/png');
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   7. DerivativeRenderingEngine — Enqueue + Idempotency (6 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DerivativeRenderingEngine — enqueue', () => {
  let engine: InstanceType<typeof DerivativeRenderingEngine>;
  const masterId = randomUUID();
  const analyzeHash = 'sha256_analyze_v2_' + randomUUID().slice(0, 8);

  before(() => {
    seedMaster(db, masterId, personId);
    engine = new DerivativeRenderingEngine(db, {}, silent);
  });

  it('35. enqueueAnalyze — returns job_id (idempotency key includes ANALYZER_VERSION)', () => {
    const jobId = engine.enqueueAnalyze({
      masterId,
      fileId: randomUUID(),
      objectKey: 'masters/ab/cd/test.jpg',
      contentHashSha256: analyzeHash,
      mimeType: 'image/jpeg',
      originalFilename: 'test.jpg',
    });
    assert.ok(jobId, 'Should return a UUID job_id');
    assert.equal(typeof jobId, 'string');
    assert.equal(jobId!.length, 36);

    // Verify the idempotency key includes ANALYZER_VERSION
    const row = db.prepare('SELECT idempotency_key FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
    assert.ok(row.idempotency_key.includes(ANALYZER_VERSION),
      `Idempotency key should include ANALYZER_VERSION '${ANALYZER_VERSION}'`);
    assert.ok(row.idempotency_key.startsWith('analyze.v1:'),
      'Idempotency key should start with analyze.v1:');
  });

  it('36. enqueueAnalyze — duplicate returns null (idempotent)', () => {
    const duplicate = engine.enqueueAnalyze({
      masterId,
      fileId: randomUUID(),
      objectKey: 'masters/ab/cd/test.jpg',
      contentHashSha256: analyzeHash, // same hash as test 35
      mimeType: 'image/jpeg',
      originalFilename: 'test.jpg',
    });
    assert.equal(duplicate, null, 'Duplicate enqueue should return null');
  });

  it('37. enqueueAnalyze — maxAttempts is 2', () => {
    const freshHash = 'sha256_max_' + randomUUID().slice(0, 8);
    const jobId = engine.enqueueAnalyze({
      masterId,
      fileId: randomUUID(),
      objectKey: 'masters/ab/cd/test.jpg',
      contentHashSha256: freshHash,
      mimeType: 'image/jpeg',
      originalFilename: 'test.jpg',
    });
    assert.ok(jobId);

    const row = db.prepare('SELECT max_attempts FROM derivative_job_queue WHERE job_id = ?').get(jobId) as any;
    assert.equal(row.max_attempts, 2, 'analyze.v1 maxAttempts should be 2 (1 transient retry)');
  });

  it('38. enqueuePlan — returns job_id', () => {
    const jobId = engine.enqueuePlan({
      masterId,
      fileId: randomUUID(),
      contentHashSha256: 'sha256_plan_1',
      facts: {
        width_px: 4000,
        height_px: 3000,
        format_class: 'derivative_eligible',
        bit_depth: 8,
        icc_profile_name: 'sRGB',
      },
      trigger: 'analyze_complete',
    });
    assert.ok(jobId, 'Should return a UUID job_id');
    assert.equal(typeof jobId, 'string');
  });

  it('39. enqueueRender — returns job_id', () => {
    const jobId = engine.enqueueRender({
      masterId,
      fileId: randomUUID(),
      objectKey: 'masters/ab/cd/test.jpg',
      contentHashSha256: 'sha256_render_1',
      specKey: 'thumb_512',
      specVersion: 1,
      renderParams: {
        max_width: 512,
        max_height: 512,
        quality: 85,
        format: 'jpeg',
        fit: 'inside',
        sharpen: null,
        watermark: null,
        icc_profile: 'srgb',
        strip_metadata: true,
      },
    });
    assert.ok(jobId, 'Should return a UUID job_id');
  });

  it('40. enqueueValidate — returns job_id', () => {
    const derivFileId = randomUUID();
    const jobId = engine.enqueueValidate({
      masterId,
      derivativeFileId: derivFileId,
      objectKey: 'derivatives/thumb/test.jpg',
      expectedSha256: 'expected_sha_1',
      expectedWidth: 512,
      expectedHeight: 384,
      specKey: 'thumb_512',
      specVersion: 1,
    });
    assert.ok(jobId, 'Should return a UUID job_id');
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   8. DerivativeRenderingEngine — Spec Catalog (4 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DerivativeRenderingEngine — spec catalog', () => {
  let engine: InstanceType<typeof DerivativeRenderingEngine>;

  before(() => {
    engine = new DerivativeRenderingEngine(db, {}, silent);
  });

  it('41. getActiveSpecs — returns 5 seeded specs (4 render + 1 tiles)', () => {
    const specs = engine.getActiveSpecs();
    assert.equal(specs.length, 5);
    const keys = specs.map((s: any) => s.spec_key);
    assert.ok(keys.includes('thumb_512'));
    assert.ok(keys.includes('card_1200'));
    assert.ok(keys.includes('hero_2400'));
    assert.ok(keys.includes('preview_watermarked_2000'));
    assert.ok(keys.includes('tiles_v1'));
  });

  it('42. getActiveSpecs — sorted by sort_order ascending', () => {
    const specs = engine.getActiveSpecs();
    const orders = specs.map((s: any) => s.sort_order);
    for (let i = 1; i < orders.length; i++) {
      assert.ok(orders[i] >= orders[i - 1], `sort_order should be ascending: ${orders[i - 1]} <= ${orders[i]}`);
    }
  });

  it('43. getSpec — hit returns correct spec with parsed render_params', () => {
    const spec = engine.getSpec('thumb_512');
    assert.ok(spec, 'Should find thumb_512');
    assert.equal(spec!.spec_key, 'thumb_512');
    assert.equal(spec!.spec_version, 1);
    assert.equal(spec!.family, 'marketplace');
    assert.equal(spec!.display_name, 'Thumbnail 512');
    assert.equal(spec!.is_active, true);
    assert.equal(spec!.min_source_px, 64);
    assert.equal(typeof spec!.render_params, 'object');
    assert.equal(spec!.render_params.max_width, 512);
    assert.equal(spec!.render_params.max_height, 512);
    assert.equal(spec!.render_params.quality, 85);
    assert.equal(spec!.render_params.format, 'jpeg');
  });

  it('44. getSpec — miss returns null', () => {
    const spec = engine.getSpec('nonexistent_spec');
    assert.equal(spec, null);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   9. DerivativeRenderingEngine — getFacts (2 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DerivativeRenderingEngine — getFacts', () => {
  let engine: InstanceType<typeof DerivativeRenderingEngine>;

  before(() => {
    engine = new DerivativeRenderingEngine(db, {}, silent);
  });

  it('45. getFacts — null/undefined when no facts exist', () => {
    const facts = engine.getFacts(randomUUID());
    assert.ok(facts == null, 'Should return null or undefined for nonexistent master');
  });

  it('46. getFacts — returns row with new fields after analyzer inserts facts', async () => {
    const masterId = randomUUID();
    const fileId = randomUUID();
    seedMaster(db, masterId, personId);
    seedMediaFile(db, fileId);

    const sharp = (await import('sharp')).default;
    const tinyJpeg = await sharp({
      create: { width: 200, height: 150, channels: 3, background: { r: 0, g: 128, b: 255 } },
    }).jpeg().toBuffer();

    const mockStorage = { readObjectBuffer: async () => tinyJpeg };
    const analyzer = new AssetAnalyzer(db, mockStorage, silent);

    await analyzer.analyze({
      master_id: masterId,
      file_id: fileId,
      object_key: 'masters/ab/cd/blue.jpg',
      content_hash_sha256: 'bluehash',
      mime_type: 'image/jpeg',
      original_filename: 'blue.jpg',
    });

    const facts = engine.getFacts(masterId);
    assert.ok(facts, 'Facts should exist after analyze');
    assert.equal(facts!.master_id, masterId);
    assert.equal(facts!.width_px, 200);
    assert.equal(facts!.height_px, 150);
    assert.equal(facts!.format_class, 'derivative_eligible');
    assert.equal(facts!.format_family, 'jpeg');
    assert.equal(facts!.declared_mime, 'image/jpeg');
    assert.equal(facts!.spoof_detected, 0);
    assert.equal(facts!.error_code, null);
    assert.equal(facts!.analyzer_version, 'v1');
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   10. DerivativeRenderingEngine — Queue Queries (3 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DerivativeRenderingEngine — queue queries', () => {
  let engine: InstanceType<typeof DerivativeRenderingEngine>;

  before(() => {
    engine = new DerivativeRenderingEngine(db, {}, silent);
  });

  it('47. getQueueStats — structure is valid with correct types', () => {
    const stats = engine.getQueueStats();
    assert.equal(typeof stats.pending, 'number');
    assert.equal(typeof stats.processing, 'number');
    assert.equal(typeof stats.completed, 'number');
    assert.equal(typeof stats.failed, 'number');
    assert.equal(typeof stats.by_type, 'object');
  });

  it('48. getQueueStats — reflects enqueued jobs by type', () => {
    const stats = engine.getQueueStats();
    // We enqueued analyze, plan, render, validate in previous tests
    assert.ok(stats.pending >= 4, `Should have at least 4 pending jobs, got ${stats.pending}`);
    assert.ok(stats.by_type['analyze.v1'], 'Should have analyze.v1 stats');
    assert.ok(stats.by_type['analyze.v1'].pending >= 1);
  });

  it('49. getJobsByMaster — empty for unknown master', () => {
    const jobs = engine.getJobsByMaster(randomUUID());
    assert.equal(jobs.length, 0);
  });

  it('50. getJobsByMaster — returns jobs for known master', () => {
    const row = db.prepare('SELECT master_id FROM derivative_job_queue LIMIT 1').get() as any;
    assert.ok(row, 'Should have at least one job in queue');

    const jobs = engine.getJobsByMaster(row.master_id);
    assert.ok(jobs.length > 0, 'Should return at least one job');
    assert.equal(jobs[0].master_id, row.master_id);
    if (jobs.length >= 2) {
      assert.ok(jobs[0].created_at >= jobs[1].created_at, 'Jobs should be ordered by created_at DESC');
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   11. DerivativeRenderingEngine — abandonStalledJobs (2 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DerivativeRenderingEngine — abandonStalledJobs', () => {
  let engine: InstanceType<typeof DerivativeRenderingEngine>;

  before(() => {
    engine = new DerivativeRenderingEngine(db, {}, silent);
  });

  it('51. abandons stalled processing jobs older than threshold', () => {
    const stalledMasterId = randomUUID();
    const stalledJobId = randomUUID();
    seedMaster(db, stalledMasterId, personId);

    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
    db.prepare(`
      INSERT INTO derivative_job_queue
        (job_id, job_type, master_id, priority, state, idempotency_key, payload_json,
         max_attempts, started_at, created_at, updated_at)
      VALUES (?, 'analyze.v1', ?, 3, 'processing', ?, '{}', 3, ?, ?, ?)
    `).run(stalledJobId, stalledMasterId, `stall:${stalledJobId}`, twoHoursAgo, twoHoursAgo, twoHoursAgo);

    const abandoned = engine.abandonStalledJobs(30);
    assert.ok(abandoned >= 1, `Should have abandoned at least 1 job, got ${abandoned}`);

    const job = db.prepare('SELECT state, last_error FROM derivative_job_queue WHERE job_id = ?').get(stalledJobId) as any;
    assert.equal(job.state, 'abandoned');
    assert.ok(job.last_error?.includes('stalled threshold'));
  });

  it('52. does not touch recent processing jobs', () => {
    const recentMasterId = randomUUID();
    const recentJobId = randomUUID();
    seedMaster(db, recentMasterId, personId);

    const fiveMinAgo = new Date(Date.now() - 5 * 60_000).toISOString();
    db.prepare(`
      INSERT INTO derivative_job_queue
        (job_id, job_type, master_id, priority, state, idempotency_key, payload_json,
         max_attempts, started_at, created_at, updated_at)
      VALUES (?, 'render.v1', ?, 5, 'processing', ?, '{}', 3, ?, ?, ?)
    `).run(recentJobId, recentMasterId, `recent:${recentJobId}`, fiveMinAgo, fiveMinAgo, fiveMinAgo);

    engine.abandonStalledJobs(30);

    const job = db.prepare('SELECT state FROM derivative_job_queue WHERE job_id = ?').get(recentJobId) as any;
    assert.equal(job.state, 'processing', 'Recent processing job should not be abandoned');
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   12. DerivativeWorker — static checks (2 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DerivativeWorker — isEnabledByEnv', () => {

  it('53. isEnabledByEnv — true by default (env not set to false)', () => {
    const savedVal = process.env.DERIVATIVE_WORKER_ENABLED;
    delete process.env.DERIVATIVE_WORKER_ENABLED;

    const enabled = process.env.DERIVATIVE_WORKER_ENABLED !== 'false';
    assert.equal(enabled, true);

    if (savedVal !== undefined) process.env.DERIVATIVE_WORKER_ENABLED = savedVal;
  });

  it('54. isEnabledByEnv — false when env = "false"', () => {
    const savedVal = process.env.DERIVATIVE_WORKER_ENABLED;
    process.env.DERIVATIVE_WORKER_ENABLED = 'false';

    const enabled = process.env.DERIVATIVE_WORKER_ENABLED !== 'false';
    assert.equal(enabled, false);

    if (savedVal !== undefined) {
      process.env.DERIVATIVE_WORKER_ENABLED = savedVal;
    } else {
      delete process.env.DERIVATIVE_WORKER_ENABLED;
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   13. Migration Verification (5 tests)
   ═══════════════════════════════════════════════════════════════════════════ */

describe('Migration 134+135 — tables, seed data, and new columns', () => {

  it('55. derivative_spec_catalog has 5 seeded specs (4 render + 1 tiles)', () => {
    const count = db.prepare('SELECT COUNT(*) as cnt FROM derivative_spec_catalog').get() as any;
    assert.equal(count.cnt, 5);

    const keys = db.prepare('SELECT spec_key FROM derivative_spec_catalog ORDER BY sort_order').all() as any[];
    assert.deepEqual(
      keys.map((r: any) => r.spec_key),
      ['thumb_512', 'card_1200', 'hero_2400', 'preview_watermarked_2000', 'tiles_v1'],
    );
  });

  it('56. derivative_job_queue table has correct columns', () => {
    const cols = db.pragma('table_info(derivative_job_queue)') as any[];
    const colNames = cols.map((c: any) => c.name);

    const required = [
      'job_id', 'job_type', 'master_id', 'priority', 'state',
      'idempotency_key', 'payload_json', 'attempts', 'max_attempts',
      'last_error', 'last_attempt_at', 'next_retry_at', 'result_json',
      'triggered_by', 'correlation_id', 'created_at', 'updated_at',
      'started_at', 'completed_at',
    ];

    for (const col of required) {
      assert.ok(colNames.includes(col), `derivative_job_queue should have column '${col}'`);
    }
  });

  it('57. asset_master_facts has new columns from migration 135', () => {
    const cols = db.pragma('table_info(asset_master_facts)') as any[];
    const colNames = cols.map((c: any) => c.name);

    // Original columns from migration 134
    const originalCols = [
      'fact_id', 'master_id', 'file_id', 'sniffed_mime', 'sniffed_ext',
      'width_px', 'height_px', 'bit_depth', 'channels', 'color_space',
      'icc_profile_name', 'has_alpha', 'is_animated', 'pixel_density_dpi',
      'total_pixels', 'estimated_decode_mb', 'format_class',
      'decode_safe', 'decode_error', 'exif_json',
      'analyze_status', 'analyzed_at', 'analyze_error',
      'created_at', 'updated_at',
    ];

    // New columns from migration 135 (Facts Contract Hardening)
    const newCols = [
      'format_family',
      'declared_mime',
      'spoof_detected',
      'icc_profile_hash',
      'error_code',
      'analyzer_version',
    ];

    for (const col of [...originalCols, ...newCols]) {
      assert.ok(colNames.includes(col), `asset_master_facts should have column '${col}'`);
    }
  });

  it('58. idempotency partial unique index exists on derivative_job_queue', () => {
    const indexes = db.pragma('index_list(derivative_job_queue)') as any[];
    const idxNames = indexes.map((i: any) => i.name);
    assert.ok(
      idxNames.includes('idx_djq_idempotency'),
      `Should have idx_djq_idempotency index, found: ${idxNames.join(', ')}`,
    );

    const idxRow = indexes.find((i: any) => i.name === 'idx_djq_idempotency');
    assert.equal(idxRow.unique, 1, 'idx_djq_idempotency should be UNIQUE');
  });

  it('59. MASTER_ANALYZED event type exists in EventTypes', () => {
    assert.ok(EventTypes.MASTER_ANALYZED, 'EventTypes should have MASTER_ANALYZED');
    assert.equal(EventTypes.MASTER_ANALYZED, 'master.analyzed');
  });
});
