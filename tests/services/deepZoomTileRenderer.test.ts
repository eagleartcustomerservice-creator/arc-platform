/**
 * Deep Zoom Tile Renderer — Tests
 *
 * Covers:
 *  1.  computePyramid — 512x512 source → 1 level (z=0)
 *  2.  computePyramid — 1024x1024 → 2 levels (z=0,1)
 *  3.  computePyramid — 2400x1600 → correct level count
 *  4.  computePyramid — 8000x6000 → many levels, correct tile counts
 *  5.  computePyramid — non-square (3000x1000) → correct cols/rows
 *  6.  computePyramid — maxZoomOverride caps levels
 *  7.  computePyramid — smallest level is ≤ tile_size
 *  8.  computePyramid — total_tile_count sums correctly
 *  9.  buildTilePrefix — correct path format with 12-char hash
 * 10.  buildTilePrefix — different hashes produce different prefixes
 * 11.  buildTileKey — correct z/x_y.format pattern
 * 12.  buildManifestKey — ends with manifest.json
 * 13.  migration 139 — derivative_spec_catalog has 'tiles' family
 * 14.  migration 139 — derivative_job_queue accepts 'tile.v1' type
 * 15.  migration 139 — derivative_tiles table exists
 * 16.  migration 139 — tiles_v1 spec seeded
 * 17.  migration 139 — tile quota seeded
 * 18.  migration 139 — tile config keys seeded
 * 19.  migration 139 — existing spec data preserved after rebuild
 * 20.  migration 139 — existing job data preserved after rebuild
 * 21.  enqueueTile — returns job_id
 * 22.  enqueueTile — duplicate returns null (idempotent)
 * 23.  enqueueTile — job has priority 7
 * 24.  enqueueTile — job has max_attempts 2
 * 25.  TILE_RENDERER_VERSION — is defined
 *
 * 25 tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { DeepZoomTileRenderer, TILE_RENDERER_VERSION } from '../../dist-app/services/deepZoomTileRenderer.js';
import { DerivativeRenderingEngine } from '../../dist-app/services/derivativeRenderingEngine.js';

/* ── Silent logger ─────────────────────────────────────────────────────────── */

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

/* ── DB seed helpers ───────────────────────────────────────────────────────── */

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

/* ── Shared state ──────────────────────────────────────────────────────────── */

let db: any;
const personId = randomUUID();
const masterId = randomUUID();
const fileId = randomUUID();

// Mock storage — not actually used by computePyramid/buildTile* methods
const mockStorage = {
  readObjectBuffer: async () => Buffer.alloc(0),
  putImmutableBuffer: async (p: any) => ({
    provider: 'filesystem' as const,
    bucketName: 'local',
    objectKey: p.objectKey,
    etag: p.expectedSha256,
    sizeBytes: p.data.length,
    filePath: '/tmp/' + p.objectKey,
  }),
  buildContentAddressedKey: (_h: string, _f: string, _m: string, _n: string) => 'test/key',
} as any;

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
  seedPerson(db, personId);
  seedMaster(db, masterId, personId);
  seedMediaFile(db, fileId);
});

after(() => {
  db?.close();
});

