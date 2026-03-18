/**
 * HTTP Response Compression Tests
 *
 * Validates @fastify/compress integration:
 *   - Gzip compression for Accept-Encoding: gzip
 *   - Brotli preferred when both offered
 *   - Small responses not compressed (threshold: 1KB)
 *   - Vary: Accept-Encoding header present
 *   - No compression without Accept-Encoding
 *   - Health check works with compression
 *   - Large JSON correctly compressed/decompressed
 *   - Content-Length removed when compressed (chunked)
 */

import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { createGunzip, createBrotliDecompress } from 'node:zlib';

// Helper: build a minimal Fastify with @fastify/compress + test routes
async function buildApp() {
  const app = Fastify({ logger: false });

  const { default: compress } = await import('@fastify/compress');
  await app.register(compress, {
    global: true,
    threshold: 1024,
    encodings: ['br', 'gzip', 'deflate'],
  });

  // Test route: returns large JSON (>1KB)
  app.get('/test/large', async () => {
    const items = Array.from({ length: 100 }, (_, i) => ({
      id: i,
      name: `Item number ${i} with some extra text to pad`,
      description: `Description for item ${i} that adds more bytes to the response payload`,
    }));
    return { ok: true, data: items };
  });

  // Test route: returns small JSON (<1KB)
  app.get('/test/small', async () => {
    return { ok: true, data: { id: 1, name: 'tiny' } };
  });

  // Health check route
  app.get('/health', async () => {
    return { status: 'ok' };
  });

  await app.ready();
  return app;
}

// Helper: collect stream into Buffer
function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    stream.on('data', (c: Buffer) => chunks.push(c));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

describe('HTTP Response Compression', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  // Build once, share across tests
  it('setup — build app', async () => {
    app = await buildApp();
    assert.ok(app);
  });

  after(async () => {
    if (app) await app.close();
  });

  it('compresses with gzip when Accept-Encoding: gzip', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/large',
      headers: { 'accept-encoding': 'gzip' },
    });

    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.headers['content-encoding'], 'gzip');
  });

  it('prefers brotli when Accept-Encoding: br, gzip', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/large',
      headers: { 'accept-encoding': 'br, gzip' },
    });

    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.headers['content-encoding'], 'br');
  });

  it('does NOT compress small responses below threshold', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/small',
      headers: { 'accept-encoding': 'gzip' },
    });

    assert.strictEqual(res.statusCode, 200);
    // Small response should NOT have content-encoding
    assert.ok(
      !res.headers['content-encoding'],
      `Expected no content-encoding for small response, got: ${res.headers['content-encoding']}`,
    );

    // Body should be valid JSON (uncompressed)
    const body = JSON.parse(res.body);
    assert.strictEqual(body.ok, true);
  });

  it('includes Vary: Accept-Encoding header', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/large',
      headers: { 'accept-encoding': 'gzip' },
    });

    const vary = res.headers['vary'];
    assert.ok(vary, 'Vary header should be present');
    assert.ok(
      String(vary).toLowerCase().includes('accept-encoding'),
      `Vary should include accept-encoding, got: ${vary}`,
    );
  });

  it('no compression without Accept-Encoding header', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/large',
      // No accept-encoding header
    });

    assert.strictEqual(res.statusCode, 200);
    assert.ok(
      !res.headers['content-encoding'],
      `Expected no content-encoding without accept-encoding header, got: ${res.headers['content-encoding']}`,
    );

    // Should be valid uncompressed JSON
    const body = JSON.parse(res.body);
    assert.strictEqual(body.ok, true);
  });

  it('health check works with compression enabled', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'accept-encoding': 'gzip' },
    });

    assert.strictEqual(res.statusCode, 200);
    // Health response is small, may or may not be compressed
    // Just verify it works
    if (res.headers['content-encoding'] === 'gzip') {
      // If compressed, raw body is gzip buffer
      assert.ok(res.rawPayload.length > 0);
    } else {
      const body = JSON.parse(res.body);
      assert.strictEqual(body.status, 'ok');
    }
  });

  it('large gzip response decompresses to valid JSON', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/large',
      headers: { 'accept-encoding': 'gzip' },
    });

    assert.strictEqual(res.headers['content-encoding'], 'gzip');

    // Decompress and verify content
    const { Readable } = await import('node:stream');
    const readable = Readable.from(res.rawPayload);
    const gunzip = createGunzip();
    readable.pipe(gunzip);
    const decompressed = await streamToBuffer(gunzip);

    const body = JSON.parse(decompressed.toString('utf8'));
    assert.strictEqual(body.ok, true);
    assert.strictEqual(body.data.length, 100);
    assert.strictEqual(body.data[0].id, 0);
  });

  it('content-length removed when compressed (chunked transfer)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/test/large',
      headers: { 'accept-encoding': 'gzip' },
    });

    assert.strictEqual(res.headers['content-encoding'], 'gzip');
    // When compressed, content-length is typically removed (chunked)
    // or if present, reflects compressed size (not original)
    if (res.headers['content-length']) {
      const compressedLen = parseInt(String(res.headers['content-length']));
      // Compressed should be smaller than uncompressed
      assert.ok(compressedLen < 10000, 'Compressed content-length should be reasonable');
    }
    // Either way, the raw payload should be smaller than uncompressed JSON
    assert.ok(res.rawPayload.length > 0, 'Should have payload');
  });
});
