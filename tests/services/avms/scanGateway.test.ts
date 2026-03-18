import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../../dist-app/db/migrate.js';
import { ScanGateway } from '../../../dist-app/src/services/avms/scanGateway.js';
import { NSFWDetector } from '../../../dist-app/src/services/avms/nsfwDetector.js';
import { LogoDetector } from '../../../dist-app/src/services/avms/logoDetector.js';
import { CharacterDetector } from '../../../dist-app/src/services/avms/characterDetector.js';

const silent = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
let db: any;
let gateway: ScanGateway;
let nsfwDetector: NSFWDetector;
let logoDetector: LogoDetector;
let charDetector: CharacterDetector;

before(() => {
  process.env.NODE_ENV = 'test';
  delete process.env.AVMS_NSFW_API_URL;
  db = migrate();
  db.pragma('foreign_keys = OFF');
  nsfwDetector = new NSFWDetector(silent);
  logoDetector = new LogoDetector(silent);
  charDetector = new CharacterDetector(silent);
  gateway = new ScanGateway(db, silent, nsfwDetector, logoDetector, charDetector);
});

after(() => { db?.close(); });

describe('ScanGateway', () => {
  it('scan creates result record', async () => {
    const result = await gateway.scanUpload('/tmp/test-image.png', 'user-1', 'asset-1');
    assert.ok(result);
    assert.ok(result.scan_id);
    assert.equal(result.upload_path, '/tmp/test-image.png');
    assert.equal(result.uploader_id, 'user-1');
    assert.equal(result.asset_id, 'asset-1');
    assert.equal(result.decision, 'pending_scan');
  });

  it('NSFW score stored from detector', async () => {
    const result = await gateway.scanUpload('/tmp/test-image.png');
    assert.ok(result);
    // Stub returns 0.05
    assert.equal(result.nsfw_score, 0.05);
  });

  it('all 3 detectors called (nsfw returns score, logo/character return 0)', async () => {
    const result = await gateway.scanUpload('/tmp/test-image.png');
    assert.equal(result.nsfw_score, 0.05);       // stub nsfw score
    assert.equal(result.logo_score, 0);           // stub logo returns 0
    assert.equal(result.character_score, 0);      // stub character returns 0
  });

  it('perceptual hash generated for real file', async () => {
    // Write a temp file so perceptual hash can be generated
    const fs = await import('fs');
    const path = '/tmp/avms-test-hash-image.png';
    fs.writeFileSync(path, 'fake-image-data-for-hash');
    const result = await gateway.scanUpload(path);
    assert.ok(result.perceptual_hash);
    assert.equal(result.perceptual_hash.length, 16);
    fs.unlinkSync(path);
  });

  it('getScanResult returns result by ID', async () => {
    const created = await gateway.scanUpload('/tmp/test-image.png');
    const fetched = gateway.getScanResult(created.scan_id);
    assert.ok(fetched);
    assert.equal(fetched.scan_id, created.scan_id);
    assert.equal(fetched.upload_path, '/tmp/test-image.png');
  });
});