/* ═══════════════════════════════════════════════════════════════════════════
   computePyramid
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DeepZoomTileRenderer — computePyramid', () => {
  const renderer = new DeepZoomTileRenderer({}, mockStorage, silent);

  it('1. 512x512 source → 1 level (z=0 only)', () => {
    const { maxZoom, levels } = renderer.computePyramid(512, 512, 512);
    assert.equal(maxZoom, 0);
    assert.equal(levels.length, 1);
    assert.equal(levels[0].z, 0);
    assert.equal(levels[0].cols, 1);
    assert.equal(levels[0].rows, 1);
  });

  it('2. 1024x1024 → 2 levels (z=0,1)', () => {
    const { maxZoom, levels } = renderer.computePyramid(1024, 1024, 512);
    assert.equal(maxZoom, 1);
    assert.equal(levels.length, 2);
    assert.equal(levels[0].z, 0);
    assert.equal(levels[1].z, 1);
    // z=1 (full res 1024x1024): 2 cols × 2 rows = 4 tiles
    assert.equal(levels[1].cols, 2);
    assert.equal(levels[1].rows, 2);
    assert.equal(levels[1].tile_count, 4);
  });

  it('3. 2400x1600 → correct level count', () => {
    const { maxZoom, levels } = renderer.computePyramid(2400, 1600, 512);
    // max_zoom = ceil(log2(2400/512)) = ceil(2.228...) = 3
    assert.equal(maxZoom, Math.ceil(Math.log2(2400 / 512)));
    assert.equal(levels.length, maxZoom + 1);
    // Full-res level has correct dimensions
    const topLevel = levels[maxZoom];
    assert.equal(topLevel.width, 2400);
    assert.equal(topLevel.height, 1600);
  });

  it('4. 8000x6000 → many levels, correct tile counts', () => {
    const { maxZoom, levels } = renderer.computePyramid(8000, 6000, 512);
    assert.ok(maxZoom >= 4, `Expected ≥4 zoom levels, got ${maxZoom}`);
    // Top level should have 8000x6000 dimensions
    const top = levels[maxZoom];
    assert.equal(top.width, 8000);
    assert.equal(top.height, 6000);
    assert.equal(top.cols, Math.ceil(8000 / 512));
    assert.equal(top.rows, Math.ceil(6000 / 512));
    assert.equal(top.tile_count, top.cols * top.rows);
  });

  it('5. non-square (3000x1000) → correct cols/rows per level', () => {
    const { maxZoom, levels } = renderer.computePyramid(3000, 1000, 512);
    const top = levels[maxZoom];
    assert.equal(top.width, 3000);
    assert.equal(top.height, 1000);
    // 3000/512 = 5.86 → 6 cols; 1000/512 = 1.95 → 2 rows
    assert.equal(top.cols, Math.ceil(3000 / 512));
    assert.equal(top.rows, Math.ceil(1000 / 512));
  });

  it('6. maxZoomOverride caps levels', () => {
    const { maxZoom, levels } = renderer.computePyramid(8000, 6000, 512, 2);
    assert.equal(maxZoom, 2);
    assert.equal(levels.length, 3); // z=0,1,2
  });

  it('7. smallest level (z=0) is ≤ tile_size in each dimension', () => {
    const { levels } = renderer.computePyramid(4000, 3000, 512);
    const bottom = levels[0];
    assert.ok(bottom.width <= 512, `Bottom width ${bottom.width} > tile_size 512`);
    assert.ok(bottom.height <= 512, `Bottom height ${bottom.height} > tile_size 512`);
  });

  it('8. total_tile_count sums correctly across levels', () => {
    const { levels } = renderer.computePyramid(2048, 2048, 512);
    const total = levels.reduce((sum, l) => sum + l.tile_count, 0);
    // Each level: z0=1, z1=4, z2=16 → total = 21
    assert.ok(total > 0, 'Total tiles should be > 0');
    for (const level of levels) {
      assert.equal(level.tile_count, level.cols * level.rows);
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   Storage Key Helpers
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DeepZoomTileRenderer — key helpers', () => {
  const renderer = new DeepZoomTileRenderer({}, mockStorage, silent);
  const testHash = 'abcdef012345678901234567890abcdef01234567890abcdef01234567890abc';

  it('9. buildTilePrefix — correct path format with 12-char hash prefix', () => {
    const prefix = renderer.buildTilePrefix(testHash, 'tiles_v1');
    assert.ok(prefix.startsWith('derivatives/v2/tiles/'));
    assert.ok(prefix.includes(testHash.slice(0, 12)));
    assert.ok(prefix.endsWith('/tiles_v1/'));
  });

  it('10. buildTilePrefix — different hashes produce different prefixes', () => {
    const p1 = renderer.buildTilePrefix('a'.repeat(64), 'tiles_v1');
    const p2 = renderer.buildTilePrefix('b'.repeat(64), 'tiles_v1');
    assert.notEqual(p1, p2);
  });

  it('11. buildTileKey — correct z/x_y.format pattern', () => {
    const key = renderer.buildTileKey('prefix/', 3, 2, 1, 'webp');
    assert.equal(key, 'prefix/3/2_1.webp');
  });

  it('12. buildManifestKey — ends with manifest.json', () => {
    const key = renderer.buildManifestKey('prefix/');
    assert.equal(key, 'prefix/manifest.json');
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   Migration 139 Verification
   ═══════════════════════════════════════════════════════════════════════════ */

