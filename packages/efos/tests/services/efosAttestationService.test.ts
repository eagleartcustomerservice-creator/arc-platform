/**
 * EFOS Attestation Service — test suite
 *
 * Covers:
 *   createAnchorAttestation():
 *     - Returns valid attestation_id, hash, signature
 *     - Attestation hash matches sha256 of attestation_json
 *     - Attestation JSON contains correct commitments
 *     - Persists attestation row in DB
 *     - Sets efos_print_jobs.attestation_id
 *
 *   autoCreateAttestationAfterFinalize():
 *     - Creates attestation for finalized signed job
 *     - Is idempotent (skips if already created)
 *     - Skips if manifest not finalized
 *     - Throws if required commitment fields missing
 *
 *   computeChainAnchor():
 *     - Produces deterministic canonical JSON and SHA-256 hash
 *     - Different values produce different hashes
 *
 *   recordChainAnchor() — immutability gate:
 *     - First anchor succeeds and stores chain_anchor_hash
 *     - Idempotent OK for identical values
 *     - Governance breach for different values
 *     - Logs breach event to efos_attestation_events
 *     - Logs anchored event to both tables
 *
 *   rotateAttestation():
 *     - Creates new attestation when anchored
 *     - Preserves old attestation row immutably
 *     - Rejects when not anchored
 *     - Rejects when no attestation exists
 *     - Logs rotation and creation events
 *
 *   getAttestationSigningConfig():
 *     - Throws when env vars missing
 *     - Returns config from EFOS_ATTESTATION_SIGNING_* env vars
 *     - Falls back to EFOS_MANIFEST_SIGNING_* env vars
 *
 *   Round-trip:
 *     - Create → verify signature from DB data
 */

import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { migrate } from '../../../../src/db/migrate.js';
import {
  createAnchorAttestation,
  autoCreateAttestationAfterFinalize,
  recordChainAnchor,
  getAttestationSigningConfig,
  computeChainAnchor,
  rotateAttestation,
} from '../../src/services/efosAttestationService.js';
import { verifyManifestHash } from '../../src/services/efosManifestSigning.js';
import { sha256Hex } from '../../src/services/efosUtil.js';

// ── Helpers ─────────────────────────────────────────────────────

let db: any;

const NOW = new Date().toISOString();
const JOB_ID = 'job-attest-001';
const MANIFEST_ID = 'm_attest_test_01';

// Generate Ed25519 keypair for tests
const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
const PUBLIC_KEY_PEM = publicKey.export({ type: 'spki', format: 'pem' }) as string;
const PUBKEY_ID = 'test-attest-pubkey-001';

const MANIFEST_JSON = '{"schema":"efos.print_manifest.v1","test":true}';
const MANIFEST_HASH = sha256Hex(MANIFEST_JSON);
const MERKLE_ROOT = sha256Hex('merkle-root-data');
const TRANSPORT_HASH = sha256Hex('transport-opts-data');

// Sign the manifest hash for tests
function signHash(hashHex: string): string {
  const hashBytes = Buffer.from(hashHex, 'hex');
  const sig = crypto.sign(null, hashBytes, PRIVATE_KEY_PEM);
  return sig.toString('base64');
}

const MANIFEST_SIG_B64 = signHash(MANIFEST_HASH);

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

function seedJob(opts?: { attestationId?: string | null }): void {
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
  `).run(JOB_ID, MANIFEST_ID, opts?.attestationId ?? null, NOW, NOW);
}

function seedManifest(opts?: {
  finalizedAt?: string | null;
  manifestJson?: string | null;
  manifestHash?: string | null;
  merkleRoot?: string | null;
  transportHash?: string | null;
  sigB64?: string | null;
  sigAlg?: string | null;
  pubkeyId?: string | null;
}): void {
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
      ?, ?, ?,
      ?, ?, ?
    )
  `).run(
    MANIFEST_ID,
    JOB_ID,
    opts && 'merkleRoot' in opts ? opts.merkleRoot : MERKLE_ROOT,
    opts && 'transportHash' in opts ? opts.transportHash : TRANSPORT_HASH,
    opts && 'manifestJson' in opts ? opts.manifestJson : MANIFEST_JSON,
    opts && 'manifestHash' in opts ? opts.manifestHash : MANIFEST_HASH,
    opts && 'sigAlg' in opts ? opts.sigAlg : 'Ed25519',
    opts && 'sigB64' in opts ? opts.sigB64 : MANIFEST_SIG_B64,
    opts && 'pubkeyId' in opts ? opts.pubkeyId : PUBKEY_ID,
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

// ── Setup ──────────────────────────────────────────────────────

before(() => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');
});

