/**
 * ARC Rights Ledger Lite — Route Tests
 *
 * Tests both endpoints:
 *   POST /v1/arc/rights/grants
 *   GET  /v1/arc/rights/grants?master_asset_id=X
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

describe('ARC Rights Ledger Routes', () => {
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

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrateInMemory();

    app = Fastify({ logger: false });
    app.decorate('db', db);

    const { RightsLedgerService } = await import('../../dist-app/services/rightsLedger.js');
    const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
    app.decorate('rightsLedger', new RightsLedgerService(db, silentLogger));

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { sub: ACTOR_ID, roles: ['admin'] };
    });

    const arcRightsLedgerRoutes = (await import('../../dist-app/routes/arcRightsLedger.js')).default;
    await app.register(arcRightsLedgerRoutes, { prefix: '/v1/arc' });
    await app.ready();
  });

  after(async () => {
    await app.close();
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/rights/grants
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/rights/grants', () => {
    it('creates a PRINT grant', async () => {
      seedMaster('rl-rt-1');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'rl-rt-1',
          right_type: 'PRINT',
          grantee_type: 'platform',
          granted_by: 'admin',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.grant.grant_id);
      assert.equal(body.data.grant.master_asset_id, 'rl-rt-1');
      assert.equal(body.data.grant.right_type, 'PRINT');
      assert.equal(body.data.grant.status, 'active');
    });

    it('creates a LICENSE grant with max_editions', async () => {
      seedMaster('rl-rt-2');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'rl-rt-2',
          right_type: 'LICENSE',
          grantee_type: 'person',
          grantee_id: 'person-123',
          max_editions: 50,
          granted_by: 'admin',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.grant.right_type, 'LICENSE');
      assert.equal(body.data.grant.max_editions, 50);
    });

    it('returns 400 on missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 400 on invalid right_type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'rl-rt-1',
          right_type: 'INVALID',
          grantee_type: 'platform',
          granted_by: 'admin',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 400 on invalid grantee_type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'rl-rt-1',
          right_type: 'PRINT',
          grantee_type: 'invalid',
          granted_by: 'admin',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns error for nonexistent master asset', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'nonexistent',
          right_type: 'PRINT',
          grantee_type: 'platform',
          granted_by: 'admin',
        },
      });
      // toHttpError converts "not found" errors — check for 404 or 500
      assert.ok(res.statusCode >= 400);
    });

    it('returns error on duplicate active grant', async () => {
      seedMaster('rl-rt-dup');
      // First grant succeeds
      await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'rl-rt-dup',
          right_type: 'PRINT',
          grantee_type: 'platform',
          granted_by: 'admin',
        },
      });
      // Second duplicate fails
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'rl-rt-dup',
          right_type: 'PRINT',
          grantee_type: 'platform',
          granted_by: 'admin',
        },
      });
      assert.ok(res.statusCode >= 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/rights/grants
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/rights/grants', () => {
    it('returns grants for an asset', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/rights/grants?master_asset_id=rl-rt-1',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.grants));
      assert.ok(body.data.grants.length >= 1);
    });

    it('returns 400 when master_asset_id is missing', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/rights/grants',
      });
      assert.equal(res.statusCode, 400);
      const body = res.json();
      assert.equal(body.ok, false);
    });

    it('returns empty array for unknown asset', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/rights/grants?master_asset_id=unknown-asset',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.grants.length, 0);
    });

    it('filters by right_type', async () => {
      // Create a LICENSE grant for rl-rt-1
      seedMaster('rl-rt-filter');
      await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'rl-rt-filter',
          right_type: 'PRINT',
          grantee_type: 'platform',
          granted_by: 'admin',
        },
      });
      await app.inject({
        method: 'POST',
        url: '/v1/arc/rights/grants',
        payload: {
          master_asset_id: 'rl-rt-filter',
          right_type: 'LICENSE',
          grantee_type: 'platform',
          granted_by: 'admin',
        },
      });

      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/rights/grants?master_asset_id=rl-rt-filter&right_type=PRINT',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.grants.every((g: any) => g.right_type === 'PRINT'));
    });
  });
});
