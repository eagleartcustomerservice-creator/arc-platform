/**
 * ARC Trust Gate — Route Tests
 *
 * Tests all 5 endpoints:
 *   POST /v1/arc/assets/:asset_id/provenance/assign
 *   GET  /v1/arc/assets/:asset_id/provenance
 *   POST /v1/arc/chroma/capture-sessions
 *   POST /v1/arc/chroma/capture-sessions/:id/attach-master
 *   POST /v1/arc/artists/:artist_id/verify
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

function migrateInMemory() {
  const Database = require('better-sqlite3');
  const fs = require('fs');
  const path = require('path');
  const tmpDb = new Database(':memory:');
  tmpDb.pragma('journal_mode = WAL');
  tmpDb.pragma('foreign_keys = ON');

  const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
  const files = fs.readdirSync(migrationsDir)
    .filter((f: string) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    tmpDb.exec(sql);
  }
  return tmpDb;
}

const ACTOR_ID = 'test-admin-1';

describe('ARC Trust Gate Routes', () => {
  let app: FastifyInstance;
  let db: any;

  function seedEra() {
    db.pragma('foreign_keys = OFF');
    db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES ('era-1', 'active')`).run();
    db.pragma('foreign_keys = ON');
  }

  function seedPerson(personId: string, identityType = 'artist') {
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES (?, ?, 'Test Person', datetime('now'), datetime('now'))
    `).run(personId, identityType);
    db.pragma('foreign_keys = ON');
  }

  function seedMaster(masterId: string, creatorPersonId = 'person-1') {
    seedEra();
    seedPerson(creatorPersonId);
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO master_assets (
        master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at
      ) VALUES (?, ?, 'Test Asset', 'era-1', 'captured', 'active_circulation',
        'hash-' || ?, datetime('now'), datetime('now'))
    `).run(masterId, creatorPersonId, masterId);
    db.pragma('foreign_keys = ON');
  }

  function seedOpcCert(masterId: string, precisionLevel = 5) {
    const crypto = require('crypto');
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO optical_certifications (
        certificate_id, master_id, certificate_number, fidelity_score,
        precision_level, certification_date, created_at
      ) VALUES (?, ?, ?, 95, ?, datetime('now'), datetime('now'))
    `).run(
      `cert-${crypto.randomUUID()}`,
      masterId,
      `OPC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      precisionLevel,
    );
    db.pragma('foreign_keys = ON');
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrateInMemory();

    app = Fastify({ logger: false });
    app.decorate('db', db);

    // Create the Trust Gate service and decorate
    const { TrustGateService } = await import('../../dist-app/services/trustGate.js');
    app.decorate('trustGateService', new TrustGateService(db, { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }));

    // Mock actor
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = {
        sub: ACTOR_ID,
        actor_person_id: ACTOR_ID,
        roles: ['admin'],
        caps: [],
        scopes: [],
        ip_ref: '127.0.0.1',
        device_ref: 'test-agent',
      };
    });

    // Register routes under /v1/arc prefix
    const arcTrustGateRoutes = (await import('../../dist-app/routes/arcTrustGate.js')).default;
    await app.register(arcTrustGateRoutes, { prefix: '/v1/arc' });

    await app.ready();
  });

  after(async () => {
    await app.close();
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/assets/:asset_id/provenance/assign
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/assets/:asset_id/provenance/assign', () => {
    it('assigns UNVERIFIED provenance', async () => {
      seedMaster('route-1');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/assets/route-1/provenance/assign',
        payload: {
          provenance_class: 'UNVERIFIED',
          evidence_type: 'MANUAL_ADMIN',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.provenance.provenance_class, 'UNVERIFIED');
      assert.equal(body.data.provenance.master_asset_id, 'route-1');
    });

    it('assigns CHROMA_CAPTURED when OPC cert exists', async () => {
      seedMaster('route-2');
      seedOpcCert('route-2', 5);
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/assets/route-2/provenance/assign',
        payload: {
          provenance_class: 'CHROMA_CAPTURED',
          evidence_type: 'CAPTURE_SESSION',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.provenance.provenance_class, 'CHROMA_CAPTURED');
    });

    it('returns 404 when master asset does not exist', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/assets/nonexistent/provenance/assign',
        payload: {
          provenance_class: 'UNVERIFIED',
          evidence_type: 'MANUAL_ADMIN',
        },
      });
      assert.equal(res.statusCode, 404);
    });

    it('returns 400 on invalid provenance_class', async () => {
      seedMaster('route-3');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/assets/route-3/provenance/assign',
        payload: {
          provenance_class: 'INVALID',
          evidence_type: 'MANUAL_ADMIN',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 400 when missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/assets/route-3/provenance/assign',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/assets/:asset_id/provenance
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/assets/:asset_id/provenance', () => {
    it('returns provenance when it exists', async () => {
      seedMaster('route-get-1');
      // Assign first
      await app.inject({
        method: 'POST',
        url: '/v1/arc/assets/route-get-1/provenance/assign',
        payload: {
          provenance_class: 'UNVERIFIED',
          evidence_type: 'MANUAL_ADMIN',
        },
      });

      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/assets/route-get-1/provenance',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.provenance.provenance_class, 'UNVERIFIED');
    });

    it('returns 404 when no provenance exists', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/assets/no-provenance/provenance',
      });
      assert.equal(res.statusCode, 404);
      const body = res.json();
      assert.equal(body.ok, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/chroma/capture-sessions
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/chroma/capture-sessions', () => {
    it('creates a capture session', async () => {
      seedPerson('operator-rt-1');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/chroma/capture-sessions',
        payload: {
          operator_person_id: 'operator-rt-1',
          session_type: 'full_capture',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.session.capture_session_id);
      assert.equal(body.data.session.session_type, 'full_capture');
      assert.equal(body.data.session.status, 'open');
    });

    it('returns 400 on invalid session_type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/chroma/capture-sessions',
        payload: {
          operator_person_id: 'operator-rt-1',
          session_type: 'invalid',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 400 when missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/chroma/capture-sessions',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/chroma/capture-sessions/:id/attach-master
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/chroma/capture-sessions/:id/attach-master', () => {
    it('attaches a master asset to a session', async () => {
      seedMaster('attach-rt-1');
      // Create session first
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/chroma/capture-sessions',
        payload: {
          operator_person_id: 'person-1',
          session_type: 'full_capture',
        },
      });
      const sessionId = createRes.json().data.session.capture_session_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/chroma/capture-sessions/${sessionId}/attach-master`,
        payload: { master_asset_id: 'attach-rt-1' },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.session.master_asset_id, 'attach-rt-1');
    });

    it('returns 404 when session does not exist', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/chroma/capture-sessions/nonexistent/attach-master',
        payload: { master_asset_id: 'attach-rt-1' },
      });
      assert.equal(res.statusCode, 404);
    });

    it('returns 400 when missing master_asset_id', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/chroma/capture-sessions/some-id/attach-master',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/artists/:artist_id/verify
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/artists/:artist_id/verify', () => {
    it('creates a verification record', async () => {
      seedPerson('artist-rt-1');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/artists/artist-rt-1/verify',
        payload: {
          verification_method: 'kyc_identity',
          verification_level: 'standard',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.verification.verification_id);
      assert.equal(body.data.verification.artist_person_id, 'artist-rt-1');
      assert.equal(body.data.verification.status, 'pending');
    });

    it('returns 400 on invalid verification_method', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/artists/artist-rt-1/verify',
        payload: {
          verification_method: 'invalid',
          verification_level: 'basic',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 400 on invalid verification_level', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/artists/artist-rt-1/verify',
        payload: {
          verification_method: 'kyc_identity',
          verification_level: 'invalid',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 400 when missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/artists/artist-rt-1/verify',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });
  });
});