after(() => db.close());

beforeEach(() => {
  db.prepare('DELETE FROM efos_attestation_events').run();
  db.prepare('DELETE FROM efos_anchor_attestations').run();
  db.prepare('DELETE FROM efos_signing_pubkeys').run();
  db.prepare('DELETE FROM efos_strip_events').run();
  db.prepare('DELETE FROM efos_print_manifest_tiles').run();
  db.prepare('DELETE FROM efos_print_manifests').run();
  db.prepare('DELETE FROM efos_print_jobs').run();
  db.prepare('DELETE FROM efos_transport_profiles').run();
});

// ── createAnchorAttestation Tests ──────────────────────────────

describe('createAnchorAttestation', () => {
  it('returns valid attestation_id, hash, and signature', () => {
    seedJob();
    seedManifest();

    const result = createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: null,
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });

    assert.ok(result.attestation_id.startsWith('att_'));
    assert.equal(result.attestation_hash.length, 64);
    assert.ok(result.attestation_signature_b64.length > 0);
    assert.ok(result.attested_at);
  });

  it('attestation hash matches sha256 of attestation_json', () => {
    seedJob();
    seedManifest();

    const result = createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: null,
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });

    const row = db.prepare(
      'SELECT attestation_json, attestation_hash FROM efos_anchor_attestations WHERE attestation_id = ?',
    ).get(result.attestation_id) as any;

    const computed = sha256Hex(row.attestation_json);
    assert.equal(row.attestation_hash, computed);
    assert.equal(result.attestation_hash, computed);
  });

  it('attestation JSON contains correct commitments', () => {
    seedJob();
    seedManifest();

    const result = createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: 'abc123sha',
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });

    const row = db.prepare(
      'SELECT attestation_json FROM efos_anchor_attestations WHERE attestation_id = ?',
    ).get(result.attestation_id) as any;

    const parsed = JSON.parse(row.attestation_json);
    assert.equal(parsed.schema, 'efos.anchor_attestation.v1');
    assert.equal(parsed.commitments.merkle_root_sha256, MERKLE_ROOT);
    assert.equal(parsed.commitments.manifest_hash, MANIFEST_HASH);
    assert.equal(parsed.commitments.transport_options_hash, TRANSPORT_HASH);
    assert.equal(parsed.engine.engine_build_id, 'engine-v1');
    assert.equal(parsed.engine.engine_git_sha, 'abc123sha');
    assert.equal(parsed.manifest_signature.alg, 'Ed25519');
    assert.equal(parsed.manifest_signature.signature_b64, MANIFEST_SIG_B64);
  });

  it('persists attestation row in DB', () => {
    seedJob();
    seedManifest();

    const result = createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: null,
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });

    const row = db.prepare(
      'SELECT * FROM efos_anchor_attestations WHERE attestation_id = ?',
    ).get(result.attestation_id) as any;

    assert.ok(row);
    assert.equal(row.attestation_version, 'efos.anchor_attestation.v1');
    assert.equal(row.job_id, JOB_ID);
    assert.equal(row.manifest_id, MANIFEST_ID);
    assert.equal(row.merkle_root_sha256, MERKLE_ROOT);
    assert.equal(row.manifest_hash, MANIFEST_HASH);
    assert.equal(row.transport_options_hash, TRANSPORT_HASH);
    assert.equal(row.attestation_sig_alg, 'Ed25519');
    assert.equal(row.attestation_pubkey_id, PUBKEY_ID);
    assert.ok(row.attested_at);
  });

  it('sets efos_print_jobs.attestation_id', () => {
    seedJob();
    seedManifest();

    const result = createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: null,
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });

    const job = db.prepare(
      'SELECT attestation_id FROM efos_print_jobs WHERE job_id = ?',
    ).get(JOB_ID) as any;

    assert.equal(job.attestation_id, result.attestation_id);
  });
});

