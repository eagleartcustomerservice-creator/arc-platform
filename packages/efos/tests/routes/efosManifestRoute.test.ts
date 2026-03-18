/**
 * EFOS Print Manifest Route Tests
 *
 * Covers GET /efos/rip/jobs/:job_id/print-manifest:
 *   200 — Finalized manifest returns full response with all fields
 *   200 — manifest_hash matches sha256 of manifest_json
 *   200 — response includes all required keys including signature
 *   200 — unsigned manifest returns signature with all nulls
 *   200 — signed manifest returns populated signature with resolved pubkey_pem
 *   404 — Non-existent job_id
 *   409 — Job exists but no manifest_id
 *   409 — Manifest_id set but manifest row missing (orphan ref)
 *   409 — Manifest exists but not finalized
 *   409 — Manifest finalized but missing required hash fields
 *   400 — job_id too short (params validation)
 *
 * Covers GET /efos/rip/jobs/:job_id/print-manifest/verify:
 *   200 — verified: true for valid signed manifest
 *   200 — verified: false with manifest_not_created
 *   200 — verified: false with manifest_not_finalized
 *   200 — verified: false with manifest_hash_mismatch (tampered)
 *   200 — verified: false with pubkey_not_found
 *   200 — verified: false with signature_not_present (unsigned)
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../../../src/db/migrate.js';
import efosRipRoutes from '../../src/routes/efosRipRoutes.js';
import { errorHandler } from '../../../../src/utils/response.js';

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// Generate Ed25519 keypair for signing tests
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const PUBLIC_KEY_PEM = publicKey.export({ type: 'spki', format: 'pem' }) as string;
const PUBKEY_ID = 'test-route-pubkey-001';

describe('GET /efos/rip/jobs/:job_id/print-manifest', () => {
  let app: FastifyInstance;
  let db: any;

  const JOB_ID = 'job-manifest-test-001';
  const MANIFEST_ID = 'm_test_manifest_01';
  const RENDER_SNAPSHOT_HASH = sha256Hex('render-snapshot');
  const MERKLE_ROOT = sha256Hex('merkle-root');
  const PDF_SHA = sha256Hex('pdf-binary');
  const TRANSPORT_HASH = sha256Hex('transport-opts');
  const NOW = new Date().toISOString();

  const MANIFEST_JSON = JSON.stringify({
    schema: 'efos.print_manifest.v1',
    manifest_id: MANIFEST_ID,
    job_id: JOB_ID,
  });
  const MANIFEST_HASH = sha256Hex(MANIFEST_JSON);

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('requireCapability', () => async () => {});
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = { person_id: 'test-actor' };
    });
    app.setErrorHandler(errorHandler);
    await app.register(efosRipRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  beforeEach(() => {
    db.prepare('DELETE FROM efos_signing_pubkeys').run();
    db.prepare('DELETE FROM efos_print_manifest_tiles').run();
    db.prepare('DELETE FROM efos_print_manifests').run();
    db.prepare('DELETE FROM efos_print_jobs').run();
    db.prepare('DELETE FROM efos_transport_profiles').run();
  });

  // ── Seed helpers ────────────────────────────────────────────

  function seedTransportProfile(): void {
    db.prepare(`
      INSERT OR IGNORE INTO efos_transport_profiles (
        transport_profile_id, printer_model, driver, connection,
        media_key, dpi_x, dpi_y, profile_hash,
        status, created_at, updated_at
      ) VALUES (
        'tp-001', 'Epson P5370', 'ipp', 'cups',
        'hahnemuhle_photo_rag_308', 360, 360, 'ph-test-hash',
        'active', ?, ?
      )
    `).run(NOW, NOW);
  }

  function seedJob(opts?: { manifestId?: string | null }): void {
    seedTransportProfile();
    db.prepare(`
      INSERT INTO efos_print_jobs (
        job_id, input_sha256, job_spec_hash,
        dpi_x, dpi_y, width_px, height_px, tile_size,
        engine_build_id, transport_profile_id,
        manifest_id, status, created_at, updated_at
      ) VALUES (
        ?, 'abc123', 'spec-hash-001',
        360, 360, 7200, 4800, 512,
        'engine-v1', 'tp-001',
        ?, 'queued', ?, ?
      )
    `).run(JOB_ID, opts?.manifestId ?? null, NOW, NOW);
  }

  function seedManifest(opts?: {
    finalizedAt?: string | null;
    manifestJson?: string | null;
    manifestHash?: string | null;
    merkleRoot?: string | null;
    pdfSha?: string | null;
    transportHash?: string | null;
    sigAlg?: string | null;
    sigB64?: string | null;
    pubkeyId?: string | null;
    signedAt?: string | null;
  }): void {
    db.prepare(`
      INSERT INTO efos_print_manifests (
        manifest_id, job_id, manifest_version, render_snapshot_hash,
        input_sha256, raster_width_px, raster_height_px,
        tile_w, tile_h, tiles_x, tiles_y, tile_count,
        tile_order, leaf_hash_alg, merkle_hash_alg,
        transport_profile_id, cups_queue,
        merkle_root_sha256, pdf_sha256, transport_options_hash,
        manifest_json, manifest_hash,
        manifest_sig_alg, manifest_signature_b64, manifest_pubkey_id, manifest_signed_at,
        finalized_at, created_at, updated_at
      ) VALUES (
        ?, ?, 'efos.print_manifest.v1', ?,
        'abc123', 7200, 4800,
        512, 512, 15, 10, 150,
        'row_major_ty_tx', 'sha256', 'sha256',
        'tp-001', 'EpsonP5370',
        ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?
      )
    `).run(
      MANIFEST_ID,
      JOB_ID,
      RENDER_SNAPSHOT_HASH,
      opts && 'merkleRoot' in opts ? opts.merkleRoot : MERKLE_ROOT,
      opts && 'pdfSha' in opts ? opts.pdfSha : PDF_SHA,
      opts && 'transportHash' in opts ? opts.transportHash : TRANSPORT_HASH,
      opts && 'manifestJson' in opts ? opts.manifestJson : MANIFEST_JSON,
      opts && 'manifestHash' in opts ? opts.manifestHash : MANIFEST_HASH,
      opts && 'sigAlg' in opts ? opts.sigAlg : null,
      opts && 'sigB64' in opts ? opts.sigB64 : null,
      opts && 'pubkeyId' in opts ? opts.pubkeyId : null,
      opts && 'signedAt' in opts ? opts.signedAt : null,
      opts && 'finalizedAt' in opts ? opts.finalizedAt : NOW,
      NOW,
      NOW,
    );
  }

  function seedPubkey(): void {
    db.prepare(`
      INSERT OR IGNORE INTO efos_signing_pubkeys (pubkey_id, pubkey_pem, created_at)
      VALUES (?, ?, ?)
    `).run(PUBKEY_ID, PUBLIC_KEY_PEM, NOW);
  }

  function signHash(hashHex: string): string {
    const hashBytes = Buffer.from(hashHex, 'hex');
    const sig = crypto.sign(null, hashBytes, PRIVATE_KEY_PEM);
    return sig.toString('base64');
  }

  // ── 200 Tests ───────────────────────────────────────────────

  it('200: finalized manifest returns full response with all fields', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest();

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.job_id, JOB_ID);
    assert.equal(body.manifest_id, MANIFEST_ID);
    assert.equal(body.manifest_json, MANIFEST_JSON);
    assert.equal(body.merkle_root_sha256, MERKLE_ROOT);
    assert.equal(body.pdf_sha256, PDF_SHA);
    assert.equal(body.transport_options_hash, TRANSPORT_HASH);
    assert.equal(body.finalized_at, NOW);
  });

  it('200: manifest_hash matches sha256 of manifest_json', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest();

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    const body = res.json();
    assert.equal(res.statusCode, 200);
    const expected = sha256Hex(body.manifest_json);
    assert.equal(body.manifest_hash, expected);
    assert.equal(body.manifest_hash.length, 64);
    assert.match(body.manifest_hash, /^[a-f0-9]{64}$/);
  });

  it('200: response includes all required keys including signature', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest();

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    const body = res.json();
    assert.equal(res.statusCode, 200);
    const requiredKeys = [
      'ok', 'job_id', 'manifest_id', 'manifest_hash', 'manifest_json',
      'merkle_root_sha256', 'pdf_sha256', 'transport_options_hash',
      'signature', 'finalized_at',
    ];
    for (const key of requiredKeys) {
      assert.ok(key in body, `Missing required key: ${key}`);
    }
    // Signature sub-keys
    assert.ok('alg' in body.signature);
    assert.ok('signature_b64' in body.signature);
    assert.ok('pubkey_id' in body.signature);
    assert.ok('signed_at' in body.signature);
    assert.ok('pubkey_pem' in body.signature);
  });

  it('200: unsigned manifest returns signature with all nulls', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest(); // No signature columns set

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.signature.alg, null);
    assert.equal(body.signature.signature_b64, null);
    assert.equal(body.signature.pubkey_id, null);
    assert.equal(body.signature.signed_at, null);
    assert.equal(body.signature.pubkey_pem, null);
  });

  it('200: signed manifest returns populated signature with resolved pubkey_pem', async () => {
    seedPubkey();
    const sigB64 = signHash(MANIFEST_HASH);

    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({
      manifestHash: MANIFEST_HASH,
      sigAlg: 'Ed25519',
      sigB64,
      pubkeyId: PUBKEY_ID,
      signedAt: NOW,
    });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    const body = res.json();
    assert.equal(res.statusCode, 200);
    assert.equal(body.signature.alg, 'Ed25519');
    assert.equal(body.signature.signature_b64, sigB64);
    assert.equal(body.signature.pubkey_id, PUBKEY_ID);
    assert.equal(body.signature.signed_at, NOW);
    assert.equal(body.signature.pubkey_pem, PUBLIC_KEY_PEM);
  });

  // ── 404 Tests ───────────────────────────────────────────────

  it('404: non-existent job_id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/efos/rip/jobs/job-does-not-exist/print-manifest',
    });

    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
  });

  // ── 409 Tests ───────────────────────────────────────────────

  it('409: job exists but no manifest_id', async () => {
    seedJob({ manifestId: null });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.match(body.reason, /not created/i);
  });

  it('409: manifest_id set but manifest row missing (orphan ref)', async () => {
    seedJob({ manifestId: 'm_orphan_ref_000' });
    // No seedManifest() — manifest row doesn't exist

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.match(body.reason, /missing/i);
  });

  it('409: manifest exists but not finalized (finalized_at is null)', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({ finalizedAt: null, manifestJson: null });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.match(body.reason, /not finalized/i);
  });

  it('409: manifest finalized but missing merkle_root_sha256', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({ merkleRoot: null });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.match(body.reason, /missing required hash/i);
  });

  it('409: manifest finalized but missing pdf_sha256', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({ pdfSha: null });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.match(body.reason, /missing required hash/i);
  });

  it('409: manifest finalized but missing transport_options_hash', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({ transportHash: null });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest`,
    });

    assert.equal(res.statusCode, 409);
    const body = res.json();
    assert.equal(body.ok, false);
    assert.match(body.reason, /missing required hash/i);
  });

  // ── 400 Tests ───────────────────────────────────────────────

  it('400: job_id too short (params validation)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/efos/rip/jobs/ab/print-manifest',
    });

    // Fastify schema validation returns 400
    assert.equal(res.statusCode, 400);
  });
});

// ── Verify Endpoint Tests ──────────────────────────────────────

describe('GET /efos/rip/jobs/:job_id/print-manifest/verify', () => {
  let app: FastifyInstance;
  let db: any;

  const JOB_ID = 'job-verify-test-001';
  const MANIFEST_ID = 'm_verify_test_01';
  const MERKLE_ROOT = sha256Hex('merkle-root-verify');
  const PDF_SHA = sha256Hex('pdf-binary-verify');
  const TRANSPORT_HASH = sha256Hex('transport-opts-verify');
  const NOW = new Date().toISOString();

  const MANIFEST_JSON = JSON.stringify({
    schema: 'efos.print_manifest.v1',
    manifest_id: MANIFEST_ID,
    job_id: JOB_ID,
    test: 'verify',
  });
  const MANIFEST_HASH = sha256Hex(MANIFEST_JSON);

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');

    app = Fastify({ logger: false });
    app.decorate('db', db);
    app.decorate('requireCapability', () => async () => {});
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      if ((request as any).actor) return;
      (request as any).actor = { person_id: 'test-actor' };
    });
    app.setErrorHandler(errorHandler);
    await app.register(efosRipRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

  beforeEach(() => {
    db.prepare('DELETE FROM efos_signing_pubkeys').run();
    db.prepare('DELETE FROM efos_print_manifest_tiles').run();
    db.prepare('DELETE FROM efos_print_manifests').run();
    db.prepare('DELETE FROM efos_print_jobs').run();
    db.prepare('DELETE FROM efos_transport_profiles').run();
  });

  function seedTransportProfile(): void {
    db.prepare(`
      INSERT OR IGNORE INTO efos_transport_profiles (
        transport_profile_id, printer_model, driver, connection,
        media_key, dpi_x, dpi_y, profile_hash,
        status, created_at, updated_at
      ) VALUES (
        'tp-001', 'Epson P5370', 'ipp', 'cups',
        'hahnemuhle_photo_rag_308', 360, 360, 'ph-test-hash',
        'active', ?, ?
      )
    `).run(NOW, NOW);
  }

  function seedJob(opts?: { manifestId?: string | null }): void {
    seedTransportProfile();
    db.prepare(`
      INSERT INTO efos_print_jobs (
        job_id, input_sha256, job_spec_hash,
        dpi_x, dpi_y, width_px, height_px, tile_size,
        engine_build_id, transport_profile_id,
        manifest_id, status, created_at, updated_at
      ) VALUES (
        ?, 'abc123', 'spec-hash-001',
        360, 360, 7200, 4800, 512,
        'engine-v1', 'tp-001',
        ?, 'queued', ?, ?
      )
    `).run(JOB_ID, opts?.manifestId ?? null, NOW, NOW);
  }

  function seedManifest(opts?: {
    finalizedAt?: string | null;
    manifestJson?: string | null;
    manifestHash?: string | null;
    sigAlg?: string | null;
    sigB64?: string | null;
    pubkeyId?: string | null;
    signedAt?: string | null;
  }): void {
    db.prepare(`
      INSERT INTO efos_print_manifests (
        manifest_id, job_id, manifest_version, render_snapshot_hash,
        input_sha256, raster_width_px, raster_height_px,
        tile_w, tile_h, tiles_x, tiles_y, tile_count,
        tile_order, leaf_hash_alg, merkle_hash_alg,
        transport_profile_id, cups_queue,
        merkle_root_sha256, pdf_sha256, transport_options_hash,
        manifest_json, manifest_hash,
        manifest_sig_alg, manifest_signature_b64, manifest_pubkey_id, manifest_signed_at,
        finalized_at, created_at, updated_at
      ) VALUES (
        ?, ?, 'efos.print_manifest.v1', 'rsh-verify',
        'abc123', 7200, 4800,
        512, 512, 15, 10, 150,
        'row_major_ty_tx', 'sha256', 'sha256',
        'tp-001', 'EpsonP5370',
        ?, ?, ?,
        ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?
      )
    `).run(
      MANIFEST_ID,
      JOB_ID,
      MERKLE_ROOT,
      PDF_SHA,
      TRANSPORT_HASH,
      opts && 'manifestJson' in opts ? opts.manifestJson : MANIFEST_JSON,
      opts && 'manifestHash' in opts ? opts.manifestHash : MANIFEST_HASH,
      opts && 'sigAlg' in opts ? opts.sigAlg : null,
      opts && 'sigB64' in opts ? opts.sigB64 : null,
      opts && 'pubkeyId' in opts ? opts.pubkeyId : null,
      opts && 'signedAt' in opts ? opts.signedAt : null,
      opts && 'finalizedAt' in opts ? opts.finalizedAt : NOW,
      NOW,
      NOW,
    );
  }

  function seedPubkey(): void {
    db.prepare(`
      INSERT OR IGNORE INTO efos_signing_pubkeys (pubkey_id, pubkey_pem, created_at)
      VALUES (?, ?, ?)
    `).run(PUBKEY_ID, PUBLIC_KEY_PEM, NOW);
  }

  function signHash(hashHex: string): string {
    const hashBytes = Buffer.from(hashHex, 'hex');
    const sig = crypto.sign(null, hashBytes, PRIVATE_KEY_PEM);
    return sig.toString('base64');
  }

  it('verified: true for valid signed manifest', async () => {
    seedPubkey();
    const sigB64 = signHash(MANIFEST_HASH);

    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({
      manifestHash: MANIFEST_HASH,
      sigAlg: 'Ed25519',
      sigB64,
      pubkeyId: PUBKEY_ID,
      signedAt: NOW,
    });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest/verify`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.verified, true);
    assert.deepEqual(body.reasons, []);
    assert.equal(body.stored_manifest_hash, MANIFEST_HASH);
    assert.equal(body.computed_manifest_hash, MANIFEST_HASH);
    assert.equal(body.signature.verified, true);
  });

  it('verified: false with manifest_not_created when no manifest_id', async () => {
    seedJob({ manifestId: null });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest/verify`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.verified, false);
    assert.ok(body.reasons.includes('manifest_not_created'));
  });

  it('verified: false with manifest_not_finalized when not finalized', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({ finalizedAt: null, manifestJson: null });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest/verify`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.verified, false);
    assert.ok(body.reasons.includes('manifest_not_finalized'));
  });

  it('verified: false with manifest_hash_mismatch when manifest_json tampered', async () => {
    seedPubkey();
    const sigB64 = signHash(MANIFEST_HASH);

    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({
      manifestHash: MANIFEST_HASH,
      manifestJson: '{"tampered":true}', // Different content, stored hash still original
      sigAlg: 'Ed25519',
      sigB64,
      pubkeyId: PUBKEY_ID,
      signedAt: NOW,
    });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest/verify`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.verified, false);
    assert.ok(body.reasons.includes('manifest_hash_mismatch'));
  });

  it('verified: false with pubkey_not_found when pubkey missing', async () => {
    // Sign but do NOT seed the pubkey
    const sigB64 = signHash(MANIFEST_HASH);

    seedJob({ manifestId: MANIFEST_ID });
    seedManifest({
      manifestHash: MANIFEST_HASH,
      sigAlg: 'Ed25519',
      sigB64,
      pubkeyId: 'missing-pubkey-id',
      signedAt: NOW,
    });

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest/verify`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.verified, false);
    assert.ok(body.reasons.includes('pubkey_not_found'));
    assert.equal(body.signature.verified, false);
  });

  it('verified: false with signature_not_present for unsigned manifest', async () => {
    seedJob({ manifestId: MANIFEST_ID });
    seedManifest(); // No signature columns

    const res = await app.inject({
      method: 'GET',
      url: `/efos/rip/jobs/${JOB_ID}/print-manifest/verify`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.verified, false);
    assert.ok(body.reasons.includes('signature_not_present'));
    assert.equal(body.signature, null);
  });

  it('404: non-existent job_id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/efos/rip/jobs/job-verify-nonexist/print-manifest/verify',
    });

    assert.equal(res.statusCode, 404);
    const body = res.json();
    assert.equal(body.ok, false);
  });
});
