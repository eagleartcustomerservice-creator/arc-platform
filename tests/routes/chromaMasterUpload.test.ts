/**
 * Chroma Master Upload Route Tests
 *
 * Covers: file upload + master asset creation endpoint
 * POST /upload (resolves to POST /v1/chroma/masters/upload)
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import chromaMasterUploadRoutes from '../../dist-app/routes/chromaMasterUpload.js';

/* ── Multipart body builder ───────────────────────────────── */

function buildMultipart(
  fields: Record<string, string>,
  file?: { fieldname: string; filename: string; content: Buffer; contentType: string },
): { body: Buffer; boundary: string } {
  const boundary = '----ArcTestBoundary' + Date.now();
  const parts: Buffer[] = [];

  for (const [key, value] of Object.entries(fields)) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
      ),
    );
  }

  if (file) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.fieldname}"; filename="${file.filename}"\r\nContent-Type: ${file.contentType}\r\n\r\n`,
      ),
    );
    parts.push(file.content);
    parts.push(Buffer.from('\r\n'));
  }

  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), boundary };
}

/* ── Tiny PNG (1x1 pixel) ─────────────────────────────────── */

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/* 8-byte TIFF header (little-endian) */
const TINY_TIFF = Buffer.from([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00]);

describe('Chroma Master Upload Route', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.MEDIA_STORAGE_PATH = '/tmp/arc-test-uploads-' + Date.now();
    db = migrate();
    db.pragma('foreign_keys = OFF');
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'creator-test-001',
        roles: ['admin'],
        caps: [],
        scopes: ['asset:create', 'admin'],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed person + era for FK
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('creator-test-001', 'artist', 'Test Creator', ?, ?)`,
    ).run(now, now);

    // Ensure era1 exists
    const eraExists = db.prepare('SELECT era_id FROM eras WHERE era_id = ?').get('era1');
    if (!eraExists) {
      db.prepare(
        `INSERT INTO eras (era_id, name, status, started_at, created_at, updated_at)
         VALUES ('era1', 'Era 1', 'active', ?, ?, ?)`,
      ).run(now, now, now);
    }

    await app.register(chromaMasterUploadRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── Happy path: PNG ─────────────────────────────────────

  it('uploads a PNG file and creates master asset', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'Test Artwork PNG' },
      { fieldname: 'file', filename: 'artwork.png', content: TINY_PNG, contentType: 'image/png' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 200);
    const json = res.json();
    assert.equal(json.ok, true);
    assert.ok(json.data.master_id);
    assert.equal(json.data.title, 'Test Artwork PNG');
    assert.equal(json.data.state, 'captured');
    assert.equal(json.data.lifecycle_phase, 'active_circulation');
    assert.equal(json.data.era_id, 'era1');
    assert.equal(json.data.creator_person_id, 'creator-test-001');
    assert.ok(json.data.fingerprint_hash);
    assert.ok(json.data.file);
    assert.ok(json.data.file.file_id);
    assert.ok(json.data.file.object_key);
    assert.equal(json.data.file.mime_type, 'image/png');
    assert.ok(json.data.file.content_hash_sha256);
    assert.equal(json.data.file.file_size_bytes, TINY_PNG.length);
  });

  // ─── Happy path: TIFF ────────────────────────────────────

  it('uploads a TIFF file and creates master asset', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'Test Artwork TIFF' },
      { fieldname: 'file', filename: 'master.tiff', content: TINY_TIFF, contentType: 'image/tiff' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 200);
    const json = res.json();
    assert.equal(json.ok, true);
    assert.equal(json.data.file.mime_type, 'image/tiff');
    assert.equal(json.data.title, 'Test Artwork TIFF');
  });

  // ─── Custom asset_kind field ─────────────────────────────

  it('stores custom asset_kind when provided', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'Digital Born Work', asset_kind: 'digital_born' },
      { fieldname: 'file', filename: 'digital.png', content: TINY_PNG, contentType: 'image/png' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 200);
    const json = res.json();
    assert.equal(json.data.asset_kind, 'digital_born');
  });

  // ─── DB records verification ─────────────────────────────

  it('creates master_assets record in database', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'DB Check Asset' },
      { fieldname: 'file', filename: 'check.png', content: TINY_PNG, contentType: 'image/png' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    const masterId = res.json().data.master_id;
    const row = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(masterId);
    assert.ok(row, 'master_assets record should exist');
    assert.equal(row.title, 'DB Check Asset');
    assert.equal(row.state, 'captured');
    assert.equal(row.creator_person_id, 'creator-test-001');
    assert.equal(row.era_id, 'era1');
    assert.ok(row.fingerprint_hash);
  });

  it('creates media_files record with correct hashes', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'Media Check' },
      { fieldname: 'file', filename: 'media.png', content: TINY_PNG, contentType: 'image/png' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    const fileId = res.json().data.file.file_id;
    const row = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(fileId);
    assert.ok(row, 'media_files record should exist');
    assert.equal(row.mime_type, 'image/png');
    assert.ok(row.content_hash_sha256);
    assert.ok(row.content_hash_sha512);
    assert.equal(row.is_immutable, 1);
    assert.equal(row.retention_mode, 'immutable');
    assert.ok(row.object_key?.startsWith('masters/sha256/'));
  });

  it('creates master_asset_media link with role primary', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'Link Check' },
      { fieldname: 'file', filename: 'link.png', content: TINY_PNG, contentType: 'image/png' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    const { master_id } = res.json().data;
    const { file_id } = res.json().data.file;
    const link = db
      .prepare('SELECT * FROM master_asset_media WHERE master_id = ? AND file_id = ?')
      .get(master_id, file_id);
    assert.ok(link, 'master_asset_media record should exist');
    assert.equal(link.media_role, 'primary');
  });

  // ─── Validation errors ───────────────────────────────────

  it('returns 400 when title is missing', async () => {
    const { body, boundary } = buildMultipart(
      {},
      { fieldname: 'file', filename: 'notitle.png', content: TINY_PNG, contentType: 'image/png' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 400);
    const json = res.json();
    assert.equal(json.ok, false);
    assert.equal(json.error, 'MISSING_TITLE');
  });

  it('returns 400 when file is missing', async () => {
    const { body, boundary } = buildMultipart({ title: 'No File Asset' });

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 400);
    const json = res.json();
    assert.equal(json.ok, false);
    assert.equal(json.error, 'NO_FILE');
  });

  it('returns 400 for empty file', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'Empty File' },
      { fieldname: 'file', filename: 'empty.png', content: Buffer.alloc(0), contentType: 'image/png' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 400);
    const json = res.json();
    assert.equal(json.ok, false);
    assert.equal(json.error, 'EMPTY_FILE');
  });

  it('returns 400 for unsupported MIME type', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'Bad Type' },
      { fieldname: 'file', filename: 'doc.txt', content: Buffer.from('hello'), contentType: 'text/plain' },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 400);
    const json = res.json();
    assert.equal(json.ok, false);
    assert.equal(json.error, 'INVALID_FILE_TYPE');
  });

  // ─── Auth guard ──────────────────────────────────────────

  it('returns 401 when no actor is present', async () => {
    // Create a separate app with no actor
    const noAuthApp = Fastify({ logger: false });
    (noAuthApp as any).decorate('db', db);
    noAuthApp.decorateRequest('actor', undefined);
    // No preHandler — actor stays undefined

    await noAuthApp.register(chromaMasterUploadRoutes);
    await noAuthApp.ready();

    const { body, boundary } = buildMultipart(
      { title: 'Unauthorized' },
      { fieldname: 'file', filename: 'test.png', content: TINY_PNG, contentType: 'image/png' },
    );

    const res = await noAuthApp.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 401);
    assert.equal(res.json().ok, false);

    await noAuthApp.close();
  });

  // ─── Extension fallback for PSD/RAW ──────────────────────

  it('accepts PSD files via extension fallback', async () => {
    const { body, boundary } = buildMultipart(
      { title: 'PSD Work' },
      {
        fieldname: 'file',
        filename: 'artwork.psd',
        content: Buffer.from('PSD-content-placeholder'),
        contentType: 'application/octet-stream', // browser may not set correct MIME
      },
    );

    const res = await app.inject({
      method: 'POST',
      url: '/upload',
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: body,
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
    assert.equal(res.json().data.title, 'PSD Work');
  });
});