// ── autoCreateAttestationAfterFinalize Tests ───────────────────

describe('autoCreateAttestationAfterFinalize', () => {
  it('creates attestation for finalized signed job', () => {
    seedJob();
    seedManifest();
    seedPubkey();

    // Set env vars for signing config
    const origKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
    const origId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
    const origPub = process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = PRIVATE_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = PUBKEY_ID;
    process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = PUBLIC_KEY_PEM;

    try {
      const result = autoCreateAttestationAfterFinalize(db, JOB_ID);
      assert.equal(result.ok, true);
      assert.equal(result.skipped, false);
      assert.ok(result.attestation_id);
      assert.ok(result.attestation_hash);
      assert.ok(result.attestation_signature_b64);
      assert.ok(result.attested_at);

      // Verify job has attestation_id set
      const job = db.prepare('SELECT attestation_id FROM efos_print_jobs WHERE job_id = ?').get(JOB_ID) as any;
      assert.equal(job.attestation_id, result.attestation_id);
    } finally {
      if (origKey) process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origKey;
      else delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
      if (origId) process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = origId;
      else delete process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
      if (origPub) process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = origPub;
      else delete process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
    }
  });

  it('is idempotent — skips if already created', () => {
    seedJob({ attestationId: 'att_existing_123' });
    seedManifest();

    const result = autoCreateAttestationAfterFinalize(db, JOB_ID);
    assert.equal(result.ok, true);
    assert.equal(result.skipped, true);
    assert.equal(result.attestation_id, undefined);
  });

  it('skips if manifest not finalized', () => {
    seedJob();
    seedManifest({ finalizedAt: null, manifestJson: null });

    const result = autoCreateAttestationAfterFinalize(db, JOB_ID);
    assert.equal(result.ok, true);
    assert.equal(result.skipped, true);
  });

  it('throws if required commitment fields missing', () => {
    seedJob();
    seedManifest({ merkleRoot: null });

    const origKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
    const origId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
    const origPub = process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = PRIVATE_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = PUBKEY_ID;
    process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = PUBLIC_KEY_PEM;

    try {
      assert.throws(
        () => autoCreateAttestationAfterFinalize(db, JOB_ID),
        /merkle_root_sha256/,
      );
    } finally {
      if (origKey) process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origKey;
      else delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
      if (origId) process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = origId;
      else delete process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
      if (origPub) process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = origPub;
      else delete process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
    }
  });

  it('logs attestation.created event to efos_strip_events', () => {
    seedJob();
    seedManifest();
    seedPubkey();

    const origKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
    const origId = process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
    const origPub = process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = PRIVATE_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = PUBKEY_ID;
    process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = PUBLIC_KEY_PEM;

    try {
      autoCreateAttestationAfterFinalize(db, JOB_ID);

      const events = db.prepare(
        "SELECT * FROM efos_strip_events WHERE job_id = ? AND event_type = 'attestation.created'",
      ).all(JOB_ID) as any[];

      assert.equal(events.length, 1);
      const details = JSON.parse(events[0].details_json);
      assert.ok(details.attestation_id);
      assert.ok(details.attestation_hash);
      assert.equal(details.pubkey_id, PUBKEY_ID);
    } finally {
      if (origKey) process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origKey;
      else delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
      if (origId) process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = origId;
      else delete process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID;
      if (origPub) process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = origPub;
      else delete process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM;
    }
  });
});

