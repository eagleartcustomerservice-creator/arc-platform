/**
 * Admin Evidence + Fingerprint Route Tests
 *
 * Covers all admin evidence endpoints:
 *   POST /admin/evidence/capture-sessions
 *   GET  /admin/evidence/capture-sessions/:session_id
 *   POST /admin/evidence/capture-sessions/:session_id/calibration
 *   POST /admin/evidence/capture-sessions/:session_id/qc-report
 *   GET  /admin/evidence/master-assets/:master_asset_id/packet
 *   GET  /admin/evidence/stats
 *
 *   POST /admin/fingerprints/register
 *   PUT  /admin/fingerprints/:master_asset_id
 *   GET  /admin/fingerprints/:master_asset_id
 *   GET  /admin/fingerprints/stats
 *
 * Uses Fastify inject() with cap-decorated actor.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminEvidenceRoutes from '../../dist-app/routes/adminEvidence.js';

let app: FastifyInstance;
let db: any;
const now = new Date().toISOString();
const MASTER_ID = 'aev-master-1';
const PERSON_ID = 'aev-person-1';

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Seed minimal data
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', 'AEV User', ?, ?)`,
  ).run(PERSON_ID, now, now);

  db.prepare(
    `INSERT OR IGNORE INTO master_assets
       (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, 'AEV Master', 'era-1', 'mastered', 'active_circulation', 'fp-aev-1', ?, ?)`,
  ).run(MASTER_ID, PERSON_ID, now, now);

  app = Fastify({ logger: false });
  (app as any).decorate('db', db);
  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'aev-admin',
      roles: ['admin'],
      caps: [
        'cap:evidence.write',
        'cap:evidence.read',
        'cap:fingerprint.admin',
      ],
    };
  });

  await app.register(adminEvidenceRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
});

// ═══════════════════════════════════════════════════════════════
// EVIDENCE CAPTURE SESSIONS
// ═══════════════════════════════════════════════════════════════

describe('POST /admin/evidence/capture-sessions', () => {
  it('201 — creates a capture session with required fields only', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions',
      body: { master_asset_id: MASTER_ID },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.session?.session_id);
    assert.equal(body.session.master_asset_id, MASTER_ID);
  });

  it('201 — creates a capture session with full optional fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions',
      body: {
        master_asset_id: MASTER_ID,
        operator_id: 'aev-op-1',
        capture_device_fingerprint: 'Phase One IQ4',
        lighting_profile: { type: 'strobe', lux: 8000 },
        polarization_profile: { angle: 45 },
        notes: 'Test session',
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.session.operator_id, 'aev-op-1');
    assert.equal(body.session.capture_device_fingerprint, 'Phase One IQ4');
  });

  it('400 — rejects when master_asset_id is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions',
      body: {},
    });
    assert.equal(res.statusCode, 400);
  });
});

describe('GET /admin/evidence/capture-sessions/:session_id', () => {
  let sessionId: string;

  before(async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions',
      body: { master_asset_id: MASTER_ID },
    });
    sessionId = res.json().session.session_id;
  });

  it('200 — returns session by session_id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/evidence/capture-sessions/${sessionId}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.session.session_id, sessionId);
  });

  it('404 — returns error for unknown session_id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/evidence/capture-sessions/does-not-exist',
    });
    assert.equal(res.statusCode, 404);
  });
});

describe('POST /admin/evidence/capture-sessions/:session_id/calibration', () => {
  let sessionId: string;

  before(async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions',
      body: { master_asset_id: MASTER_ID },
    });
    sessionId = res.json().session.session_id;
  });

  it('201 — creates a calibration bundle', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/evidence/capture-sessions/${sessionId}/calibration`,
      body: {
        icc_profile_name: 'ProPhoto RGB',
        target_chart_id: 'X-Rite',
        delta_e_stats: { mean: 1.2, max: 3.1 },
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.bundle?.bundle_id);
    assert.equal(body.bundle.session_id, sessionId);
    assert.equal(body.bundle.icc_profile_name, 'ProPhoto RGB');
  });

  it('201 — calibration_hash is a 64-char hex string', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/evidence/capture-sessions/${sessionId}/calibration`,
      body: {},
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.equal(body.bundle.calibration_hash.length, 64);
  });

  it('404 — returns error for unknown session_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions/does-not-exist/calibration',
      body: {},
    });
    assert.equal(res.statusCode, 404);
  });
});

describe('POST /admin/evidence/capture-sessions/:session_id/qc-report', () => {
  let sessionId: string;

  before(async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions',
      body: { master_asset_id: MASTER_ID },
    });
    sessionId = res.json().session.session_id;
  });

  it('201 — creates a QC report with qc_result=pass', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/evidence/capture-sessions/${sessionId}/qc-report`,
      body: {
        checklist: { focus: 'sharp', color: 'accurate' },
        qc_result: 'pass',
      },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.report?.report_id);
    assert.equal(body.report.qc_result, 'pass');
  });

  it('201 — creates a QC report with qc_result=fail', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/evidence/capture-sessions/${sessionId}/qc-report`,
      body: { checklist: { focus: 'blurry' }, qc_result: 'fail' },
    });
    assert.equal(res.statusCode, 201);
    assert.equal(res.json().report.qc_result, 'fail');
  });

  it('400 — rejects when checklist is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/evidence/capture-sessions/${sessionId}/qc-report`,
      body: { qc_result: 'pass' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('400 — rejects invalid qc_result value', async () => {
    const res = await app.inject({
      method: 'POST',
      url: `/admin/evidence/capture-sessions/${sessionId}/qc-report`,
      body: { checklist: { ok: true }, qc_result: 'unknown' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('404 — returns error for unknown session_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions/does-not-exist/qc-report',
      body: { checklist: { ok: true }, qc_result: 'pass' },
    });
    assert.equal(res.statusCode, 404);
  });
});

describe('GET /admin/evidence/master-assets/:master_asset_id/packet', () => {
  const MASTER_WITH_EVIDENCE = 'aev-master-with-ev';

  before(async () => {
    // Seed a second master asset with full evidence
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'AEV With Evidence', 'era-1', 'mastered', 'active_circulation', 'fp-aev-2', ?, ?)`,
    ).run(MASTER_WITH_EVIDENCE, PERSON_ID, now, now);

    // Create session
    const sessionRes = await app.inject({
      method: 'POST',
      url: '/admin/evidence/capture-sessions',
      body: { master_asset_id: MASTER_WITH_EVIDENCE },
    });
    const sessionId = sessionRes.json().session.session_id;

    // Add calibration + QC
    await app.inject({
      method: 'POST',
      url: `/admin/evidence/capture-sessions/${sessionId}/calibration`,
      body: { icc_profile_name: 'sRGB', calibrated_at: now },
    });
    await app.inject({
      method: 'POST',
      url: `/admin/evidence/capture-sessions/${sessionId}/qc-report`,
      body: { checklist: { ok: true }, qc_result: 'pass', qc_signed_at: now },
    });
  });

  it('200 — returns assembled evidence packet', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/evidence/master-assets/${MASTER_WITH_EVIDENCE}/packet`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(body.packet?.evidence_packet_id);
    assert.equal(body.packet.master_asset_id, MASTER_WITH_EVIDENCE);
  });

  it('packet has capture_session_hash (64-char hex)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/evidence/master-assets/${MASTER_WITH_EVIDENCE}/packet`,
    });
    const { packet } = res.json();
    assert.ok(typeof packet.capture_session_hash === 'string');
    assert.equal(packet.capture_session_hash.length, 64);
  });

  it('packet has calibration_bundle_hash (64-char hex)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/evidence/master-assets/${MASTER_WITH_EVIDENCE}/packet`,
    });
    const { packet } = res.json();
    assert.ok(typeof packet.calibration_bundle_hash === 'string');
    assert.equal(packet.calibration_bundle_hash.length, 64);
  });

  it('packet has qc_report_hash (64-char hex)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/evidence/master-assets/${MASTER_WITH_EVIDENCE}/packet`,
    });
    const { packet } = res.json();
    assert.ok(typeof packet.qc_report_hash === 'string');
    assert.equal(packet.qc_report_hash.length, 64);
  });

  it('404 — returns error for master with no evidence session', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/evidence/master-assets/no-evidence-asset/packet',
    });
    assert.equal(res.statusCode, 404);
  });
});

describe('GET /admin/evidence/stats', () => {
  it('200 — returns stats with numeric fields', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/evidence/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(typeof body.total_sessions === 'number');
    assert.ok(typeof body.total_calibrations === 'number');
    assert.ok(typeof body.total_qc_reports === 'number');
    assert.ok(typeof body.pass_rate === 'number');
  });

  it('total_sessions > 0 after test sessions created above', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/evidence/stats' });
    const body = res.json();
    assert.ok(body.total_sessions > 0);
  });
});

// ═══════════════════════════════════════════════════════════════
// FINGERPRINTS
// ═══════════════════════════════════════════════════════════════

const PHASH_A = '0000000000000000';
const PHASH_B = '1111111111111111';

describe('POST /admin/fingerprints/register', () => {
  it('201 — registers a fingerprint for a master asset', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/fingerprints/register',
      body: { master_asset_id: MASTER_ID, phash: PHASH_A },
    });
    assert.equal(res.statusCode, 201);
    const body = res.json();
    assert.ok(body.fingerprint?.fingerprint_id);
    assert.equal(body.fingerprint.master_asset_id, MASTER_ID);
    assert.equal(body.fingerprint.phash, PHASH_A);
  });

  it('400 — rejects when master_asset_id is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/fingerprints/register',
      body: { phash: PHASH_A },
    });
    assert.equal(res.statusCode, 400);
  });

  it('400 — rejects when phash is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/fingerprints/register',
      body: { master_asset_id: MASTER_ID },
    });
    assert.equal(res.statusCode, 400);
  });
});

describe('PUT /admin/fingerprints/:master_asset_id (upsert)', () => {
  const MASTER_PUT = 'aev-master-put';

  before(() => {
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'AEV PUT', 'era-1', 'mastered', 'active_circulation', 'fp-aev-p', ?, ?)`,
    ).run(MASTER_PUT, PERSON_ID, now, now);
  });

  it('200 — upserts (inserts) fingerprint when none exists', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/admin/fingerprints/${MASTER_PUT}`,
      body: { phash: PHASH_A },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.fingerprint.phash, PHASH_A);
  });

  it('200 — upserts (updates) fingerprint with new phash', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/admin/fingerprints/${MASTER_PUT}`,
      body: { phash: PHASH_B },
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.fingerprint.phash, PHASH_B);
  });

  it('400 — rejects when phash is missing', async () => {
    const res = await app.inject({
      method: 'PUT',
      url: `/admin/fingerprints/${MASTER_PUT}`,
      body: {},
    });
    assert.equal(res.statusCode, 400);
  });
});

describe('GET /admin/fingerprints/:master_asset_id', () => {
  it('200 — returns fingerprint for registered master asset', async () => {
    const res = await app.inject({
      method: 'GET',
      url: `/admin/fingerprints/${MASTER_ID}`,
    });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.fingerprint.master_asset_id, MASTER_ID);
    assert.ok(typeof body.fingerprint.phash === 'string');
  });

  it('404 — returns error for unregistered master asset', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/admin/fingerprints/no-fingerprint-here',
    });
    assert.equal(res.statusCode, 404);
  });
});

describe('GET /admin/fingerprints/stats', () => {
  it('200 — returns numeric stats', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/fingerprints/stats' });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.ok(typeof body.total_fingerprints === 'number');
    assert.ok(typeof body.with_dhash === 'number');
    assert.ok(typeof body.with_embed === 'number');
  });

  it('total_fingerprints > 0 after registrations above', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/fingerprints/stats' });
    const body = res.json();
    assert.ok(body.total_fingerprints > 0);
  });
});