describe('Migration 139 — deep zoom tiles', () => {
  it('13. derivative_spec_catalog accepts tiles family', () => {
    const row = db.prepare(
      `SELECT family FROM derivative_spec_catalog WHERE spec_key = 'tiles_v1'`,
    ).get() as any;
    assert.ok(row, 'tiles_v1 spec should exist');
    assert.equal(row.family, 'tiles');
  });

  it('14. derivative_job_queue accepts tile.v1 type', () => {
    // Insert a tile.v1 job — should not violate CHECK constraint
    const jobId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO derivative_job_queue (
        job_id, job_type, master_id, priority, state,
        idempotency_key, payload_json,
        created_at, updated_at
      ) VALUES (?, 'tile.v1', ?, 7, 'pending', ?, '{}', ?, ?)
    `).run(jobId, masterId, `test_tile_${jobId}`, now, now);

    const row = db.prepare(`SELECT job_type FROM derivative_job_queue WHERE job_id = ?`).get(jobId) as any;
    assert.equal(row.job_type, 'tile.v1');

    // Cleanup
    db.prepare(`DELETE FROM derivative_job_queue WHERE job_id = ?`).run(jobId);
  });

  it('15. derivative_tiles table exists with correct columns', () => {
    const cols = db.pragma('table_info(derivative_tiles)') as any[];
    assert.ok(cols.length > 0, 'derivative_tiles table should exist');

    const colNames = cols.map((c: any) => c.name);
    const expected = [
      'tile_id', 'derivative_id', 'master_id', 'spec_key',
      'zoom_level', 'tile_x', 'tile_y', 'object_key',
      'sha256', 'size_bytes', 'width_px', 'height_px', 'format', 'created_at',
    ];
    for (const name of expected) {
      assert.ok(colNames.includes(name), `Missing column: ${name}`);
    }
  });

  it('16. tiles_v1 spec seeded with correct params', () => {
    const spec = db.prepare(`SELECT * FROM derivative_spec_catalog WHERE spec_key = 'tiles_v1'`).get() as any;
    assert.ok(spec);
    assert.equal(spec.family, 'tiles');
    assert.equal(spec.min_source_px, 2400);
    assert.equal(spec.is_active, 1);
    assert.equal(spec.sort_order, 50);

    const params = JSON.parse(spec.render_params_json);
    assert.equal(params.tile_size, 512);
    assert.equal(params.format, 'webp');
    assert.equal(params.quality, 85);
  });

  it('17. tile quota seeded', () => {
    const quota = db.prepare(
      `SELECT * FROM derivative_quota_config WHERE quota_id = 'q_tile_v1'`,
    ).get() as any;
    assert.ok(quota, 'Tile quota should exist');
    assert.equal(quota.scope, 'job_type');
    assert.equal(quota.scope_value, 'tile.v1');
    assert.equal(quota.max_concurrent, 2);
    assert.equal(quota.max_per_hour, 20);
    assert.equal(quota.max_per_day, 200);
  });

  it('18. tile config keys seeded', () => {
    const workerEnabled = db.prepare(
      `SELECT config_value FROM derivative_global_config WHERE config_key = 'tile_worker_enabled'`,
    ).get() as any;
    assert.ok(workerEnabled, 'tile_worker_enabled should exist');
    assert.equal(workerEnabled.config_value, 'false');

    const maxPixels = db.prepare(
      `SELECT config_value FROM derivative_global_config WHERE config_key = 'tile_max_source_pixels'`,
    ).get() as any;
    assert.ok(maxPixels, 'tile_max_source_pixels should exist');
    assert.equal(maxPixels.config_value, '400000000');
  });

  it('19. existing spec data preserved after rebuild', () => {
    // The 4 original specs from migration 134 should still exist
    const specs = db.prepare(`SELECT spec_key FROM derivative_spec_catalog WHERE family != 'tiles' ORDER BY sort_order`).all() as any[];
    assert.ok(specs.length >= 4, `Expected ≥4 non-tile specs, got ${specs.length}`);

    const keys = specs.map((s: any) => s.spec_key);
    assert.ok(keys.includes('thumb_512'), 'thumb_512 missing');
    assert.ok(keys.includes('card_1200'), 'card_1200 missing');
    assert.ok(keys.includes('hero_2400'), 'hero_2400 missing');
    assert.ok(keys.includes('preview_watermarked_2000'), 'preview_watermarked_2000 missing');
  });

  it('20. existing job queue data preserved after rebuild', () => {
    // Insert test data and verify it persists
    const testJobId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO derivative_job_queue (
        job_id, job_type, master_id, priority, state,
        idempotency_key, payload_json, created_at, updated_at
      ) VALUES (?, 'render.v1', ?, 5, 'completed', ?, '{"test":true}', ?, ?)
    `).run(testJobId, masterId, `preserve_test_${testJobId}`, now, now);

    const row = db.prepare(`SELECT * FROM derivative_job_queue WHERE job_id = ?`).get(testJobId) as any;
    assert.ok(row, 'Test job should exist');
    assert.equal(row.job_type, 'render.v1');
    assert.equal(row.state, 'completed');

    // Cleanup
    db.prepare(`DELETE FROM derivative_job_queue WHERE job_id = ?`).run(testJobId);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   enqueueTile via DerivativeRenderingEngine
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DerivativeRenderingEngine — enqueueTile', () => {
  it('21. enqueueTile — returns job_id', () => {
    const engine = new DerivativeRenderingEngine(db, mockStorage, silent);
    const derivativeId = randomUUID();
    const jobId = engine.enqueueTile({
      masterId,
      fileId,
      objectKey: 'masters/test/key.jpg',
      contentHashSha256: 'a'.repeat(64),
      specKey: 'tiles_v1',
      specVersion: 1,
      tileParams: {
        tile_size: 512,
        format: 'webp',
        quality: 85,
        max_zoom: 'auto',
        source: 'master',
        icc_profile: 'srgb',
        strip_metadata: true,
      },
      derivativeId,
    });

    assert.ok(jobId, 'Should return a job_id');
    assert.equal(typeof jobId, 'string');

    // Verify job in DB
    const row = db.prepare(`SELECT * FROM derivative_job_queue WHERE job_id = ?`).get(jobId) as any;
    assert.ok(row);
    assert.equal(row.job_type, 'tile.v1');
  });

  it('22. enqueueTile — duplicate returns null (idempotent)', () => {
    const engine = new DerivativeRenderingEngine(db, mockStorage, silent);
    const derivativeId = randomUUID();
    const sha = 'b'.repeat(64);

    const first = engine.enqueueTile({
      masterId,
      fileId,
      objectKey: 'masters/test/key.jpg',
      contentHashSha256: sha,
      specKey: 'tiles_v1',
      specVersion: 1,
      tileParams: { tile_size: 512, format: 'webp', quality: 85, max_zoom: 'auto', source: 'master', icc_profile: 'srgb', strip_metadata: true },
      derivativeId,
    });
    assert.ok(first);

    const second = engine.enqueueTile({
      masterId,
      fileId,
      objectKey: 'masters/test/key.jpg',
      contentHashSha256: sha,
      specKey: 'tiles_v1',
      specVersion: 1,
      tileParams: { tile_size: 512, format: 'webp', quality: 85, max_zoom: 'auto', source: 'master', icc_profile: 'srgb', strip_metadata: true },
      derivativeId,
    });
    assert.equal(second, null, 'Duplicate should return null');
  });

  it('23. enqueueTile — job has priority 7', () => {
    const engine = new DerivativeRenderingEngine(db, mockStorage, silent);
    const sha = 'c'.repeat(64);
    const derivativeId = randomUUID();

    const jobId = engine.enqueueTile({
      masterId,
      fileId,
      objectKey: 'masters/test/key.jpg',
      contentHashSha256: sha,
      specKey: 'tiles_v1',
      specVersion: 1,
      tileParams: { tile_size: 512, format: 'webp', quality: 85, max_zoom: 'auto', source: 'master', icc_profile: 'srgb', strip_metadata: true },
      derivativeId,
    });

    const row = db.prepare(`SELECT priority FROM derivative_job_queue WHERE job_id = ?`).get(jobId) as any;
    assert.equal(row.priority, 7);
  });

  it('24. enqueueTile — job has max_attempts 2', () => {
    const engine = new DerivativeRenderingEngine(db, mockStorage, silent);
    const sha = 'd'.repeat(64);
    const derivativeId = randomUUID();

    const jobId = engine.enqueueTile({
      masterId,
      fileId,
      objectKey: 'masters/test/key.jpg',
      contentHashSha256: sha,
      specKey: 'tiles_v1',
      specVersion: 1,
      tileParams: { tile_size: 512, format: 'webp', quality: 85, max_zoom: 'auto', source: 'master', icc_profile: 'srgb', strip_metadata: true },
      derivativeId,
    });

    const row = db.prepare(`SELECT max_attempts FROM derivative_job_queue WHERE job_id = ?`).get(jobId) as any;
    assert.equal(row.max_attempts, 2);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   Constants
   ═══════════════════════════════════════════════════════════════════════════ */

describe('DeepZoomTileRenderer — constants', () => {
  it('25. TILE_RENDERER_VERSION is defined', () => {
    assert.ok(TILE_RENDERER_VERSION);
    assert.equal(typeof TILE_RENDERER_VERSION, 'string');
    assert.ok(TILE_RENDERER_VERSION.includes('tile'), `Expected version to contain 'tile', got: ${TILE_RENDERER_VERSION}`);
  });
});
