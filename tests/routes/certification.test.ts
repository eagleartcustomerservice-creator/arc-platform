/**
 * Certification Route Tests (Sprint P15)
 *
 * Tests the optical certification routes:
 * - GET /ops/certifications/:cert_id
 * - GET /ops/certifications/master/:master_id
 * - POST /public/verify-certificate (POST body)
 * - GET /public/verify-certificate (query params)
 *
 * Skips mutation-based POST endpoints (issue, physical) since they require
 * the full CertificationService pipeline. Focuses on read/verify paths.
 *
 * 8 tests across 3 describe blocks.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { randomUUID, createHash } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import certificationRoutes from '../../dist-app/routes/certification.js';

// ============================================================
// HELPERS
// ============================================================

let app: FastifyInstance;
let db: any;

function seedPerson(personId?: string): string {
  const id = personId || `person-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, full_name, identity_type, created_at, updated_at)
     VALUES (?, 'Test Technician', 'lab_technician', ?, ?)`
  ).run(id, now, now);
  return id;
}

function seedEra(): string {
  const id = `era-${randomUUID().slice(0, 8)}`;
  db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES (?, 'active')`).run(id);
  return id;
}

function seedMasterAsset(masterId?: string): string {
  const id = masterId || `master-${randomUUID().slice(0, 8)}`;
  const personId = seedPerson();
  const eraId = seedEra();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'activated', 'active_circulation', ?, ?, ?)`
  ).run(id, `Test Asset ${id}`, personId, eraId, randomUUID(), now, now);
  return id;
}

function seedCertification(opts?: {
  certId?: string;
  masterId?: string;
  certNumber?: string;
  qrCodeHash?: string;
}): { certId: string; certNumber: string; qrCodeHash: string; masterId: string } {
  const certId = opts?.certId || randomUUID();
  const masterId = opts?.masterId || seedMasterAsset();
  const certNumber = opts?.certNumber || `EFA-CERT-${randomUUID().slice(0, 8).toUpperCase()}`;
  const qrCodeHash = opts?.qrCodeHash || createHash('sha256').update(certId).digest('hex');
  const technicianId = seedPerson();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO optical_certifications (
      certificate_id, master_id, certificate_number,
      certifying_technician_person_id, certification_date,
      fidelity_score, precision_level,
      light_temperature_k, color_profile, camera_system, lens_spec,
      color_accuracy_delta_e, resolution_ppi, qr_code_hash,
      print_authorized, max_edition_size, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    certId, masterId, certNumber,
    technicianId, now,
    95, 5,
    5500, 'sRGB', 'Phase One IQ4', '120mm f/4 Macro',
    1.2, 600, qrCodeHash,
    1, 50, now
  );

  return { certId, certNumber, qrCodeHash, masterId };
}

// ============================================================
// SETUP
// ============================================================

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  app = Fastify({ logger: false });
  (app as any).decorate('db', db);

  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'test-admin',
      roles: ['admin'],
      caps: ['cap:ops.certifications.create', 'cap:ops.certifications.update'],
      ip_ref: '127.0.0.1',
      device_ref: 'test-agent',
    };
  });

  await app.register(certificationRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ============================================================
// TESTS — Lookup
// ============================================================

describe('GET /ops/certifications/:cert_id', () => {
  it('returns certification by certificate_id', async () => {
    const { certId, certNumber } = seedCertification();

    const res = await app.inject({
      method: 'GET',
      url: `/ops/certifications/${certId}`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.certificate_id, certId);
    assert.equal(body.data.certificate_number, certNumber);
  });

  it('returns 404 for non-existent certificate', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/ops/certifications/nonexistent-id',
    });

    assert.equal(res.statusCode, 404);
    assert.equal(res.json().ok, false);
  });
});

describe('GET /ops/certifications/master/:master_id', () => {
  it('returns certification by master_id', async () => {
    const masterId = seedMasterAsset();
    const { certId } = seedCertification({ masterId });

    const res = await app.inject({
      method: 'GET',
      url: `/ops/certifications/master/${masterId}`,
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    assert.equal(body.data.master_id, masterId);
  });

  it('returns 404 when master has no certification', async () => {
    const masterId = seedMasterAsset();

    const res = await app.inject({
      method: 'GET',
      url: `/ops/certifications/master/${masterId}`,
    });

    assert.equal(res.statusCode, 404);
  });
});

// ============================================================
// TESTS — Public verification
// ============================================================

describe('Public certificate verification', () => {
  it('POST /public/verify-certificate with identifier returns result', async () => {
    const { certId, certNumber, qrCodeHash } = seedCertification();

    const res = await app.inject({
      method: 'POST',
      url: '/public/verify-certificate',
      payload: { identifier: certId },
    });

    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.ok, true);
    // Verification result should have valid field
  });

  it('POST /public/verify-certificate with qr_code_hash returns result', async () => {
    const { qrCodeHash } = seedCertification();

    const res = await app.inject({
      method: 'POST',
      url: '/public/verify-certificate',
      payload: { qr_code_hash: qrCodeHash },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });

  it('POST /public/verify-certificate returns 400 with empty body', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/public/verify-certificate',
      payload: {},
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.json().ok, false);
  });

  it('GET /public/verify-certificate with query params works', async () => {
    const { certNumber } = seedCertification();

    const res = await app.inject({
      method: 'GET',
      url: `/public/verify-certificate?certificate_number=${certNumber}`,
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.json().ok, true);
  });
});
