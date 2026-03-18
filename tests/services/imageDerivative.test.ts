import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { ImageDerivativeService } from '../../dist-app/services/imageDerivative.js';

process.env.NODE_ENV = 'test';

describe('ImageDerivativeService', () => {
  let db: any;
  let service: ImageDerivativeService;

  before(() => {
    db = migrate();

    const now = new Date().toISOString();

    // Seed FK dependency: master_assets
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('deriv-master-1', 'Derivative Test Art', 'artist1', 'era1',
               'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('e'.repeat(64), now, now);

    // Seed source media file
    db.prepare(
      `INSERT OR IGNORE INTO media_files
        (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
       VALUES ('deriv-source-1', 'original.tiff', 'original.tiff', 'image/tiff', 50000000, '/tmp/original.tiff', ?)`
    ).run(now);

    // Seed derivative media file
    db.prepare(
      `INSERT OR IGNORE INTO media_files
        (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
       VALUES ('deriv-thumb-file-1', 'thumb.jpg', 'thumb.jpg', 'image/jpeg', 50000, '/tmp/thumb.jpg', ?)`
    ).run(now);

    // Seed image_derivative record
    db.prepare(
      `INSERT INTO image_derivative (
        derivative_id, master_id, source_file_id, derivative_type,
        file_id, width, height, file_size_bytes,
        generated_at, generator, generation_params
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)`
    ).run(
      'deriv-1', 'deriv-master-1', 'deriv-source-1', 'thumbnail',
      'deriv-thumb-file-1', 400, 400, 50000,
      'sharp', JSON.stringify({ maxWidth: 400, maxHeight: 400, quality: 85, format: 'jpeg' })
    );

    service = new ImageDerivativeService(db, '/tmp/derivatives');
  });

  it('should return derivative by type', () => {
    const result = service.getDerivative('deriv-master-1', 'thumbnail');
    assert.ok(result, 'Expected a non-null derivative');
    assert.equal(result.derivative_id, 'deriv-1');
    assert.equal(result.master_id, 'deriv-master-1');
    assert.equal(result.width, 400);
    assert.equal(result.height, 400);
    assert.equal(result.derivative_type, 'thumbnail');
  });

  it('should return all derivatives for a master', () => {
    const results = service.getAllDerivatives('deriv-master-1');
    assert.ok(Array.isArray(results), 'Expected an array');
    assert.ok(results.length >= 1, 'Expected at least 1 derivative');
  });

  it('should return null for non-existent derivative', () => {
    const result = service.getDerivative('nonexistent', 'thumbnail');
    assert.ok(result === null || result === undefined, 'Expected null or undefined for non-existent master');
  });

  it('should return derivative stats', () => {
    const stats = service.getDerivativeStats();
    assert.ok(typeof stats.total === 'number' && stats.total >= 1, 'Expected total >= 1');
    assert.ok(typeof stats.by_type === 'object' && stats.by_type !== null, 'Expected by_type to be an object');
    assert.ok(typeof stats.total_size_bytes === 'number' && stats.total_size_bytes >= 0, 'Expected total_size_bytes >= 0');
  });
});
