/**
 * EFOS Attestation Route Tests
 *
 * Covers GET /efos/rip/jobs/:job_id/attestation:
 *   200 — Returns attestation with all fields when created
 *   200 — Returns attestation: null when not created
 *   200 — Resolves pubkey_pem from registry
 *   404 — Job not found
 *
 * Covers POST /efos/rip/jobs/:job_id/attestation/anchor (immutability gate):
 *   200 — Stores chain tx_hash and chain_anchor_hash
 *   200 — Idempotent OK for same values when already anchored
 *   409 — Governance breach for different values when already anchored
 *   409 — Attestation not created yet
 *   404 — Job not found
 *
 * Covers POST /efos/rip/jobs/:job_id/attestation/rotate:
 *   200 — Creates new attestation when anchored
 *   409 — When attestation not anchored
 *   409 — When no attestation exists
 *   404 — Job not found
 *
 * Covers GET /efos/rip/jobs/:job_id/attestation/verify:
 *   200 — verified: true for valid attestation with signed manifest
 *   200 — verified: false with attestation_not_created
 *   200 — verified: false with stored_attestation_hash_mismatch_computed
 *   200 — verified: false with attestation_signature_invalid
 *   200 — verified: false with attestation_pubkey_not_found
 *   200 — verified: false with commitment_manifest_hash_mismatch_db
 *   200 — verified: false with manifest_signature_invalid
 *   404 — Job not found (verify)
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../../../src/db/migrate.js';
import efosRipRoutes from '../../src/routes/efosRipRoutes.js';
import { errorHandler } from '../../../../src/utils/response.js';
import { canonicalStringify } from '../../src/services/efosCanonicalJson.js';
import { computeChainAnchor } from '../../src/services/efosAttestationService.js';

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// Generate Ed25519 keypair for tests
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const PUBLIC_KEY_PEM = publicKey.export({ type: 'spki', format: 'pem' }) as string;
const PUBKEY_ID = 'test-att-route-pubkey-001';

// Second keypair for "wrong key" tests
const { privateKey: wrongPriv } = crypto.generateKeyPairSync('ed25519');
const WRONG_PRIVATE_KEY_PEM = wrongPriv.export({ type: 'pkcs8', format: 'pem' }) as string;

function signHash(hashHex: string, keyPem: string = PRIVATE_KEY_PEM): string {
  const hashBytes = Buffer.from(hashHex, 'hex');
  const sig = crypto.sign(null, hashBytes, keyPem);
  return sig.toString('base64');
}

describe('Attestation Routes', () => {
  let app: FastifyInstance;
  let db: any;

  const JOB_ID = 'job-att-route-001';
  const MANIFEST_ID = 'm_att_route_01';
  const NOW = new Date().toISOString();

  const MANIFEST_JSON = JSON.stringify({ schema: 'efos.print_manifest.v1', test: true });
  const MANIFEST_HASH = sha256Hex(MANIFEST_JSON);
  const MERKLE_ROOT = sha256Hex('merkle-root');
  const TRANSPORT_HASH = sha256Hex('transport-opts');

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

  // Valid EVM tx hashes (0x + 64 hex chars) for registry-validated anchor tests
  const VALID_EVM_TX = '0x' + 'a'.repeat(64);
  const DIFFERENT_EVM_TX = '0x' + 'b'.repeat(64);

  beforeEach(() => {
    db.prepare('DELETE FROM efos_chain_network_registry').run();
    db.prepare('DELETE FROM efos_attestation_events').run();
    db.prepare('DELETE FROM efos_anchor_attestations').run();
    db.prepare('DELETE FROM efos_signing_pubkeys').run();
    db.prepare('DELETE FROM efos_strip_events').run();
    db.prepare('DELETE FROM efos_print_manifest_tiles').run();
    db.prepare('DELETE FROM efos_print_manifests').run();
    db.prepare('DELETE FROM efos_print_jobs').run();
    db.prepare('DELETE FROM efos_transport_profiles').run();
  });

  /** Seed chain registry with ethereum/mainnet enabled */
  function seedChainRegistry(): void {
    db.prepare(`
      INSERT OR IGNORE INTO efos_chain_network_registry
      (id, chain, network, tx_hash_kind, is_enabled, explorer_tx_url_template, created_at, updated_at)
      VALUES ('cn_eth_mainnet', 'ethereum', 'mainnet', 'evm', 1, 'https://etherscan.io/tx/{tx}', ?, ?)
    `).run(NOW, NOW);
  }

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

  function seedJob(opts?: { manifestId?: string | null; attestationId?: string | null }): void {
    seedTransportProfile();
    db.prepare(`
      INSERT INTO efos_print_jobs (
        job_id, input_sha256, job_spec_hash,
        dpi_x, dpi_y, width_px, height_px, tile_size,
        engine_build_id, transport_profile_id,
        manifest_id, attestation_id,
        status, created_at, updated_at
      ) VALUES (
        ?, 'abc123', 'spec-hash-001',
        360, 360, 7200, 4800, 512,
        'engine-v1', 'tp-001',
        ?, ?,
        'claimed', ?, ?
      )
    `).run(JOB_ID, opts?.manifestId ?? null, opts?.attestationId ?? null, NOW, NOW);
  }

  function seedManifest(): void {
    const sigB64 = signHash(MANIFEST_HASH);
    db.prepare(`
      INSERT INTO efos_print_manifests (
        manifest_id, job_id, manifest_version, render_snapshot_hash,
        input_sha256, raster_width_px, raster_height_px,
        tile_w, tile_h, tiles_x, tiles_y, tile_count,
        tile_order, leaf_hash_alg, merkle_hash_alg,
        transport_profile_id, cups_queue,
        merkle_root_sha256, transport_options_hash,
        manifest_json, manifest_hash,
        manifest_sig_alg, manifest_signature_b64, manifest_pubkey_id,
        finalized_at, created_at, updated_at
      ) VALUES (
        ?, ?, 'efos.print_manifest.v1', 'rsh-test',
        'abc123', 7200, 4800,
        512, 512, 15, 10, 150,
        'row_major_ty_tx', 'sha256', 'sha256',
        'tp-001', 'EpsonP5370',
        ?, ?,
        ?, ?,
        'Ed25519', ?, ?,
        ?, ?, ?
      )
    `).run(
      MANIFEST_ID, JOB_ID,
      MERKLE_ROOT, TRANSPORT_HASH,
      MANIFEST_JSON, MANIFEST_HASH,
      sigB64, PUBKEY_ID,
      NOW, NOW, NOW,
    );
  }

  function seedPubkey(id: string = PUBKEY_ID, pem: string = PUBLIC_KEY_PEM): void {
    db.prepare(`
      INSERT OR IGNORE INTO efos_signing_pubkeys (pubkey_id, pubkey_pem, created_at)
      VALUES (?, ?, ?)
    `).run(id, pem, NOW);
  }

  /**
   * Create a valid attestation in the DB for route testing.
   * Returns the attestation_id.
   */
  function seedAttestation(opts?: {
    attestationJson?: string;
    attestationHash?: string;
    sigB64?: string;
    pubkeyId?: string;
  }): string {
    const attId = 'att_test_route_001';
    const payload = {
      schema: 'efos.anchor_attestation.v1',
      attestation_id: attId,
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      commitments: {
        merkle_root_sha256: MERKLE_ROOT,
        manifest_hash: MANIFEST_HASH,
        transport_options_hash: TRANSPORT_HASH,
      },
      engine: { engine_build_id: 'engine-v1', engine_git_sha: null },
      manifest_signature: {
        alg: 'Ed25519',
        signature_b64: signHash(MANIFEST_HASH),
        pubkey_id: PUBKEY_ID,
      },
      timestamps: { finalized_at: NOW, attested_at: NOW },
    };
    const attJson = opts?.attestationJson ?? canonicalStringify(payload);
    const attHash = opts?.attestationHash ?? sha256Hex(attJson);
    const sigB64 = opts?.sigB64 ?? signHash(attHash);
    const pubkeyId = opts?.pubkeyId ?? PUBKEY_ID;

    db.prepare(`
      INSERT INTO efos_anchor_attestations (
        attestation_id, attestation_version,
        job_id, manifest_id,
        merkle_root_sha256, manifest_hash, transport_options_hash,
        engine_build_id, engine_git_sha,
        manifest_sig_alg, manifest_signature_b64, manifest_pubkey_id,
        attestation_json, attestation_hash,
        attestation_sig_alg, attestation_signature_b64, attestation_pubkey_id,
        attested_at, created_at, updated_at
      ) VALUES (
        ?, 'efos.anchor_attestation.v1',
        ?, ?,
        ?, ?, ?,
        'engine-v1', NULL,
        'Ed25519', ?, ?,
        ?, ?,
        'Ed25519', ?, ?,
        ?, ?, ?
      )
    `).run(
      attId, JOB_ID, MANIFEST_ID,
      MERKLE_ROOT, MANIFEST_HASH, TRANSPORT_HASH,
      signHash(MANIFEST_HASH), PUBKEY_ID,
      attJson, attHash,
      sigB64, pubkeyId,
      NOW, NOW, NOW,
    );

    // Set attestation_id on job
    db.prepare('UPDATE efos_print_jobs SET attestation_id = ? WHERE job_id = ?').run(attId, JOB_ID);

    return attId;
  }

  /**
   * Anchor an attestation directly in DB for route testing.
   */
  function anchorAttestation(attId: string, txHash = VALID_EVM_TX): void {
    const { chain_anchor_json, chain_anchor_hash } = computeChainAnchor({
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: txHash,
      chain_anchor_type: 'calldata',
    });
    db.prepare(`
      UPDATE efos_anchor_attestations
      SET chain = 'ethereum', chain_network = 'mainnet',
          chain_tx_hash = ?, chain_anchor_type = 'calldata',
          chain_anchor_json = ?, chain_anchor_hash = ?,
          anchored_at = ?, updated_at = ?
      WHERE attestation_id = ?
    `).run(txHash, chain_anchor_json, chain_anchor_hash, NOW, NOW, attId);
  }

  // ═══════════════════════════════════════════════════════════════
  // GET /efos/rip/jobs/:job_id/attestation
  // ═══════════════════════════════════════════════════════════════

  describe('GET /attestation', () => {
    it('200: returns attestation with all fields when created', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      const attId = seedAttestation();

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.job_id, JOB_ID);
      assert.ok(body.attestation);
      assert.equal(body.attestation.attestation_id, attId);
      assert.equal(body.attestation.attestation_version, 'efos.anchor_attestation.v1');
      assert.ok(body.attestation.attestation_hash);
      assert.ok(body.attestation.attestation_json);
      assert.ok(body.attestation.attested_at);
      assert.equal(body.attestation.commitments.merkle_root_sha256, MERKLE_ROOT);
      assert.equal(body.attestation.commitments.manifest_hash, MANIFEST_HASH);
      assert.equal(body.attestation.commitments.transport_options_hash, TRANSPORT_HASH);
      assert.equal(body.attestation.signature.alg, 'Ed25519');
      assert.ok(body.attestation.signature.signature_b64);
    });

    it('200: returns attestation: null when not created', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.attestation, null);
    });

    it('200: resolves pubkey_pem from registry', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      seedAttestation();

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.attestation.signature.pubkey_pem, PUBLIC_KEY_PEM);
    });

    it('404: job not found', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/rip/jobs/nonexistent-job-xxx/attestation',
      });

      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /efos/rip/jobs/:job_id/attestation/anchor
  // ═══════════════════════════════════════════════════════════════

  describe('POST /attestation/anchor', () => {
    it('200: stores chain tx_hash and chain_anchor_hash', async () => {
      seedChainRegistry();
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      seedAttestation();

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/anchor`,
        payload: {
          chain: 'ethereum',
          chain_network: 'mainnet',
          chain_tx_hash: VALID_EVM_TX,
          chain_anchor_type: 'calldata',
        },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.job_id, JOB_ID);
      assert.ok(body.attestation_id);
      assert.ok(body.anchored_at);
      assert.equal(body.idempotent, false);
      assert.ok(body.chain_anchor_hash);
      assert.equal(body.chain_anchor_hash.length, 64);

      // Verify in DB
      const row = db.prepare(
        'SELECT chain, chain_tx_hash, chain_anchor_hash FROM efos_anchor_attestations WHERE attestation_id = ?',
      ).get(body.attestation_id) as any;
      assert.equal(row.chain, 'ethereum');
      assert.equal(row.chain_tx_hash, VALID_EVM_TX);
      assert.equal(row.chain_anchor_hash, body.chain_anchor_hash);
    });

    it('200: idempotent OK for same values when already anchored', async () => {
      seedChainRegistry();
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      const attId = seedAttestation();
      anchorAttestation(attId, VALID_EVM_TX);

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/anchor`,
        payload: {
          chain: 'ethereum',
          chain_network: 'mainnet',
          chain_tx_hash: VALID_EVM_TX,
          chain_anchor_type: 'calldata',
        },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.idempotent, true);
    });

    it('409: governance breach for different values when already anchored', async () => {
      seedChainRegistry();
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      const attId = seedAttestation();
      anchorAttestation(attId, VALID_EVM_TX);

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/anchor`,
        payload: {
          chain: 'ethereum',
          chain_network: 'mainnet',
          chain_tx_hash: DIFFERENT_EVM_TX,
          chain_anchor_type: 'calldata',
        },
      });

      assert.equal(res.statusCode, 409);
      const body = res.json();
      assert.equal(body.ok, false);
      assert.equal(body.error, 'GOVERNANCE_BREACH');
    });

    it('409: attestation not created yet', async () => {
      seedChainRegistry();
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/anchor`,
        payload: {
          chain: 'ethereum',
          chain_network: 'mainnet',
          chain_tx_hash: VALID_EVM_TX,
          chain_anchor_type: 'calldata',
        },
      });

      assert.equal(res.statusCode, 409);
    });

    it('404: job not found', async () => {
      seedChainRegistry();
      const res = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs/nonexistent-job-xxx/attestation/anchor',
        payload: {
          chain: 'ethereum',
          chain_network: 'mainnet',
          chain_tx_hash: VALID_EVM_TX,
          chain_anchor_type: 'calldata',
        },
      });

      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /efos/rip/jobs/:job_id/attestation/rotate
  // ═══════════════════════════════════════════════════════════════

  describe('POST /attestation/rotate', () => {
    it('200: creates new attestation when anchored', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      const attId = seedAttestation();
      anchorAttestation(attId);

      // Set env vars for signing config
      const origKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
      const origId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
      const origPub = process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
      process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = PRIVATE_KEY_PEM;
      process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = PUBKEY_ID;
      process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = PUBLIC_KEY_PEM;

      try {
        const res = await app.inject({
          method: 'POST',
          url: `/efos/rip/jobs/${JOB_ID}/attestation/rotate`,
        });

        assert.equal(res.statusCode, 200);
        const body = res.json();
        assert.equal(body.ok, true);
        assert.ok(body.attestation_id);
        assert.notEqual(body.attestation_id, attId);
        assert.equal(body.previous_attestation_id, attId);
        assert.ok(body.attestation_hash);
        assert.ok(body.attested_at);
      } finally {
        if (origKey) process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origKey;
        else delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
        if (origId) process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = origId;
        else delete process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
        if (origPub) process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = origPub;
        else delete process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
      }
    });

    it('409: when attestation not anchored', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      seedAttestation(); // Not anchored

      const origKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
      const origId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
      const origPub = process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
      process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = PRIVATE_KEY_PEM;
      process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = PUBKEY_ID;
      process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = PUBLIC_KEY_PEM;

      try {
        const res = await app.inject({
          method: 'POST',
          url: `/efos/rip/jobs/${JOB_ID}/attestation/rotate`,
        });

        assert.equal(res.statusCode, 409);
        const body = res.json();
        assert.equal(body.ok, false);
      } finally {
        if (origKey) process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origKey;
        else delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
        if (origId) process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = origId;
        else delete process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
        if (origPub) process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = origPub;
        else delete process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
      }
    });

    it('409: when no attestation exists', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/rotate`,
      });

      assert.equal(res.statusCode, 409);
    });

    it('404: job not found', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/efos/rip/jobs/nonexistent-job-xxx/attestation/rotate',
      });

      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /efos/rip/jobs/:job_id/attestation/verify
  // ═══════════════════════════════════════════════════════════════

  describe('GET /attestation/verify', () => {
    it('200: verified: true for valid attestation with signed manifest', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      seedAttestation();

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/verify`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.verified, true);
      assert.deepEqual(body.reasons, []);
      assert.ok(body.attestation);
      assert.equal(body.attestation.signature_verified, true);
      assert.ok(body.manifest);
      assert.equal(body.manifest.signature_verified, true);
    });

    it('200: verified: false with attestation_not_created', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/verify`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.verified, false);
      assert.ok(body.reasons.includes('attestation_not_created'));
    });

    it('200: verified: false with stored_attestation_hash_mismatch_computed for tampered JSON', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      // Seed with tampered attestation_json that doesn't match the hash
      const tamperedJson = '{"tampered": true}';
      const correctHash = sha256Hex('some-other-content');
      seedAttestation({
        attestationJson: tamperedJson,
        attestationHash: correctHash,
        sigB64: signHash(correctHash),
      });

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/verify`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.verified, false);
      assert.ok(body.reasons.includes('stored_attestation_hash_mismatch_computed'));
    });

    it('200: verified: false with attestation_signature_invalid', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();
      // Seed with a signature made by the wrong key
      const payload = {
        schema: 'efos.anchor_attestation.v1',
        attestation_id: 'att_test_route_001',
        test: true,
      };
      const attJson = canonicalStringify(payload);
      const attHash = sha256Hex(attJson);
      // Sign with wrong key
      const wrongSig = signHash(attHash, WRONG_PRIVATE_KEY_PEM);
      seedAttestation({
        attestationJson: attJson,
        attestationHash: attHash,
        sigB64: wrongSig,
      });

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/verify`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.verified, false);
      assert.ok(body.reasons.includes('attestation_signature_invalid'));
    });

    it('200: verified: false with attestation_pubkey_not_found', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      // Do NOT seed pubkey — attestation will reference a missing pubkey
      seedAttestation({ pubkeyId: 'missing-pubkey-999' });

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/verify`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.verified, false);
      assert.ok(body.reasons.includes('attestation_pubkey_not_found'));
    });

    it('200: verified: false with commitment_manifest_hash_mismatch_db', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();

      // Create attestation, then tamper the manifest_hash in DB
      seedAttestation();

      // Update the manifest hash in the attestation table to create mismatch
      db.prepare(
        'UPDATE efos_anchor_attestations SET manifest_hash = ? WHERE attestation_id = ?',
      ).run(sha256Hex('different-content'), 'att_test_route_001');

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/verify`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.verified, false);
      assert.ok(body.reasons.includes('commitment_manifest_hash_mismatch_db'));
    });

    it('200: verified: false with manifest_signature_invalid for bad manifest sig', async () => {
      seedJob({ manifestId: MANIFEST_ID });
      seedManifest();
      seedPubkey();

      // Seed attestation, then tamper the manifest_signature_b64 to make it invalid
      seedAttestation();
      db.prepare(
        'UPDATE efos_anchor_attestations SET manifest_signature_b64 = ? WHERE attestation_id = ?',
      ).run(signHash(sha256Hex('totally-wrong-hash')), 'att_test_route_001');

      const res = await app.inject({
        method: 'GET',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/verify`,
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.verified, false);
      assert.ok(body.reasons.includes('manifest_signature_invalid'));
    });

    it('404: job not found (verify)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/rip/jobs/nonexistent-job-xxx/attestation/verify',
      });

      assert.equal(res.statusCode, 404);
    });
  });
});
