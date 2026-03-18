/**
 * ARC Derivative Factory — Route Tests
 *
 * Tests all 4 endpoints:
 *   POST /v1/arc/recipes
 *   POST /v1/arc/recipes/:recipe_id/approve
 *   POST /v1/arc/derivatives/generate
 *   GET  /v1/arc/derivative-assets/:derivative_id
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

const VALID_SPEC = {
  target_w_in: 24,
  target_h_in: 36,
  dpi: 300,
  color_policy: 'tag_only',
  sharpen_policy: 'default',
  resample_policy: 'lanczos',
  crop_policy: 'fit',
  border_baked: false,
};

describe('ARC Derivative Factory Routes', () => {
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

  function seedOpcCert(masterId: string) {
    const crypto = require('crypto');
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO optical_certifications (
        certificate_id, master_id, certificate_number, fidelity_score,
        precision_level, certification_date, created_at
      ) VALUES (?, ?, ?, 95, 5, datetime('now'), datetime('now'))
    `).run(
      `cert-${crypto.randomUUID()}`,
      masterId,
      `OPC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    );
    db.pragma('foreign_keys = ON');
  }

  before(async () => {
    process.env.NODE_ENV = 'test';
    db = migrateInMemory();

    app = Fastify({ logger: false });
    app.decorate('db', db);

    const { TrustGateService } = await import('../../dist-app/services/trustGate.js');
    const { ArcDerivativeFactoryService } = await import('../../dist-app/services/arcDerivativeFactory.js');
    const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
    app.decorate('trustGateService', new TrustGateService(db, silentLogger));
    app.decorate('arcDerivativeFactory', new ArcDerivativeFactoryService(db, silentLogger));

    app.decorateRequest('actor', undefined);
    app.addHook('preHandler', async (request) => {
      (request as any).actor = { sub: ACTOR_ID, roles: ['admin'] };
    });

    const arcDerivativeFactoryRoutes = (await import('../../dist-app/routes/arcDerivativeFactory.js')).default;
    await app.register(arcDerivativeFactoryRoutes, { prefix: '/v1/arc' });
    await app.ready();
  });

  after(async () => {
    await app.close();
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/recipes
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/recipes', () => {
    it('creates a recipe', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/recipes',
        payload: {
          recipe_name: 'ROUTE_RECIPE',
          recipe_spec_json: VALID_SPEC,
          output_type: 'print',
        },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.recipe.recipe_id);
      assert.equal(body.data.recipe.status, 'draft');
    });

    it('returns 400 on missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/recipes',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });

    it('returns 400 on invalid output_type', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/recipes',
        payload: {
          recipe_name: 'BAD_TYPE',
          recipe_spec_json: VALID_SPEC,
          output_type: 'invalid',
        },
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/recipes/:recipe_id/approve
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/recipes/:recipe_id/approve', () => {
    it('approves a draft recipe', async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/recipes',
        payload: { recipe_name: 'APPROVE_RT', recipe_spec_json: VALID_SPEC, output_type: 'print' },
      });
      const recipeId = createRes.json().data.recipe.recipe_id;

      const res = await app.inject({
        method: 'POST',
        url: `/v1/arc/recipes/${recipeId}/approve`,
        payload: {},
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.equal(body.data.recipe.status, 'approved');
    });

    it('returns 404 for nonexistent recipe', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/recipes/nonexistent/approve',
        payload: {},
      });
      assert.equal(res.statusCode, 404);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // POST /v1/arc/derivatives/generate
  // ═══════════════════════════════════════════════════════════════

  describe('POST /v1/arc/derivatives/generate', () => {
    let approvedRecipeId: string;

    before(async () => {
      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/recipes',
        payload: { recipe_name: 'GEN_RT_RECIPE', recipe_spec_json: VALID_SPEC, output_type: 'print' },
      });
      approvedRecipeId = createRes.json().data.recipe.recipe_id;
      await app.inject({
        method: 'POST',
        url: `/v1/arc/recipes/${approvedRecipeId}/approve`,
        payload: {},
      });
    });

    it('generates derivative for CHROMA_CAPTURED asset', async () => {
      seedMaster('gen-rt-1');
      seedOpcCert('gen-rt-1');
      const tg = (app as any).trustGateService;
      tg.assignProvenance('gen-rt-1', {
        provenance_class: 'CHROMA_CAPTURED',
        evidence_type: 'CAPTURE_SESSION',
      }, 'admin');

      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/derivatives/generate',
        payload: { master_asset_id: 'gen-rt-1', recipe_id: approvedRecipeId },
      });
      assert.equal(res.statusCode, 201);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.derivative.derivative_id);
      assert.equal(body.data.derivative.status, 'complete');
      assert.ok(body.data.entitlements.length > 0);
    });

    it('returns 403 for UNVERIFIED asset', async () => {
      seedMaster('gen-rt-uv');
      const tg = (app as any).trustGateService;
      tg.assignProvenance('gen-rt-uv', {
        provenance_class: 'UNVERIFIED',
        evidence_type: 'MANUAL_ADMIN',
      }, 'admin');

      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/derivatives/generate',
        payload: { master_asset_id: 'gen-rt-uv', recipe_id: approvedRecipeId },
      });
      assert.equal(res.statusCode, 403);
    });

    it('returns 400 on missing required fields', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/v1/arc/derivatives/generate',
        payload: {},
      });
      assert.equal(res.statusCode, 400);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // GET /v1/arc/derivative-assets/:derivative_id
  // ═══════════════════════════════════════════════════════════════

  describe('GET /v1/arc/derivative-assets/:derivative_id', () => {
    it('returns derivative with entitlements', async () => {
      seedMaster('get-d-rt-1');
      seedOpcCert('get-d-rt-1');
      const tg = (app as any).trustGateService;
      tg.assignProvenance('get-d-rt-1', {
        provenance_class: 'CHROMA_CAPTURED',
        evidence_type: 'CAPTURE_SESSION',
      }, 'admin');

      const createRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/recipes',
        payload: { recipe_name: 'GET_D_RT', recipe_spec_json: VALID_SPEC, output_type: 'print' },
      });
      const recipeId = createRes.json().data.recipe.recipe_id;
      await app.inject({
        method: 'POST',
        url: `/v1/arc/recipes/${recipeId}/approve`,
        payload: {},
      });

      const genRes = await app.inject({
        method: 'POST',
        url: '/v1/arc/derivatives/generate',
        payload: { master_asset_id: 'get-d-rt-1', recipe_id: recipeId },
      });
      const derivativeId = genRes.json().data.derivative.derivative_id;

      const res = await app.inject({
        method: 'GET',
        url: `/v1/arc/derivative-assets/${derivativeId}`,
      });
      assert.equal(res.statusCode, 200);
      const body = res.json();
      assert.equal(body.ok, true);
      assert.ok(body.data.derivative);
      assert.ok(body.data.entitlements);
    });

    it('returns 404 for nonexistent derivative', async () => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/arc/derivative-assets/nonexistent',
      });
      assert.equal(res.statusCode, 404);
    });
  });
});
