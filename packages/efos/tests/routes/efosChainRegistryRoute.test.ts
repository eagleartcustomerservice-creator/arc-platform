/**
 * EFOS Chain/Network Registry Route Tests
 *
 * Covers:
 *   GET /efos/chain-networks (public, enabled only)
 *   GET /admin/efos/chain-networks (admin, all rows)
 *   POST /admin/efos/chain-networks (create)
 *   PATCH /admin/efos/chain-networks/:chain/:network (update)
 *   DELETE /admin/efos/chain-networks/:chain/:network (delete)
 *
 * Also covers anchor endpoint integration:
 *   POST /efos/rip/jobs/:job_id/attestation/anchor
 *     — 400 for unregistered chain/network
 *     — 400 for disabled chain/network
 *     — 400 for invalid tx_hash format
 *     — 200 for valid registered chain + valid tx_hash
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../../../src/db/migrate.js';
import efosRipRoutes from '../../src/routes/efosRipRoutes.js';
import efosChainRegistryRoutes from '../../src/routes/efosChainRegistryRoutes.js';
import { errorHandler } from '../../../../src/utils/response.js';
import { canonicalStringify } from '../../src/services/efosCanonicalJson.js';

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

// Generate Ed25519 keypair for tests
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const PUBLIC_KEY_PEM = publicKey.export({ type: 'spki', format: 'pem' }) as string;
const PUBKEY_ID = 'test-chain-reg-pubkey-001';

function signHash(hashHex: string): string {
  const hashBytes = Buffer.from(hashHex, 'hex');
  const sig = crypto.sign(null, hashBytes, PRIVATE_KEY_PEM);
  return sig.toString('base64');
}

describe('Chain Registry Routes', () => {
  let app: FastifyInstance;
  let db: any;

  const NOW = new Date().toISOString();
  const JOB_ID = 'job-chain-reg-001';
  const MANIFEST_ID = 'm_chain_reg_01';
  const MANIFEST_JSON = JSON.stringify({ schema: 'efos.print_manifest.v1', test: true });
  const MANIFEST_HASH = sha256Hex(MANIFEST_JSON);
  const MERKLE_ROOT = sha256Hex('merkle-root');
  const TRANSPORT_HASH = sha256Hex('transport-opts');
  // Valid EVM tx hash (0x + 64 hex chars)
  const VALID_EVM_TX = '0x' + 'a'.repeat(64);
  const DIFFERENT_EVM_TX = '0x' + 'b'.repeat(64);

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
    await app.register(efosChainRegistryRoutes);
    await app.ready();
  });

  after(async () => {
    await app.close();
    db.close();
  });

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

  // ── Seed helpers ────────────────────────────────────────────

  function seedRegistry(overrides?: { is_enabled?: number }): void {
    db.prepare(`
      INSERT INTO efos_chain_network_registry
      (id, chain, network, tx_hash_kind, is_enabled, explorer_tx_url_template, created_at, updated_at)
      VALUES
      ('cn_eth_mainnet', 'ethereum', 'mainnet', 'evm', ?, 'https://etherscan.io/tx/{tx}', ?, ?),
      ('cn_poly_mainnet', 'polygon', 'mainnet', 'evm', 1, 'https://polygonscan.com/tx/{tx}', ?, ?),
      ('cn_sol_mainnet', 'solana', 'mainnet', 'solana', 1, 'https://solscan.io/tx/{tx}', ?, ?),
      ('cn_btc_mainnet', 'bitcoin', 'mainnet', 'bitcoin', 0, 'https://mempool.space/tx/{tx}', ?, ?)
    `).run(
      overrides?.is_enabled ?? 1,
      NOW, NOW, NOW, NOW, NOW, NOW, NOW, NOW,
    );
  }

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

  function seedJob(): void {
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
        ?, NULL,
        'claimed', ?, ?
      )
    `).run(JOB_ID, MANIFEST_ID, NOW, NOW);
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

  function seedPubkey(): void {
    db.prepare(`
      INSERT OR IGNORE INTO efos_signing_pubkeys (pubkey_id, pubkey_pem, created_at)
      VALUES (?, ?, ?)
    `).run(PUBKEY_ID, PUBLIC_KEY_PEM, NOW);
  }

  function seedAttestation(): string {
    const attId = 'att_chain_reg_001';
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
    const attJson = canonicalStringify(payload);
    const attHash = sha256Hex(attJson);
    const sigB64 = signHash(attHash);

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
      sigB64, PUBKEY_ID,
      NOW, NOW, NOW,
    );

    db.prepare('UPDATE efos_print_jobs SET attestation_id = ? WHERE job_id = ?').run(attId, JOB_ID);
    return attId;
  }

  // ═══════════════════════════════════════════════════════════════
  // GET /efos/chain-networks (public, enabled only)
  // ═══════════════════════════════════════════════════════════════

  describe('GET /efos/chain-networks', () => {
    it('200: returns enabled chains grouped by chain', async () => {
      seedRegistry();

      const res = await app.inject({
        method: 'GET',
        url: '/efos/chain-networks',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.chains));
      // ethereum (enabled), polygon (enabled), solana (enabled) — bitcoin disabled
      assert.ok(body.chains.length >= 3);

      const ethChain = body.chains.find((c: any) => c.chain === 'ethereum');
      assert.ok(ethChain);
      assert.equal(ethChain.networks[0].network, 'mainnet');
      assert.equal(ethChain.networks[0].tx_hash_kind, 'evm');
      assert.ok(ethChain.networks[0].explorer_tx_url_template);
    });

    it('200: excludes disabled entries', async () => {
      seedRegistry();

      const res = await app.inject({
        method: 'GET',
        url: '/efos/chain-networks',
      });

      const body = res.json();
      const btc = body.chains.find((c: any) => c.chain === 'bitcoin');
      assert.equal(btc, undefined); // bitcoin is disabled (is_enabled=0)
    });

    it('200: empty array when no entries', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/efos/chain-networks',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.deepEqual(body.chains, []);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /admin/efos/chain-networks (admin, all rows)
  // ═══════════════════════════════════════════════════════════════

  describe('GET /admin/efos/chain-networks', () => {
    it('200: returns all rows including disabled', async () => {
      seedRegistry();

      const res = await app.inject({
        method: 'GET',
        url: '/admin/efos/chain-networks',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.rows));
      assert.equal(body.rows.length, 4); // all 4 including disabled bitcoin

      const btc = body.rows.find((r: any) => r.chain === 'bitcoin');
      assert.ok(btc);
      assert.equal(btc.is_enabled, 0);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /admin/efos/chain-networks (create)
  // ═══════════════════════════════════════════════════════════════

  describe('POST /admin/efos/chain-networks', () => {
    it('200: creates new chain/network', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/efos/chain-networks',
        payload: {
          chain: 'Arbitrum',
          network: 'Mainnet',
          tx_hash_kind: 'evm',
          is_enabled: 1,
          explorer_tx_url_template: 'https://arbiscan.io/tx/{tx}',
        },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.row);
      assert.equal(body.row.chain, 'arbitrum'); // normalized to lowercase
      assert.equal(body.row.network, 'mainnet');
      assert.equal(body.row.tx_hash_kind, 'evm');
      assert.equal(body.row.is_enabled, 1);

      // Verify in DB
      const row = db.prepare('SELECT * FROM efos_chain_network_registry WHERE chain = ?').get('arbitrum');
      assert.ok(row);
      assert.equal(row.network, 'mainnet');
    });

    it('409: duplicate chain/network', async () => {
      seedRegistry();

      const res = await app.inject({
        method: 'POST',
        url: '/admin/efos/chain-networks',
        payload: {
          chain: 'ethereum',
          network: 'mainnet',
          tx_hash_kind: 'evm',
        },
      });

      assert.equal(res.statusCode, 409);
    });

    it('400: missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/efos/chain-networks',
        payload: {
          chain: 'test',
          // Missing network and tx_hash_kind
        },
      });

      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // PATCH /admin/efos/chain-networks/:chain/:network (update)
  // ═══════════════════════════════════════════════════════════════

  describe('PATCH /admin/efos/chain-networks/:chain/:network', () => {
    it('200: updates tx_hash_kind', async () => {
      seedRegistry();

      const res = await app.inject({
        method: 'PATCH',
        url: '/admin/efos/chain-networks/ethereum/mainnet',
        payload: {
          tx_hash_kind: 'bitcoin',
        },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.row.tx_hash_kind, 'bitcoin');
    });

    it('200: toggles is_enabled', async () => {
      seedRegistry();

      const res = await app.inject({
        method: 'PATCH',
        url: '/admin/efos/chain-networks/ethereum/mainnet',
        payload: {
          is_enabled: 0,
        },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.row.is_enabled, 0);
    });

    it('200: updates explorer_tx_url_template', async () => {
      seedRegistry();

      const res = await app.inject({
        method: 'PATCH',
        url: '/admin/efos/chain-networks/ethereum/mainnet',
        payload: {
          explorer_tx_url_template: 'https://new-explorer.io/tx/{tx}',
        },
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.row.explorer_tx_url_template, 'https://new-explorer.io/tx/{tx}');
    });

    it('404: chain/network not found', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/admin/efos/chain-networks/nonexistent/testnet',
        payload: {
          is_enabled: 0,
        },
      });

      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // DELETE /admin/efos/chain-networks/:chain/:network
  // ═══════════════════════════════════════════════════════════════

  describe('DELETE /admin/efos/chain-networks/:chain/:network', () => {
    it('200: deletes unreferenced chain/network', async () => {
      seedRegistry();

      const res = await app.inject({
        method: 'DELETE',
        url: '/admin/efos/chain-networks/solana/mainnet',
      });

      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.deleted, true);

      // Verify gone from DB
      const row = db.prepare(
        'SELECT 1 FROM efos_chain_network_registry WHERE chain = ? AND network = ?',
      ).get('solana', 'mainnet');
      assert.equal(row, undefined);
    });

    it('409: blocks delete when attestations reference it', async () => {
      seedRegistry();
      seedJob();
      seedManifest();
      seedPubkey();
      const attId = seedAttestation();

      // Anchor to ethereum/mainnet
      db.prepare(`
        UPDATE efos_anchor_attestations
        SET chain = 'ethereum', chain_network = 'mainnet', chain_tx_hash = ?
        WHERE attestation_id = ?
      `).run(VALID_EVM_TX, attId);

      const res = await app.inject({
        method: 'DELETE',
        url: '/admin/efos/chain-networks/ethereum/mainnet',
      });

      assert.equal(res.statusCode, 409);
      const body = res.json();
      assert.ok(body.reason?.includes('attestation'));
    });

    it('404: chain/network not found', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/admin/efos/chain-networks/nonexistent/testnet',
      });

      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Anchor endpoint integration
  // ═══════════════════════════════════════════════════════════════

  describe('POST /attestation/anchor — registry validation', () => {
    it('400: rejects unregistered chain/network', async () => {
      seedRegistry();
      seedJob();
      seedManifest();
      seedPubkey();
      seedAttestation();

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/anchor`,
        payload: {
          chain: 'cosmos',
          chain_network: 'mainnet',
          chain_tx_hash: VALID_EVM_TX,
          chain_anchor_type: 'calldata',
        },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
      assert.ok(body.reason?.includes('Unsupported'));
    });

    it('400: rejects disabled chain/network', async () => {
      seedRegistry();
      seedJob();
      seedManifest();
      seedPubkey();
      seedAttestation();

      // bitcoin is seeded with is_enabled=0
      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/anchor`,
        payload: {
          chain: 'bitcoin',
          chain_network: 'mainnet',
          chain_tx_hash: 'a'.repeat(64),
          chain_anchor_type: 'calldata',
        },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
      assert.ok(body.reason?.includes('Unsupported'));
    });

    it('400: rejects invalid EVM tx_hash format', async () => {
      seedRegistry();
      seedJob();
      seedManifest();
      seedPubkey();
      seedAttestation();

      const res = await app.inject({
        method: 'POST',
        url: `/efos/rip/jobs/${JOB_ID}/attestation/anchor`,
        payload: {
          chain: 'ethereum',
          chain_network: 'mainnet',
          chain_tx_hash: '0xdeadbeef', // too short for EVM
          chain_anchor_type: 'calldata',
        },
      });

      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
      assert.ok(body.reason?.includes('EVM'));
    });

    it('200: accepts valid EVM tx_hash for registered chain', async () => {
      seedRegistry();
      seedJob();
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
      assert.equal(body.idempotent, false);
      assert.ok(body.chain_anchor_hash);
      assert.equal(body.chain_anchor_hash.length, 64);
    });
  });
});
