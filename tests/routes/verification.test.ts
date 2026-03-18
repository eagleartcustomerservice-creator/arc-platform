/**
 * Verification Routes Tests — Public Truth Oracle
 *
 * Covers all 4 public endpoints:
 *   GET  /v1/verify/passport/:id
 *   GET  /v1/verify/passport/:id/rights-now
 *   GET  /v1/verify/passport/:id/lineage
 *   POST /v1/verify/fingerprint-match
 *
 * All endpoints are public (no auth), and calls are logged to verification_logs.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import verificationRoutes from '../../dist-app/routes/verification.js';
import { PassportService } from '../../dist-app/services/passportService.js';

let app: FastifyInstance;
let db: any;
let passportId: string;

const now = new Date().toISOString();
const MASTER_ID = 'vr-master-1';
const PERSON_ID = 'vr-person-1';

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Seed minimal data
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', 'VR User', ?, ?)`,
  ).run(PERSON_ID, now, now);

  db.prepare(
    `INSERT OR IGNORE INTO master_assets
       (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, 'VR Master', 'era-1', 'mastered', 'active_circulation',
             'fp-vr-1', ?, ?)`,
  ).run(MASTER_ID, PERSON_ID, now, now);

  // Issue a passport for the master asset
  const svc = new PassportService(db);
  const passport = svc.issuePassport(MASTER_ID, 'arc-test');
  passportId = passport.passport_id;

  // Build Fastify app with only the verification routes
  app = Fastify({ logger: false });
  (app as any).decorate('db', db);
  app.decorateRequest('actor', undefined);

  await app.register(verificationRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ════════════════════════════════════════════════════════════════
// GET /verify/passport/:id
// ════════════════════════════════════════════════════════════════

describe('Verification — GET /verify/passport/:id', () => {
  it('returns 200 with state=valid for an issued passport', async () => {
    const res = await app.inject({ method: 'GET', url: `/verify/passport/${passportId}` });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.passport_id, passportId);
    assert.equal(body.status.state, 'valid');
    assert.ok(body.verified_at);
  });

  it('returns 200 with state=unknown for nonexistent passport', async () => {
    const res = await app.inject({ method: 'GET', url: '/verify/passport/does-not-exist' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.status.state, 'unknown');
  });

  it('returns confidence vector with overall in [0,1]', async () => {
    const res = await app.inject({ method: 'GET', url: `/verify/passport/${passportId}` });
    const body = JSON.parse(res.body);
    assert.ok(body.confidence);
    assert.ok(body.confidence.overall >= 0 && body.confidence.overall <= 1);
  });

  it('logs to verification_logs on each call', async () => {
    const countBefore: any = db
      .prepare(`SELECT COUNT(*) as c FROM verification_logs WHERE action = 'verify' AND passport_id = ?`)
      .get(passportId);

    await app.inject({ method: 'GET', url: `/verify/passport/${passportId}` });

    const countAfter: any = db
      .prepare(`SELECT COUNT(*) as c FROM verification_logs WHERE action = 'verify' AND passport_id = ?`)
      .get(passportId);

    assert.ok((countAfter.c ?? 0) > (countBefore.c ?? 0), 'should log the verify call');
  });
});

// ════════════════════════════════════════════════════════════════
// GET /verify/passport/:id/rights-now
// ════════════════════════════════════════════════════════════════

describe('Verification — GET /verify/passport/:id/rights-now', () => {
  it('returns 200 with state for a known passport', async () => {
    const res = await app.inject({ method: 'GET', url: `/verify/passport/${passportId}/rights-now` });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.passport_id, passportId);
    assert.ok(body.status?.state);
  });

  it('returns 200 with state=unknown for nonexistent passport', async () => {
    const res = await app.inject({ method: 'GET', url: '/verify/passport/no-such-id/rights-now' });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.status.state, 'unknown');
  });
});

// ════════════════════════════════════════════════════════════════
// GET /verify/passport/:id/lineage
// ════════════════════════════════════════════════════════════════

describe('Verification — GET /verify/passport/:id/lineage', () => {
  it('returns 200 with empty parents and children for a root passport', async () => {
    const res = await app.inject({ method: 'GET', url: `/verify/passport/${passportId}/lineage` });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(Array.isArray(body.parents), 'parents should be an array');
    assert.equal(body.parents.length, 0);
    assert.ok(Array.isArray(body.children), 'children should be an array');
    assert.equal(body.children.length, 0);
  });

  it('returns 404 for nonexistent passport', async () => {
    const res = await app.inject({ method: 'GET', url: '/verify/passport/nonexistent/lineage' });
    assert.equal(res.statusCode, 404);
  });
});

// ════════════════════════════════════════════════════════════════
// POST /verify/fingerprint-match
// ════════════════════════════════════════════════════════════════

describe('Verification — POST /verify/fingerprint-match', () => {
  it('returns 400 when hash_value is missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/verify/fingerprint-match',
      payload: {},
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('returns 200 with empty matches when no perceptual_hashes seeded', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/verify/fingerprint-match',
      payload: { hash_value: 'aabb1122aabb1122aabb1122aabb1122', hash_type: 'phash' },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(Array.isArray(body.matches));
  });

  it('logs fingerprint_match action to verification_logs', async () => {
    const countBefore: any = db
      .prepare(`SELECT COUNT(*) as c FROM verification_logs WHERE action = 'fingerprint_match'`)
      .get();

    await app.inject({
      method: 'POST',
      url: '/verify/fingerprint-match',
      payload: { hash_value: 'deadbeef12345678' },
      headers: { 'content-type': 'application/json' },
    });

    const countAfter: any = db
      .prepare(`SELECT COUNT(*) as c FROM verification_logs WHERE action = 'fingerprint_match'`)
      .get();

    assert.ok((countAfter.c ?? 0) > (countBefore.c ?? 0));
  });
});