// ── computeChainAnchor Tests ──────────────────────────────────

describe('computeChainAnchor', () => {
  it('produces deterministic canonical JSON and SHA-256 hash', () => {
    const result = computeChainAnchor({
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: '0xdeadbeef',
      chain_anchor_type: 'calldata',
    });
    assert.ok(result.chain_anchor_json.length > 0);
    assert.equal(result.chain_anchor_hash.length, 64);

    // Calling again with same args produces same hash
    const result2 = computeChainAnchor({
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: '0xdeadbeef',
      chain_anchor_type: 'calldata',
    });
    assert.equal(result.chain_anchor_hash, result2.chain_anchor_hash);
    assert.equal(result.chain_anchor_json, result2.chain_anchor_json);
  });

  it('different values produce different hashes', () => {
    const a = computeChainAnchor({
      chain: 'ethereum', chain_network: 'mainnet',
      chain_tx_hash: '0xaaa', chain_anchor_type: 'calldata',
    });
    const b = computeChainAnchor({
      chain: 'ethereum', chain_network: 'mainnet',
      chain_tx_hash: '0xbbb', chain_anchor_type: 'calldata',
    });
    assert.notEqual(a.chain_anchor_hash, b.chain_anchor_hash);
  });
});

// ── recordChainAnchor Tests (immutability gate) ──────────────

describe('recordChainAnchor — immutability gate', () => {
  function createTestAttestation(): string {
    seedJob();
    seedManifest();
    const attResult = createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: null,
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });
    return attResult.attestation_id;
  }

  it('first anchor succeeds and stores chain_anchor_hash', () => {
    const attId = createTestAttestation();

    const result = recordChainAnchor(db, {
      attestation_id: attId,
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: '0xdeadbeef123456',
      chain_anchor_type: 'calldata',
    });

    assert.equal(result.anchored, true);
    assert.equal(result.idempotent, false);
    assert.equal(result.chain_anchor_hash.length, 64);
    assert.ok(result.anchored_at);

    // Verify DB has chain_anchor_json + chain_anchor_hash
    const row = db.prepare(
      'SELECT chain, chain_anchor_json, chain_anchor_hash, anchored_at FROM efos_anchor_attestations WHERE attestation_id = ?',
    ).get(attId) as any;

    assert.equal(row.chain, 'ethereum');
    assert.ok(row.chain_anchor_json);
    assert.equal(row.chain_anchor_hash, result.chain_anchor_hash);
    assert.ok(row.anchored_at);
  });

  it('idempotent OK for identical values', () => {
    const attId = createTestAttestation();
    const anchorArgs = {
      attestation_id: attId,
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: '0xdeadbeef123456',
      chain_anchor_type: 'calldata',
    };

    // First anchor
    const first = recordChainAnchor(db, anchorArgs);
    assert.equal(first.idempotent, false);

    // Same values again — idempotent
    const second = recordChainAnchor(db, anchorArgs);
    assert.equal(second.anchored, true);
    assert.equal(second.idempotent, true);
    assert.equal(second.chain_anchor_hash, first.chain_anchor_hash);
    assert.equal(second.anchored_at, first.anchored_at);
  });

  it('governance breach for different values', () => {
    const attId = createTestAttestation();

    // First anchor
    recordChainAnchor(db, {
      attestation_id: attId,
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: '0xaaa',
      chain_anchor_type: 'calldata',
    });

    // Different tx_hash — governance breach
    assert.throws(
      () => recordChainAnchor(db, {
        attestation_id: attId,
        chain: 'ethereum',
        chain_network: 'mainnet',
        chain_tx_hash: '0xbbb',
        chain_anchor_type: 'calldata',
      }),
      /immutability breach/,
    );
  });

  it('governance breach logs event to efos_attestation_events', () => {
    const attId = createTestAttestation();

    recordChainAnchor(db, {
      attestation_id: attId,
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: '0xaaa',
      chain_anchor_type: 'calldata',
    });

    try {
      recordChainAnchor(db, {
        attestation_id: attId,
        chain: 'ethereum',
        chain_network: 'mainnet',
        chain_tx_hash: '0xbbb',
        chain_anchor_type: 'calldata',
      });
    } catch {
      // expected
    }

    const events = db.prepare(
      "SELECT * FROM efos_attestation_events WHERE attestation_id = ? AND event_type = 'governance.chain_anchor_immutability_breach'",
    ).all(attId) as any[];

    assert.equal(events.length, 1);
    const details = JSON.parse(events[0].details_json);
    assert.ok(details.expected_hash);
    assert.ok(details.incoming_hash);
    assert.notEqual(details.expected_hash, details.incoming_hash);
  });

  it('logs attestation.anchored event to efos_attestation_events and strip_events', () => {
    const attId = createTestAttestation();

    recordChainAnchor(db, {
      attestation_id: attId,
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: '0xabc',
      chain_anchor_type: 'calldata',
    });

    // Check efos_attestation_events
    const attEvents = db.prepare(
      "SELECT * FROM efos_attestation_events WHERE attestation_id = ? AND event_type = 'attestation.anchored'",
    ).all(attId) as any[];
    assert.equal(attEvents.length, 1);
    const details = JSON.parse(attEvents[0].details_json);
    assert.equal(details.chain, 'ethereum');
    assert.equal(details.chain_tx_hash, '0xabc');
    assert.ok(details.chain_anchor_hash);

    // Check efos_strip_events (backward compat)
    const stripEvents = db.prepare(
      "SELECT * FROM efos_strip_events WHERE job_id = ? AND event_type = 'attestation.anchored'",
    ).all(JOB_ID) as any[];
    assert.equal(stripEvents.length, 1);
  });
});

