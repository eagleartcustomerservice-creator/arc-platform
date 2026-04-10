// tests/services/cmaAssetService.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CmaAssetService } from '../../src/services/cmaAssetService.ts';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

function buildTestDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = OFF');
  const migDir = join(process.cwd(), 'db/migrations');
  readdirSync(migDir)
    .filter(f => /^44[0-9]_cma|^4[45]\d_cma/.test(f))
    .sort()
    .forEach(f => db.exec(readFileSync(join(migDir, f), 'utf8')));
  return db;
}

describe('CmaAssetService', () => {
  let db: ReturnType<typeof buildTestDb>;
  let svc: CmaAssetService;

  before(() => { db = buildTestDb(); svc = new CmaAssetService(db); });
  after(() => db.close());

  it('creates and retrieves a texture asset', () => {
    const asset = svc.createTextureAsset({
      name: 'Canvas Weave',
      category: 'canvas',
      file_path: '/assets/textures/canvas-weave.png',
      is_builtin: true,
    });
    assert.ok(asset.asset_id);
    assert.equal(asset.name, 'Canvas Weave');
    assert.equal(asset.category, 'canvas');
  });

  it('lists texture assets filtered by category', () => {
    svc.createTextureAsset({ name: 'Cold Press', category: 'paper', file_path: '/a.png', is_builtin: true });
    svc.createTextureAsset({ name: 'Rough Charcoal', category: 'grain', file_path: '/b.png', is_builtin: true });
    const paper = svc.listTextureAssets({ category: 'paper' });
    assert.ok(paper.every(a => a.category === 'paper'));
    assert.ok(paper.length >= 1);
  });

  it('creates and retrieves an ICC profile asset', () => {
    const icc = svc.createIccProfile({
      name: 'ProPhoto RGB',
      profile_key: 'ProPhotoRGB',
      file_path: '/assets/icc/ProPhotoRGB.icc',
      is_builtin: true,
    });
    assert.ok(icc.profile_id);
    assert.equal(icc.profile_key, 'ProPhotoRGB');
  });

  it('lists ICC profiles (includes built-in seeds)', () => {
    const profiles = svc.listIccProfiles();
    assert.ok(profiles.length >= 1);
  });
});
