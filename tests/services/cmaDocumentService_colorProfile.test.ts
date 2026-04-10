// tests/services/cmaDocumentService_colorProfile.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { CmaDocumentService } from '../../src/services/cmaDocumentService.ts';
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

function buildTestDb() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = OFF');
  const migDir = join(process.cwd(), 'db/migrations');
  readdirSync(migDir)
    .filter(f => /^4[34]\d_cma|^44[0-9]_cma|^4[45]\d_cma/.test(f))
    .sort()
    .forEach(f => db.exec(readFileSync(join(migDir, f), 'utf8')));
  return db;
}

describe('CmaDocumentService — color profile', () => {
  let db: ReturnType<typeof buildTestDb>;
  let svc: CmaDocumentService;

  before(() => { db = buildTestDb(); svc = new CmaDocumentService(db, { info: () => {} } as any); });
  after(() => db.close());

  it('createDocument defaults color_profile to sRGB', () => {
    const doc = svc.createDocument({ owner_person_id: 'p1', title: 'Test' });
    assert.equal(doc.color_profile, 'sRGB');
    assert.equal(doc.color_profile_icc_path, null);
  });

  it('createDocument accepts custom color_profile', () => {
    const doc = svc.createDocument({
      owner_person_id: 'p1',
      title: 'Print Accurate',
      color_profile: 'USWebCoatedSWOP',
    });
    assert.equal(doc.color_profile, 'USWebCoatedSWOP');
  });

  it('updateDocument can change color_profile', () => {
    const doc = svc.createDocument({ owner_person_id: 'p1', title: 'ICC Test' });
    const updated = svc.updateDocument(doc.doc_id, {
      color_profile: 'AdobeRGB',
      color_profile_icc_path: '/icc/adobe-rgb.icc',
    });
    assert.equal(updated.color_profile, 'AdobeRGB');
    assert.equal(updated.color_profile_icc_path, '/icc/adobe-rgb.icc');
  });
});
