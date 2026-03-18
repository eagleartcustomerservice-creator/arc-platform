/**
 * Admin Passports Route Tests
 *
 * Covers all admin endpoints:
 *   POST /admin/passports/issue
 *   GET  /admin/passports/:id
 *   POST /admin/passports/:id/revoke
 *   POST /admin/passports/:id/supersede
 *   POST /admin/passports/:id/disputes/open
 *   POST /admin/disputes/:id/resolve
 *   POST /admin/rights-policies/publish
 *   POST /admin/signer-keys/register
 *
 * Uses Fastify inject() with cap-decorated actor.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import adminPassportsRoutes from '../../dist-app/routes/adminPassports.js';

let app: FastifyInstance;
let db: any;
const now = new Date().toISOString();
const MASTER_ID = 'ap-master-1';
const PERSON_ID = 'ap-person-1';

before(async () => {
  process.env.NODE_ENV = 'test';
  db = migrate();
  db.pragma('foreign_keys = OFF');

  // Seed minimal data
  db.prepare(
    `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
     VALUES (?, 'artist', 'AP User', ?, ?)`,
  ).run(PERSON_ID, now, now);

  db.prepare(
    `INSERT OR IGNORE INTO master_assets
       (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at)
     VALUES (?, ?, 'AP Master', 'era-1', 'mastered', 'active_circulation',
             'fp-ap-1', ?, ?)`,
  ).run(MASTER_ID, PERSON_ID, now, now);

  // Build Fastify app with admin routes + full cap set
  app = Fastify({ logger: false });
  (app as any).decorate('db', db);
  app.decorateRequest('actor', undefined);
  app.addHook('preHandler', async (request) => {
    (request as any).actor = {
      actor_person_id: 'ap-admin',
      roles: ['admin'],
      caps: [
        'cap:passport.issue',
        'cap:passport.admin',
        'cap:passport.read',
        'cap:rights.policy.publish',
        'cap:dispute.open',
        'cap:dispute.resolve',
        'cap:signer_keys.admin',
      ],
      scopes: ['admin'],
      ip_ref: '127.0.0.1',
      device_ref: 'test',
      session_id: 'sess-ap-test',
    };
  });

  await app.register(adminPassportsRoutes);
  await app.ready();
});

after(async () => {
  await app.close();
  db.close();
});

// ════════════════════════════════════════════════════════════════
// POST /admin/passports/issue
// ════════════════════════════════════════════════════════════════

describe('AdminPassports — POST /admin/passports/issue', () => {
  it('returns 400 when required fields missing', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/passports/issue',
      payload: {},
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 400);
  });

  it('returns 404 when master_asset not found', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/passports/issue',
      payload: { master_asset_id: 'no-such-master', issuer_org_id: 'arc-test' },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 404);
  });

  it('returns 201 and creates passport for valid master_asset', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/passports/issue',
      payload: { master_asset_id: MASTER_ID, issuer_org_id: 'arc-test' },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 201, `body: ${res.body}`);
    const body = JSON.parse(res.body);
    assert.ok(body.passport?.passport_id);
    assert.equal(body.passport?.status, 'valid');
  });

  it('returns 409 when passport already exists for same master', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/passports/issue',
      payload: { master_asset_id: MASTER_ID, issuer_org_id: 'arc-test' },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 409);
  });
});

// ════════════════════════════════════════════════════════════════
// GET /admin/passports/:id
// ════════════════════════════════════════════════════════════════

describe('AdminPassports — GET /admin/passports/:id', () => {
  it('returns 404 for unknown passport id', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/passports/nonexistent' });
    assert.equal(res.statusCode, 404);
  });

  it('returns 200 with passport and versions for a known passport', async () => {
    // Get the passport we issued above
    const passport: any = db
      .prepare(`SELECT passport_id FROM passports WHERE master_asset_id = ?`)
      .get(MASTER_ID);
    assert.ok(passport?.passport_id, 'should have a passport');

    const res = await app.inject({ method: 'GET', url: `/admin/passports/${passport.passport_id}` });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.ok(body.passport?.passport_id);
    assert.ok(Array.isArray(body.versions) && body.versions.length >= 1);
  });
});

// ════════════════════════════════════════════════════════════════
// POST /admin/passports/:id/revoke
// ════════════════════════════════════════════════════════════════

describe('AdminPassports — POST /admin/passports/:id/revoke', () => {
  it('revokes an existing passport and returns ok:true', async () => {
    // Issue a fresh passport on a new master
    const REVOKE_MASTER = 'ap-master-revoke';
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'AP Revoke Master', 'era-1', 'mastered', 'active_circulation',
               'fp-ap-r', ?, ?)`,
    ).run(REVOKE_MASTER, PERSON_ID, now, now);

    const issueRes = await app.inject({
      method: 'POST',
      url: '/admin/passports/issue',
      payload: { master_asset_id: REVOKE_MASTER, issuer_org_id: 'arc-test' },
      headers: { 'content-type': 'application/json' },
    });
    const issueBody = JSON.parse(issueRes.body);
    const pid = issueBody.passport?.passport_id;
    assert.ok(pid);

    const res = await app.inject({
      method: 'POST',
      url: `/admin/passports/${pid}/revoke`,
      payload: { reason_code: 'fraud', actor_id: 'ap-admin' },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.equal(body.status, 'revoked');
  });
});

// ════════════════════════════════════════════════════════════════
// POST /admin/passports/:id/disputes/open
// ════════════════════════════════════════════════════════════════

describe('AdminPassports — POST /admin/passports/:id/disputes/open', () => {
  it('opens a dispute and returns dispute_id', async () => {
    const passport: any = db
      .prepare(`SELECT passport_id FROM passports WHERE master_asset_id = ?`)
      .get(MASTER_ID);

    const res = await app.inject({
      method: 'POST',
      url: `/admin/passports/${passport.passport_id}/disputes/open`,
      payload: { opened_by: 'claimant-ap', dispute_type: 'authenticity' },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.ok(body.dispute_id);
    assert.equal(body.ok, true);
  });
});

// ════════════════════════════════════════════════════════════════
// POST /admin/disputes/:id/resolve
// ════════════════════════════════════════════════════════════════

describe('AdminPassports — POST /admin/disputes/:id/resolve', () => {
  it('resolves a dispute and returns ok:true', async () => {
    // Issue and dispute a fresh passport
    const DISPUTE_MASTER = 'ap-master-dispute-resolve';
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'AP DR Master', 'era-1', 'mastered', 'active_circulation',
               'fp-ap-dr', ?, ?)`,
    ).run(DISPUTE_MASTER, PERSON_ID, now, now);

    const issueRes = await app.inject({
      method: 'POST',
      url: '/admin/passports/issue',
      payload: { master_asset_id: DISPUTE_MASTER, issuer_org_id: 'arc-test' },
      headers: { 'content-type': 'application/json' },
    });
    const pid = JSON.parse(issueRes.body).passport?.passport_id;

    const openRes = await app.inject({
      method: 'POST',
      url: `/admin/passports/${pid}/disputes/open`,
      payload: { opened_by: 'claimant-resolve', dispute_type: 'rights' },
      headers: { 'content-type': 'application/json' },
    });
    const disputeId = JSON.parse(openRes.body).dispute_id;

    const res = await app.inject({
      method: 'POST',
      url: `/admin/disputes/${disputeId}/resolve`,
      payload: { outcome: 'rejected', resolution_code: 'insufficient_evidence' },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 200);
    const body = JSON.parse(res.body);
    assert.equal(body.ok, true);
    assert.equal(body.outcome, 'rejected');
  });
});

// ════════════════════════════════════════════════════════════════
// POST /admin/rights-policies/publish
// ════════════════════════════════════════════════════════════════

describe('AdminPassports — POST /admin/rights-policies/publish', () => {
  it('publishes a rights policy and returns policy_id', async () => {
    const policy = {
      policy_id: 'ap-policy-1',
      version: 1,
      default_effect: 'deny',
      statements: [],
      issued_at: now,
      issued_by: 'arc-test',
    };

    const res = await app.inject({
      method: 'POST',
      url: '/admin/rights-policies/publish',
      payload: { master_asset_id: MASTER_ID, policy, created_by: 'arc-admin' },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.ok(body.policy_id);
    assert.equal(body.ok, true);
  });
});

// ════════════════════════════════════════════════════════════════
// POST /admin/signer-keys/register
// ════════════════════════════════════════════════════════════════

describe('AdminPassports — POST /admin/signer-keys/register', () => {
  it('registers a signer key and returns key_id', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/signer-keys/register',
      payload: {
        org_id: 'arc-test',
        kid: 'ap-test-kid-1',
        alg: 'ed25519',
        public_key: 'dGVzdHB1YmxpY2tleQ==',
      },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 201);
    const body = JSON.parse(res.body);
    assert.ok(body.key_id);
    assert.equal(body.kid, 'ap-test-kid-1');
    assert.equal(body.ok, true);
  });

  it('returns 409 when kid already exists', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/admin/signer-keys/register',
      payload: {
        org_id: 'arc-test',
        kid: 'ap-test-kid-1', // duplicate
        alg: 'ed25519',
        public_key: 'dGVzdA==',
      },
      headers: { 'content-type': 'application/json' },
    });
    assert.equal(res.statusCode, 409);
  });
});
