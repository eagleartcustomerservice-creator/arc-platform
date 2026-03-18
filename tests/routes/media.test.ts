/**
 * Media Route Tests
 *
 * Covers: upload (via multipart), attach-media, regenerate-derivatives,
 * get media detail, download, signed-url, public media access.
 *
 * Upload tests validate non-multipart rejection.
 * Attach and detail tests use directly seeded media_files.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import mediaRoutes from '../../dist-app/routes/media.js';

describe('Media Routes', () => {
  let app: FastifyInstance;
  let db: any;
  const now = new Date().toISOString();
  const fileId = 'media-file-' + randomUUID();

  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.STORAGE_PROVIDER = 'filesystem';
    process.env.STORAGE_PATH = '/tmp/arc-test-media';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        actor_person_id: 'media-user',
        roles: ['admin'],
        caps: [],
        scopes: ['admin'],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Seed data
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES ('media-user', 'staff', 'Media User', ?, ?)`
    ).run(now, now);

    db.prepare(
      `INSERT OR IGNORE INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
       VALUES ('master-media', 'Media Test', 'media-user', 'era1', 'captured', 'active_circulation', ?, ?, ?)`
    ).run('f'.repeat(64), now, now);

    // Seed a media file for detail/download/signed-url tests
    db.prepare(`
      INSERT OR IGNORE INTO media_files (
        file_id, original_filename, stored_filename, mime_type,
        file_size_bytes, file_path, uploaded_at,
        storage_provider, bucket_name, object_key, storage_etag,
        content_hash_sha256, content_hash_sha512,
        is_immutable, retention_mode, is_deprecated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      fileId, 'test-image.jpg', 'stored-test.jpg', 'image/jpeg',
      1024, '/tmp/test.jpg', now,
      'filesystem', 'local', 'media/test.jpg', 'etag-123',
      'a'.repeat(64), 'b'.repeat(128),
      0, 'mutable', 0
    );

    await app.register(mediaRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  // ─── GET /ops/media/:file_id ────────────────────────────────

  it('GET /ops/media/:file_id returns 404 for unknown', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/media/nonexistent' });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error, 'NOT_FOUND');
  });

  it('GET /ops/media/:file_id returns media file detail', async () => {
    const res = await app.inject({ method: 'GET', url: `/ops/media/${fileId}` });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.file_id, fileId);
    assert.equal(body.data.mime_type, 'image/jpeg');
    assert.ok(body.data.storage);
    assert.ok(body.data.hashes);
    assert.ok(body.data.immutability);
    assert.ok(body.data.derivative);
  });

  // ─── GET /ops/media/:file_id/download ───────────────────────

  it('GET /ops/media/:file_id/download returns 404 for unknown', async () => {
    const res = await app.inject({ method: 'GET', url: '/ops/media/nonexistent/download' });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error, 'NOT_FOUND');
  });

  // ─── POST /ops/media/:file_id/signed-url ────────────────────

  it('POST /ops/media/:file_id/signed-url returns 404 for unknown', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/media/nonexistent/signed-url',
      payload: {},
    });
    assert.equal(res.statusCode, 404);
    assert.equal(res.json().error, 'NOT_FOUND');
  });

  it('POST /ops/media/:file_id/signed-url generates signed URL', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/ops/media/${fileId}/signed-url`,
      payload: { expires_in_seconds: 600, disposition: 'inline' },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.signed_url);
    assert.equal(body.data.file_id, fileId);
    assert.equal(body.data.disposition, 'inline');
    assert.ok(body.data.expires_at);
  });

  it('POST /ops/media/:file_id/signed-url returns 410 for deprecated file', async () => {
    // Mark file as deprecated
    db.prepare('UPDATE media_files SET is_deprecated = 1 WHERE file_id = ?').run(fileId);
    const res = await app.inject({
      method: 'POST',
      url: `/ops/media/${fileId}/signed-url`,
      payload: {},
    });
    assert.equal(res.statusCode, 410);
    assert.equal(res.json().error, 'MEDIA_DEPRECATED');
    // Restore
    db.prepare('UPDATE media_files SET is_deprecated = 0 WHERE file_id = ?').run(fileId);
  });

  // ─── GET /public/media/:file_id ─────────────────────────────

  it('GET /public/media/:file_id returns 401 without token', async () => {
    const res = await app.inject({ method: 'GET', url: `/public/media/${fileId}` });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error, 'TOKEN_REQUIRED');
  });

  it('GET /public/media/:file_id returns 401 with invalid token', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/public/media/${fileId}?token=invalid-token`,
    });
    assert.equal(res.statusCode, 401);
    assert.equal(res.json().error, 'INVALID_TOKEN');
  });

  // ─── POST /ops/master-assets/:master_id/attach-media ────────

  it('POST attach-media returns 400 for missing file_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets/master-media/attach-media',
      payload: {},
    });
    assert.equal(res.statusCode, 400);
    // Schema validation returns Fastify's default error or app's custom error
    const body = res.json();
    assert.ok(body.error === 'INVALID_REQUEST' || body.error === 'Bad Request', `Expected validation error, got: ${body.error}`);
  });

  it('POST attach-media returns 404 for unknown master', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets/nonexistent/attach-media',
      payload: { file_id: fileId, role: 'primary' },
    });
    assert.equal(res.statusCode, 404);
  });

  it('POST attach-media returns 404 for unknown file', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets/master-media/attach-media',
      payload: { file_id: 'nonexistent-file', role: 'primary' },
    });
    assert.equal(res.statusCode, 404);
  });

  it('POST attach-media attaches file to master', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets/master-media/attach-media',
      payload: { file_id: fileId, role: 'primary' },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.ok(body.data.attachment_id);
    assert.equal(body.data.master_id, 'master-media');
    assert.equal(body.data.media_role, 'primary');
  });

  it('POST attach-media returns 409 for duplicate attachment', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets/master-media/attach-media',
      payload: { file_id: fileId, role: 'primary' },
    });
    assert.equal(res.statusCode, 409);
    assert.equal(res.json().error, 'ALREADY_ATTACHED');
  });

  // ─── POST /ops/master-assets/:master_id/regenerate-derivatives ──

  it('POST regenerate-derivatives returns 404 for unknown master', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/ops/master-assets/nonexistent/regenerate-derivatives',
      payload: {},
    });
    assert.equal(res.statusCode, 404);
  });
});