// ── getAttestationSigningConfig Tests ──────────────────────────

describe('getAttestationSigningConfig', () => {
  it('throws when no signing env vars are set', () => {
    const origAKey = process.env.EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM;
    const origMKey = process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;
    delete process.env.EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM;
    delete process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM;

    try {
      assert.throws(
        () => getAttestationSigningConfig(),
        /terminal config fault/,
      );
    } finally {
      if (origAKey) process.env.EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM = origAKey;
      if (origMKey) process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = origMKey;
    }
  });

  it('returns config from EFOS_ATTESTATION_SIGNING_* env vars', () => {
    const orig = {
      aKey: process.env.EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM,
      aId: process.env.EFOS_ATTESTATION_SIGNING_PUBKEY_ID,
      aPub: process.env.EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM,
      mKey: process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM,
      mId: process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID,
      mPub: process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM,
    };

    process.env.EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM = 'att-key';
    process.env.EFOS_ATTESTATION_SIGNING_PUBKEY_ID = 'att-id';
    process.env.EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM = 'att-pub';
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = 'manifest-key';
    process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = 'manifest-id';
    process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = 'manifest-pub';

    try {
      const config = getAttestationSigningConfig();
      // Should prefer EFOS_ATTESTATION_SIGNING_* over EFOS_MANIFEST_SIGNING_*
      assert.equal(config.privateKeyPem, 'att-key');
      assert.equal(config.pubkeyId, 'att-id');
      assert.equal(config.pubkeyPem, 'att-pub');
    } finally {
      const restore = (key: string, val: string | undefined) => {
        if (val) process.env[key] = val;
        else delete process.env[key];
      };
      restore('EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM', orig.aKey);
      restore('EFOS_ATTESTATION_SIGNING_PUBKEY_ID', orig.aId);
      restore('EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM', orig.aPub);
      restore('EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM', orig.mKey);
      restore('EFOS_MANIFEST_SIGNING_PUBKEY_ID', orig.mId);
      restore('EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM', orig.mPub);
    }
  });

  it('falls back to EFOS_MANIFEST_SIGNING_* env vars', () => {
    const orig = {
      aKey: process.env.EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM,
      aId: process.env.EFOS_ATTESTATION_SIGNING_PUBKEY_ID,
      aPub: process.env.EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM,
      mKey: process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM,
      mId: process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID,
      mPub: process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM,
    };

    delete process.env.EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM;
    delete process.env.EFOS_ATTESTATION_SIGNING_PUBKEY_ID;
    delete process.env.EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = 'manifest-key';
    process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = 'manifest-id';
    process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = 'manifest-pub';

    try {
      const config = getAttestationSigningConfig();
      assert.equal(config.privateKeyPem, 'manifest-key');
      assert.equal(config.pubkeyId, 'manifest-id');
      assert.equal(config.pubkeyPem, 'manifest-pub');
    } finally {
      const restore = (key: string, val: string | undefined) => {
        if (val) process.env[key] = val;
        else delete process.env[key];
      };
      restore('EFOS_ATTESTATION_SIGNING_PRIVATE_KEY_PEM', orig.aKey);
      restore('EFOS_ATTESTATION_SIGNING_PUBKEY_ID', orig.aId);
      restore('EFOS_ATTESTATION_SIGNING_PUBLIC_KEY_PEM', orig.aPub);
      restore('EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM', orig.mKey);
      restore('EFOS_MANIFEST_SIGNING_PUBKEY_ID', orig.mId);
      restore('EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM', orig.mPub);
    }
  });
});

