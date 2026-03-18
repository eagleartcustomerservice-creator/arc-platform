/**
 * RightsEnforcer Plugin Tests
 *
 * Covers: grants-based allow, grants-based deny, no policy → allow,
 * missing passport_id → allow, flat format deny (denied_actions),
 * flat format allow set membership.
 *
 * Uses valid REL actions: 'print', 'view', 'exhibit', etc.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import Fastify, { type FastifyInstance } from 'fastify';
import { migrate } from '../../dist-app/db/migrate.js';
import rightsEnforcerPlugin from '../../dist-app/plugins/rightsEnforcerPlugin.js';
import { RightsEngine } from '../../dist-app/services/rightsEngine.js';
import { PassportService } from '../../dist-app/services/passportService.js';

const log: any = {
  info: () => {},
  warn: () => {},
  error: () => {},
  debug: () => {},
  child: () => log,
};

describe('RightsEnforcerPlugin', () => {
  let db: any;
  let app: FastifyInstance;
  let passportService: PassportService;
  let rightsEngine: RightsEngine;

  const now = new Date().toISOString();
  const PERSON_ID = 're-person-1';
  const MASTER_ID_ALLOW = 're-master-allow';
  const MASTER_ID_DENY = 're-master-deny';
  const MASTER_ID_NOPOLICY = 're-master-nopol';
  const ISSUER_ORG = 're-test-org';

  let passportIdAllow: string;
  let passportIdDeny: string;
  let passportIdNopolicy: string;

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    passportService = new PassportService(db, log);
    rightsEngine = new RightsEngine(db);

    // Seed person
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'RE User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    // Seed master assets
    for (const [masterId, fp] of [
      [MASTER_ID_ALLOW, 'fp-re-allow'],
      [MASTER_ID_DENY, 'fp-re-deny'],
      [MASTER_ID_NOPOLICY, 'fp-re-nopol'],
    ]) {
      db.prepare(
        `INSERT OR IGNORE INTO master_assets
           (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
            fingerprint_hash, created_at, updated_at)
         VALUES (?, ?, 'RE Master', 'era-1', 'mastered', 'active_circulation', ?, ?, ?)`,
      ).run(masterId, PERSON_ID, fp, now, now);
    }

    // Issue passports
    passportIdAllow = passportService.issuePassport(MASTER_ID_ALLOW, ISSUER_ORG).passport_id;
    passportIdDeny = passportService.issuePassport(MASTER_ID_DENY, ISSUER_ORG).passport_id;
    passportIdNopolicy = passportService.issuePassport(MASTER_ID_NOPOLICY, ISSUER_ORG).passport_id;

    // Publish policy for ALLOW passport — allows 'print' + 'view'
    rightsEngine.publishPolicy(
      MASTER_ID_ALLOW,
      {
        statements: [
          { principals: [{ type: 'any' }], actions: ['print', 'view', 'exhibit'], effect: 'allow' },
        ],
      } as any,
      PERSON_ID,
    );
    rightsEngine.computeSnapshot(passportIdAllow, MASTER_ID_ALLOW);

    // Publish policy for DENY passport — denies 'print'
    rightsEngine.publishPolicy(
      MASTER_ID_DENY,
      {
        statements: [
          { principals: [{ type: 'any' }], actions: ['print'], effect: 'deny' },
        ],
      } as any,
      PERSON_ID,
    );
    rightsEngine.computeSnapshot(passportIdDeny, MASTER_ID_DENY);

    // Build Fastify app with plugin + test routes
    app = Fastify({ logger: false });
    (app as any).decorate('db', db);
    await app.register(rightsEnforcerPlugin);

    // Route 1: enforces 'print' via passport_id in params
    app.post(
      '/test/print/:passport_id',
      { preHandler: [(app as any).requireRight('print')] },
      async (_req, reply) => reply.code(200).send({ ok: true }),
    );

    // Route 2: enforces 'view' via passport_id in body
    app.post(
      '/test/view',
      { preHandler: [(app as any).requireRight('view')] },
      async (_req, reply) => reply.code(200).send({ ok: true }),
    );

    // Route 3: no passport_id anywhere → should allow through
    app.get(
      '/test/no-passport',
      { preHandler: [(app as any).requireRight('print')] },
      async (_req, reply) => reply.code(200).send({ ok: true }),
    );

    // Route 4: passport with no policy
    app.get(
      '/test/nopolicy/:passport_id',
      { preHandler: [(app as any).requireRight('print')] },
      async (_req, reply) => reply.code(200).send({ ok: true }),
    );

    await app.ready();
  });

  after(async () => {
    await app.close();
  });

  // ── Allow paths ────────────────────────────────────────────────────────────

  describe('allow paths', () => {
    it('allows action that is in allowed grants', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/test/print/${passportIdAllow}`,
        payload: {},
      });
      assert.equal(res.statusCode, 200);
    });

    it('allows when no passport_id resolvable', async () => {
      const res = await app.inject({ method: 'GET', url: '/test/no-passport' });
      assert.equal(res.statusCode, 200);
    });

    it('allows when passport has no policy (no snapshot)', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/test/nopolicy/${passportIdNopolicy}`,
      });
      assert.equal(res.statusCode, 200);
    });

    it('allows action via body passport_id resolution', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/test/view',
        payload: { passport_id: passportIdAllow },
      });
      assert.equal(res.statusCode, 200);
    });
  });

  // ── Deny paths — grants-based (REL evaluatePolicy output) ────────────────

  describe('deny paths — grants array format', () => {
    it('returns 403 when action is denied in grants array', async () => {
      const res = await app.inject({
        method: 'POST',
        url: `/test/print/${passportIdDeny}`,
        payload: {},
      });
      assert.equal(res.statusCode, 403);
      const body = res.json();
      assert.equal(body.ok, false);
      assert.ok(body.error, 'should include error message');
      assert.equal(body.passport_id, passportIdDeny);
    });
  });

  // ── Deny paths — legacy flat format ───────────────────────────────────────

  describe('deny paths — legacy flat format', () => {
    it('returns 403 when action is in denied_actions', async () => {
      // Insert a snapshot with legacy flat format AFTER the grants-based one
      // so it becomes the latest (highest computed_at)
      const deniedSnapshotJson = JSON.stringify({
        denied_actions: ['print'],
        allowed_actions: [],
      });
      db.prepare(`
        INSERT INTO rights_snapshots
          (snapshot_id, passport_id, computed_at, rights_now_json, rights_now_hash)
        VALUES
          (lower(hex(randomblob(16))), ?, datetime('now', '+1 second'), ?, 'hash-deny-flat-' || lower(hex(randomblob(4))))
      `).run(passportIdDeny, deniedSnapshotJson);

      const res = await app.inject({
        method: 'POST',
        url: `/test/print/${passportIdDeny}`,
        payload: {},
      });
      assert.equal(res.statusCode, 403);
    });

    it('returns 403 when action not in non-empty allowed_actions', async () => {
      // Snapshot that only allows 'view' — 'print' should be denied
      const restrictedJson = JSON.stringify({
        allowed_actions: ['view'],
        denied_actions: [],
      });
      db.prepare(`
        INSERT INTO rights_snapshots
          (snapshot_id, passport_id, computed_at, rights_now_json, rights_now_hash)
        VALUES
          (lower(hex(randomblob(16))), ?, datetime('now', '+2 seconds'), ?, 'hash-restrict-flat-' || lower(hex(randomblob(4))))
      `).run(passportIdDeny, restrictedJson);

      const res = await app.inject({
        method: 'POST',
        url: `/test/print/${passportIdDeny}`,
        payload: {},
      });
      assert.equal(res.statusCode, 403);
    });
  });

  // ── Header-based passport resolution ──────────────────────────────────────

  describe('X-Passport-Id header resolution', () => {
    it('params take priority over header — nopolicy passport → allows', async () => {
      const res = await app.inject({
        method: 'GET',
        url: `/test/nopolicy/${passportIdNopolicy}`,
        headers: { 'x-passport-id': passportIdDeny },
      });
      // params.passport_id = passportIdNopolicy (no policy → allow)
      assert.equal(res.statusCode, 200);
    });
  });
});
