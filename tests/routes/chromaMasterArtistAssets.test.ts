// tests/routes/chromaMasterArtistAssets.test.ts
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import Database from 'better-sqlite3';
import { chromaMasterArtistAssetsRoutes } from '../../src/routes/chromaMasterArtistAssets.ts';
import { CmaAssetService } from '../../src/services/cmaAssetService.ts';
import { CmaDocumentService } from '../../src/services/cmaDocumentService.ts';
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

describe('chromaMasterArtistAssetsRoutes', () => {
  let app: ReturnType<typeof Fastify>;
  let db: ReturnType<typeof buildTestDb>;

  before(async () => {
    db = buildTestDb();
    app = Fastify();
    app.decorate('db', db);
    app.decorate('cmaAssetService', new CmaAssetService(db));
    app.decorate('cmaDocumentService', new CmaDocumentService(db, { info: () => {} } as any));
    await app.register(chromaMasterArtistAssetsRoutes);
    await app.ready();
  });

  after(() => app.close());

  it('GET /chroma-artist/assets/textures returns empty array initially', async () => {
    const res = await app.inject({ method: 'GET', url: '/chroma-artist/assets/textures' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.ok);
    assert.ok(Array.isArray(body.data));
  });

  it('GET /chroma-artist/assets/textures?category=paper filters by category', async () => {
    const svc = new CmaAssetService(db);
    svc.createTextureAsset({ name: 'Test Paper', category: 'paper', file_path: '/a.png', is_builtin: true });

    const res = await app.inject({ method: 'GET', url: '/chroma-artist/assets/textures?category=paper' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.some((a: any) => a.name === 'Test Paper'));
  });

  it('GET /chroma-artist/assets/icc-profiles returns built-in profiles', async () => {
    const res = await app.inject({ method: 'GET', url: '/chroma-artist/assets/icc-profiles' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.data.some((p: any) => p.profile_key === 'sRGB'));
  });

  it('PATCH /chroma-artist/documents/:docId/color-profile updates the profile', async () => {
    db.prepare(`INSERT INTO cma_documents
      (doc_id,title,owner_person_id,canvas_width_px,canvas_height_px,canvas_dpi,status,color_profile,created_at,updated_at)
      VALUES ('doc-test','T','p1',3000,3000,300,'active','sRGB',datetime('now'),datetime('now'))
    `).run();

    const res = await app.inject({
      method: 'PATCH',
      url: '/chroma-artist/documents/doc-test/color-profile',
      payload: { color_profile: 'AdobeRGB' },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.json().data.color_profile, 'AdobeRGB');
  });
});
