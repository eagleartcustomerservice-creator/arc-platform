/**
 * ARC Asset Passport + Utility Schedule — Route Tests
 *
 * Tests endpoints:
 *   GET  /v1/arc/assets/:asset_id/passport
 *   GET  /v1/arc/assets/:asset_id/passport/public
 *   GET  /v1/arc/assets/:asset_id/utility
 *   POST /v1/arc/utility/schedules
 *   PATCH /v1/arc/utility/schedules/:schedule_id
 *   DELETE /v1/arc/utility/schedules/:schedule_id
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

const ACTOR_ID = 'test-admin-rt';

describe('ARC Asset Passport Routes', () => {
  let app: FastifyInstance;
  let db: any;

  function seedEra() {
    db.pragma('foreign_keys = OFF');
    db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES ('era-prt-1', 'active')`).run();
    db.pragma('foreign_keys = ON');
  }

  function seedPerson(personId = 'person-prt-1') {
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES (?, 'artist', 'Route Test Artist', datetime('now'), datetime('now'))
    `).run(personId);
    db.pragma('foreign_keys = ON');
  }

  function seedMaster(masterId = 'master-prt-1', personId = 'person-prt-1') {
    seedEra();
    seedPerson(personId);
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO master_assets (
        master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at
      ) VALUES (?, ?, 'Route Test Asset', 'era-prt-1', 'captured', 'active_circulation',
        'hash-prt-' || ?, datetime('now'), datetime('now'))
    `).run(masterId, personId, masterId);
    db.pragma('foreign_keys = ON');
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrateInMemory();

    app = Fastify({ logger: false });
    app.decorate('db', db);

    // Wire services
    const { UtilityScheduleService } = await import('../../dist-app/services/utilitySchedule.js');
    const { AssetPassportService } = await import('../../dist-app/services/assetPassport.js');
    const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
    app.decorate('utilityScheduleService', new UtilityScheduleService(db, silentLogger));
    app.decorate('assetPassportService', new AssetPassportService(db, silentLogger));

    // Mock auth
    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { sub: ACTOR_ID, roles: ['admin'] };
    });

    const arcAssetPassportRoutes = (await import('../../dist-app/routes/arcAssetPassport.js')).default;
    await app.register(arcAssetPassportRoutes, { prefix: '/v1/arc' });
    await app.ready();
  });

  after(async () => {
    await app.close();
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/assets/:asset_id/passport
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/assets/:asset_id/passport', () => {
    it('returns 200 with internal passport view', async () => {
      seedMaster('master-prt-pass1');
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/assets/master-prt-pass1/passport',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.passport.view, 'internal');
      assert.equal(body.data.passport.passport_version, '1.0');
    });

    it('returns error for nonexistent asset', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/assets/nonexistent/passport',
      });
      assert.ok(res.statusCode >= 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/assets/:asset_id/passport/public
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/assets/:asset_id/passport/public', () => {
    it('returns 200 with public passport view', async () => {
      seedMaster('master-prt-pub1');
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/assets/master-prt-pub1/passport/public',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.passport.view, 'public');
    });

    it('returns error for nonexistent asset', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/assets/nonexistent/passport/public',
      });
      assert.ok(res.statusCode >= 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/assets/:asset_id/utility
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/assets/:asset_id/utility', () => {
    it('returns 200 with utility schedules', async () => {
      seedMaster('master-prt-util1');
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/assets/master-prt-util1/utility',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(Array.isArray(body.data.schedules));
    });

    it('returns empty schedules for unknown asset', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/assets/unknown-asset/utility',
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedules.length, 0);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/utility/schedules
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/utility/schedules', () => {
    it('creates a schedule and returns 201', async () => {
      seedMaster('master-prt-sched1');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/utility/schedules',
        payload: {
          master_asset_id: 'master-prt-sched1',
          milestone_at: '2026-06-01T00:00:00Z',
          utility_code: 'PRINT_BUY',
          label: 'Print Opens',
          created_by: 'admin',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.schedule.schedule_id);
      assert.equal(body.data.schedule.utility_code, 'PRINT_BUY');
    });

    it('returns 400 on missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/utility/schedules',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 400 on invalid utility_code', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/utility/schedules',
        payload: {
          master_asset_id: 'master-prt-sched1',
          milestone_at: '2026-06-01T00:00:00Z',
          utility_code: 'INVALID',
          label: 'Test',
          created_by: 'admin',
        },
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns error for nonexistent master asset', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/utility/schedules',
        payload: {
          master_asset_id: 'nonexistent',
          milestone_at: '2026-06-01T00:00:00Z',
          utility_code: 'PRINT_BUY',
          label: 'Test',
          created_by: 'admin',
        },
      });
      assert.ok(res.statusCode >= 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // PATCH /v1/arc/utility/schedules/:schedule_id
  // ═══════════════════════════════════════════════════════════════

  describe('PATCH /v1/arc/utility/schedules/:schedule_id', () => {
    it('updates a schedule', async () => {
      seedMaster('master-prt-patch1');
      // Create one first
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/utility/schedules',
        payload: {
          master_asset_id: 'master-prt-patch1',
          milestone_at: '2026-06-01T00:00:00Z',
          utility_code: 'HIRES_VIEW',
          label: 'Original',
          created_by: 'admin',
        },
      });
      const scheduleId = createRes.json().data.schedule.schedule_id;

      const res = await app.inject({
        method: 'PATCH',
        url: `/v1/arc/utility/schedules/${scheduleId}`,
        payload: { label: 'Updated Label' },
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.schedule.label, 'Updated Label');
    });

    it('returns error for nonexistent schedule', async () => {
      const res = await app.inject({
        method: 'PATCH',
        url: '/v1/arc/utility/schedules/nonexistent',
        payload: { label: 'New' },
      });
      assert.ok(res.statusCode >= 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // DELETE /v1/arc/utility/schedules/:schedule_id
  // ═══════════════════════════════════════════════════════════════

  describe('DELETE /v1/arc/utility/schedules/:schedule_id', () => {
    it('deletes a schedule', async () => {
      seedMaster('master-prt-del1');
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/utility/schedules',
        payload: {
          master_asset_id: 'master-prt-del1',
          milestone_at: '2026-06-01T00:00:00Z',
          utility_code: 'COLLECTOR_PERKS',
          label: 'To Delete',
          created_by: 'admin',
        },
      });
      const scheduleId = createRes.json().data.schedule.schedule_id;

      const res = await app.inject({
        method: 'DELETE',
        url: `/v1/arc/utility/schedules/${scheduleId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.deleted, true);
    });

    it('returns error for nonexistent schedule', async () => {
      const res = await app.inject({
        method: 'DELETE',
        url: '/v1/arc/utility/schedules/nonexistent',
      });
      assert.ok(res.statusCode >= 400);
    });
  });
});