// ── rotateAttestation Tests ──────────────────────────────────

describe('rotateAttestation', () => {
  function setupEnvVars() {
    const orig = {
      key: process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM,
      id: process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID,
      pub: process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM,
    };
    process.env.EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM = PRIVATE_KEY_PEM;
    process.env.EFOS_MANIFEST_SIGNING_PUBKEY_ID = PUBKEY_ID;
    process.env.EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM = PUBLIC_KEY_PEM;
    return orig;
  }

  function restoreEnvVars(orig: { key?: string; id?: string; pub?: string }) {
    const restore = (k: string, v: string | undefined) => {
      if (v) process.env[k] = v; else delete process.env[k];
    };
    restore('EFOS_MANIFEST_SIGNING_PRIVATE_KEY_PEM', orig.key);
    restore('EFOS_MANIFEST_SIGNING_PUBKEY_ID', orig.id);
    restore('EFOS_MANIFEST_SIGNING_PUBLIC_KEY_PEM', orig.pub);
  }

  function seedAndAnchor(): string {
    seedJob();
    seedManifest();
    seedPubkey();
    const attResult = createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: null,
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });
    // Anchor it
    recordChainAnchor(db, {
      attestation_id: attResult.attestation_id,
      chain: 'ethereum',
      chain_network: 'mainnet',
      chain_tx_hash: '0xdeadbeef',
      chain_anchor_type: 'calldata',
    });
    return attResult.attestation_id;
  }

  it('creates new attestation when current is anchored', () => {
    const oldAttId = seedAndAnchor();
    const orig = setupEnvVars();

    try {
      const result = rotateAttestation(db, JOB_ID);
      assert.ok(result.attestation_id.startsWith('att_'));
      assert.notEqual(result.attestation_id, oldAttId);
      assert.equal(result.previous_attestation_id, oldAttId);
      assert.equal(result.attestation_hash.length, 64);
      assert.ok(result.attested_at);

      // Job points to new attestation
      const job = db.prepare('SELECT attestation_id FROM efos_print_jobs WHERE job_id = ?').get(JOB_ID) as any;
      assert.equal(job.attestation_id, result.attestation_id);
    } finally {
      restoreEnvVars(orig);
    }
  });

  it('preserves old attestation row immutably', () => {
    const oldAttId = seedAndAnchor();
    const orig = setupEnvVars();

    try {
      rotateAttestation(db, JOB_ID);

      // Old attestation row still exists with chain binding intact
      const oldAtt = db.prepare(
        'SELECT chain_tx_hash, chain, chain_network FROM efos_anchor_attestations WHERE attestation_id = ?',
      ).get(oldAttId) as any;

      assert.ok(oldAtt);
      assert.equal(oldAtt.chain_tx_hash, '0xdeadbeef');
      assert.equal(oldAtt.chain, 'ethereum');
    } finally {
      restoreEnvVars(orig);
    }
  });

  it('rejects when attestation not anchored', () => {
    seedJob();
    seedManifest();
    seedPubkey();

    // Create attestation but do NOT anchor it
    createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: null,
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });

    const orig = setupEnvVars();
    try {
      assert.throws(
        () => rotateAttestation(db, JOB_ID),
        /must be anchored/,
      );
    } finally {
      restoreEnvVars(orig);
    }
  });

  it('rejects when no attestation exists', () => {
    seedJob();
    seedManifest();

    const orig = setupEnvVars();
    try {
      assert.throws(
        () => rotateAttestation(db, JOB_ID),
        /not created/,
      );
    } finally {
      restoreEnvVars(orig);
    }
  });

  it('logs attestation.rotated and attestation.created events', () => {
    const oldAttId = seedAndAnchor();
    const orig = setupEnvVars();

    try {
      const result = rotateAttestation(db, JOB_ID);

      const events = db.prepare(
        'SELECT event_type, details_json FROM efos_attestation_events WHERE job_id = ? ORDER BY at',
      ).all(JOB_ID) as any[];

      // Filter for rotation events (skip the anchored event from seedAndAnchor)
      const rotatedEvents = events.filter((e: any) => e.event_type === 'attestation.rotated');
      const createdEvents = events.filter((e: any) => e.event_type === 'attestation.created');

      assert.equal(rotatedEvents.length, 1);
      const rotDetails = JSON.parse(rotatedEvents[0].details_json);
      assert.equal(rotDetails.old_attestation_id, oldAttId);
      assert.equal(rotDetails.new_attestation_id, result.attestation_id);

      assert.equal(createdEvents.length, 1);
      const createDetails = JSON.parse(createdEvents[0].details_json);
      assert.equal(createDetails.attestation_id, result.attestation_id);
      assert.equal(createDetails.rotated_from, oldAttId);
    } finally {
      restoreEnvVars(orig);
    }
  });
});

