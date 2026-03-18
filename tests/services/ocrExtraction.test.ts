import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { OCRExtractionService } from '../../dist-app/services/ocrExtraction.js';

describe('OCRExtractionService', () => {
  let db;
  let service;
  let extractionId;

  before(async () => {
    process.env.NODE_ENV = 'test';
    delete process.env.OCR_PROVIDER;
    db = migrate();
    service = new OCRExtractionService(db);

    // Seed FK dependencies: master_assets and media_files
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
        (master_id, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, asset_kind, created_at, updated_at)
       VALUES ('ocr-master-1', 'OCR Test Art', 'artist1', 'era1',
               'captured', 'active_circulation', ?, 'master_capture', ?, ?)`
    ).run('b'.repeat(64), now, now);

    db.prepare(
      `INSERT OR IGNORE INTO media_files
        (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path, uploaded_at)
       VALUES ('ocr-file-1', 'test.png', 'test.png', 'image/png', 1024, '/tmp/test.png', ?)`
    ).run(now);

    extractionId = await service.extractText('ocr-master-1', 'ocr-file-1', '/tmp/test.png');
  });

  it('should extract text in disabled mode and return extraction ID', () => {
    assert.equal(typeof extractionId, 'string');
    assert.ok(extractionId.length > 0);

    const extraction = service.getExtraction('ocr-master-1');
    assert.notEqual(extraction, null);
    assert.equal(extraction.ocr_provider, 'disabled');
    assert.equal(extraction.full_text, null);
    assert.equal(extraction.confidence, null);
    assert.equal(extraction.master_id, 'ocr-master-1');
  });

  it('should convert extraction to metadata', () => {
    const metadata = service.ocrToMetadata(extractionId);
    assert.ok(metadata.ocr);
    assert.equal(metadata.ocr.provider, 'disabled');
    assert.equal(metadata.ocr.language, 'eng');
    assert.equal(metadata.ocr.full_text, '');
    assert.equal(metadata.ocr.confidence, null);
  });

  it('should return null for non-existent master', () => {
    const result = service.getExtraction('nonexistent');
    assert.equal(result, null);
  });

  it('should return OCR stats', () => {
    const stats = service.getOCRStats();
    assert.ok(stats.total_extractions >= 1);
    assert.equal(typeof stats.avg_processing_time_ms, 'number');
    assert.ok(stats.by_provider.disabled >= 1);
  });
});
