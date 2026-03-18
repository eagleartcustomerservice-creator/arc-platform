/**
 * EFOS Manifest Signing — test suite
 *
 * Covers:
 *   signManifestHash():
 *     - Returns valid base64 signature with Ed25519 algorithm
 *     - Signature is deterministic for same input + key
 *
 *   verifyManifestHash():
 *     - Returns true for valid signature
 *     - Returns false for wrong hash
 *     - Returns false for wrong pubkey
 *     - Returns false for tampered signature
 *
 *   persistManifestSignature():
 *     - Stores all columns on manifest row
 *
 *   ensureSigningPubkey():
 *     - Inserts pubkey row
 *     - Is idempotent (INSERT OR IGNORE)
 *
 *   getSigningConfig():
 *     - Throws when env vars missing
 *     - Returns config when env vars present
 *
 *   Round-trip:
 *     - Generate keypair → sign → persist → read → verify
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { migrate } from '../../../../src/db/migrate.js';
import {
  signManifestHash,
  verifyManifestHash,
  persistManifestSignature,
  ensureSigningPubkey,
  getSigningConfig,
} from '../../src/services/efosManifestSigning.js';
import { sha256Hex } from '../../src/services/efosUtil.js';

// ── Helpers ─────────────────────────────────────────────────────

let db: any;

const NOW = new Date().toISOString();
const JOB_ID = 'job-signing-001';
const MANIFEST_ID = 'm_signing_test_01';

// Generate Ed25519 keypair for tests
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const PUBLIC_KEY_PEM = publicKey.export({ type: 'spki', format: 'pem' }) as string;
const PUBKEY_ID = 'test-pubkey-001';

// Second keypair for "wrong key" tests
const { publicKey: wrongPub } = crypto.generateKeyPairSync('ed25519');
const WRONG_PUBLIC_KEY_PEM = wrongPub.export({ type: 'spki', format: 'pem' }) as string;

const MANIFEST_JSON = '{"schema":"efos.print_manifest.v1","test":true}';
const MANIFEST_HASH = sha256Hex(MANIFEST_JSON);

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
      status, created_at, updated_at
    ) VALUES (
      ?, 'abc123', 'spec-hash-001',
      360, 360, 7200, 4800, 512,
      'engine-v1', 'tp-001',
      'claimed', ?, ?
    )
  `).run(JOB_ID, NOW, NOW);
}

function seedManifest(): void {
  db.prepare(`
    INSERT INTO efos_print_manifests (
      manifest_id, job_id, manifest_version, render_snapshot_hash,
      input_sha256, raster_width_px, raster_height_px,
      tile_w, tile_h, tiles_x, tiles_y, tile_count,
      tile_order, leaf_hash_alg, merkle_hash_alg,
      transport_profile_id, cups_queue,
      manifest_json, manifest_hash, finalized_at,
      created_at, updated_at
    ) VALUES (
      ?, ?, 'efos.print_manifest.v1', 'rsh-test',
      'abc123', 7200, 4800,
      512, 512, 15, 10, 150,
      'row_major_ty_tx', 'sha256', 'sha256',
      'tp-001', 'EpsonP5370',
      ?, ?, ?,
      ?, ?
    )
  `).run(MANIFEST_ID, JOB_ID, MANIFEST_JSON, MANIFEST_HASH, NOW, NOW, NOW);
}

// ── Setup ──────────────────────────────────────────────────────

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => db.close());

beforeEach(() => {
  db.prepare('DELETE FROM efos_signing_pubkeys').run();
  db.prepare('DELETE FROM efos_strip_events').run();
  db.prepare('DELETE FROM efos_print_manifest_tiles').run();
  db.prepare('DELETE FROM efos_print_manifests').run();
  db.prepare('DELETE FROM efos_print_jobs').run();
  db.prepare('DELETE FROM efos_transport_profiles').run();
});

// ── signManifestHash Tests ──────────────────────────────────────

describe('signManifestHash', () => {
  it('returns valid base64 signature with Ed25519 algorithm', () => {
    const result = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);

    assert.equal(result.alg, 'Ed25519');
    assert.ok(result.signature_b64.length > 0);
    // Ed25519 signatures are 64 bytes = 88 chars in base64
    const sigBytes = Buffer.from(result.signature_b64, 'base64');
    assert.equal(sigBytes.length, 64);
  });

  it('produces deterministic signature for same input + key', () => {
    const sig1 = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);
    const sig2 = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);
    assert.equal(sig1.signature_b64, sig2.signature_b64);
  });
});

// ── verifyManifestHash Tests ────────────────────────────────────

describe('verifyManifestHash', () => {
  it('returns true for valid signature', () => {
    const { signature_b64 } = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);
    const valid = verifyManifestHash(MANIFEST_HASH, signature_b64, PUBLIC_KEY_PEM);
    assert.equal(valid, true);
  });

  it('returns false for wrong hash', () => {
    const { signature_b64 } = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);
    const wrongHash = sha256Hex('different-content');
    const valid = verifyManifestHash(wrongHash, signature_b64, PUBLIC_KEY_PEM);
    assert.equal(valid, false);
  });

  it('returns false for wrong pubkey', () => {
    const { signature_b64 } = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);
    const valid = verifyManifestHash(MANIFEST_HASH, signature_b64, WRONG_PUBLIC_KEY_PEM);
    assert.equal(valid, false);
  });

  it('returns false for tampered signature', () => {
    const { signature_b64 } = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);
    // Tamper: flip one byte
    const sigBuf = Buffer.from(signature_b64, 'base64');
    sigBuf[0] = sigBuf[0] ^ 0xff;
    const tampered = sigBuf.toString('base64');
    const valid = verifyManifestHash(MANIFEST_HASH, tampered, PUBLIC_KEY_PEM);
    assert.equal(valid, false);
  });
});

// ── persistManifestSignature Tests ──────────────────────────────

describe('persistManifestSignature', () => {
  it('stores all signature columns on manifest row', () => {
    seedJob();
    seedManifest();

    const { signature_b64 } = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);

    persistManifestSignature(db, {
      manifest_id: MANIFEST_ID,
      manifest_hash: MANIFEST_HASH,
      signature_b64,
      alg: 'Ed25519',
      pubkey_id: PUBKEY_ID,
    });

    const row = db.prepare(
      'SELECT manifest_hash, manifest_sig_alg, manifest_signature_b64, manifest_pubkey_id, manifest_signed_at FROM efos_print_manifests WHERE manifest_id = ?',
    ).get(MANIFEST_ID);

    assert.equal(row.manifest_hash, MANIFEST_HASH);
    assert.equal(row.manifest_sig_alg, 'Ed25519');
    assert.equal(row.manifest_signature_b64, signature_b64);
    assert.equal(row.manifest_pubkey_id, PUBKEY_ID);
    assert.ok(row.manifest_signed_at);
  });
});

// ── ensureSigningPubkey Tests ───────────────────────────────────

describe('ensureSigningPubkey', () => {
  it('inserts pubkey row', () => {
    ensureSigningPubkey(db, PUBKEY_ID, PUBLIC_KEY_PEM);

    const row = db.prepare('SELECT * FROM efos_signing_pubkeys WHERE pubkey_id = ?').get(PUBKEY_ID);
    assert.ok(row);
    assert.equal(row.pubkey_id, PUBKEY_ID);
    assert.equal(row.pubkey_pem, PUBLIC_KEY_PEM);
    assert.ok(row.created_at);
  });

  it('is idempotent (INSERT OR IGNORE)', () => {
    ensureSigningPubkey(db, PUBKEY_ID, PUBLIC_KEY_PEM);
    ensureSigningPubkey(db, PUBKEY_ID, PUBLIC_KEY_PEM);

    const count = db.prepare('SELECT COUNT(*) as cnt FROM efos_signing_pubkeys WHERE pubkey_id = ?').get(PUBKEY_ID);
    assert.equal(count.cnt, 1);
  });
});

// ── getSigningConfig Tests ──────────────────────────────────────

describe('getSigningConfig', () => {
  it('throws when EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM is missing', () => {
    const origKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
    const origId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
    delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
    delete process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;

    try {
      assert.throws(
        () => getSigningConfig(),
        /EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM.*terminal config fault/,
      );
    } finally {
      if (origKey) process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origKey;
      if (origId) process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = origId;
    }
  });

  it('throws when EFOS_MANIFEST_SIGNING_PUBKEY_ID is missing', () => {
    const origKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
    const origId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = PRIVATE_KEY_PEM;
    delete process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;

    try {
      assert.throws(
        () => getSigningConfig(),
        /EFOS_MANIFEST_SIGNING_PUBKEY_ID.*terminal config fault/,
      );
    } finally {
      if (origKey) {
        process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origKey;
      } else {
        delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
      }
      if (origId) process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = origId;
    }
  });

  it('returns config when env vars are present', () => {
    const origKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
    const origId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = PRIVATE_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = PUBKEY_ID;

    try {
      const config = getSigningConfig();
      assert.equal(config.privateKeyPem, PRIVATE_KEY_PEM);
      assert.equal(config.pubkeyId, PUBKEY_ID);
    } finally {
      if (origKey) {
        process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origKey;
      } else {
        delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
      }
      if (origId) {
        process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = origId;
      } else {
        delete process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
      }
    }
  });
});

// ── Round-trip Test ─────────────────────────────────────────────

describe('signManifestHash — round-trip', () => {
  it('generate keypair → sign → persist → read → verify', () => {
    seedJob();
    seedManifest();

    // Register pubkey
    ensureSigningPubkey(db, PUBKEY_ID, PUBLIC_KEY_PEM);

    // Sign
    const { signature_b64, alg } = signManifestHash(MANIFEST_HASH, PRIVATE_KEY_PEM);

    // Persist
    persistManifestSignature(db, {
      manifest_id: MANIFEST_ID,
      manifest_hash: MANIFEST_HASH,
      signature_b64,
      alg,
      pubkey_id: PUBKEY_ID,
    });

    // Read back from DB
    const m = db.prepare(
      `SELECT m.manifest_hash, m.manifest_signature_b64, m.manifest_pubkey_id,
              sp.pubkey_pem
       FROM efos_print_manifests m
       LEFT JOIN efos_signing_pubkeys sp ON sp.pubkey_id = m.manifest_pubkey_id
       WHERE m.manifest_id = ?`,
    ).get(MANIFEST_ID);

    assert.ok(m);
    assert.equal(m.manifest_hash, MANIFEST_HASH);
    assert.equal(m.manifest_signature_b64, signature_b64);
    assert.equal(m.pubkey_pem, PUBLIC_KEY_PEM);

    // Verify from DB data
    const verified = verifyManifestHash(m.manifest_hash, m.manifest_signature_b64, m.pubkey_pem);
    assert.equal(verified, true);
  });
});