// ── Round-trip Test ─────────────────────────────────────────────

describe('createAnchorAttestation — round-trip', () => {
  it('create → read → verify attestation signature', () => {
    seedJob();
    seedManifest();
    seedPubkey();

    const result = createAnchorAttestation(db, {
      job_id: JOB_ID,
      manifest_id: MANIFEST_ID,
      merkle_root_sha256: MERKLE_ROOT,
      manifest_hash: MANIFEST_HASH,
      transport_options_hash: TRANSPORT_HASH,
      engine_build_id: 'engine-v1',
      engine_git_sha: null,
      manifest_sig_alg: 'Ed25519',
      manifest_signature_b64: MANIFEST_SIG_B64,
      manifest_pubkey_id: PUBKEY_ID,
      finalized_at: NOW,
      privateKeyPem: PRIVATE_KEY_PEM,
      pubkeyId: PUBKEY_ID,
      pubkeyPem: PUBLIC_KEY_PEM,
    });

    // Read back from DB
    const att = db.prepare(
      `SELECT a.attestation_hash, a.attestation_signature_b64, a.attestation_pubkey_id,
              sp.pubkey_pem
       FROM efos_anchor_attestations a
       LEFT JOIN efos_signing_pubkeys sp ON sp.pubkey_id = a.attestation_pubkey_id
       WHERE a.attestation_id = ?`,
    ).get(result.attestation_id) as any;

    assert.ok(att);
    assert.equal(att.attestation_hash, result.attestation_hash);
    assert.equal(att.pubkey_pem, PUBLIC_KEY_PEM);

    // Verify the attestation signature using verifyManifestHash (reuses Ed25519 verify)
    const verified = verifyManifestHash(
      att.attestation_hash,
      att.attestation_signature_b64,
      att.pubkey_pem,
    );
    assert.equal(verified, true);
  });
});
