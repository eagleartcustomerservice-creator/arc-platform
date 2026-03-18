/**
 * ARC Derivative Factory Service — Unit Tests
 *
 * Tests for:
 *   Recipe management: create, approve, hash determinism, validation
 *   Derivative generation: full success, provenance blocking, recipe validation,
 *     entitlement assignment, hash chain verification
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

describe('ARC Derivative Factory Service', () => {
  let db: any;
  let ArcDerivativeFactoryService: any;
  let TrustGateService: any;
  let factory: any;
  let trustGate: any;

  function migrate() {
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

  function assignProvenance(masterId: string, provenanceClass: string, creatorPersonId?: string) {
    if (provenanceClass === 'CHROMA_CAPTURED') {
      seedOpcCert(masterId);
      trustGate.assignProvenance(masterId, {
        provenance_class: 'CHROMA_CAPTURED',
        evidence_type: 'CAPTURE_SESSION',
      }, 'admin');
    } else if (provenanceClass === 'ARTIST_VERIFIED') {
      // Look up creator_person_id from master_assets
      const asset = db.prepare(`SELECT creator_person_id FROM master_assets WHERE master_id = ?`).get(masterId);
      const artistId = creatorPersonId ?? asset?.creator_person_id ?? masterId;
      const v = trustGate.verifyArtist(artistId, {
        verification_method: 'kyc_identity',
        verification_level: 'standard',
      });
      trustGate.approveVerification(v.verification_id, 'reviewer-1');
      trustGate.assignProvenance(masterId, {
        provenance_class: 'ARTIST_VERIFIED',
        evidence_type: 'ARTIST_KYC',
      }, 'admin');
    } else {
      trustGate.assignProvenance(masterId, {
        provenance_class: 'UNVERIFIED',
        evidence_type: 'MANUAL_ADMIN',
      }, 'admin');
    }
  }

  const VALID_SPEC = {
    target_w_in: 24,
    target_h_in: 36,
    dpi: 300,
    color_policy: 'tag_only' as const,
    sharpen_policy: 'default' as const,
    resample_policy: 'lanczos' as const,
    crop_policy: 'fit' as const,
    border_baked: false,
  };

  before(async () => {
    db = migrate();
    const factoryMod = await import('../../dist-app/services/arcDerivativeFactory.js');
    const trustMod = await import('../../dist-app/services/trustGate.js');
    ArcDerivativeFactoryService = factoryMod.ArcDerivativeFactoryService;
    TrustGateService = trustMod.TrustGateService;
    factory = new ArcDerivativeFactoryService(db);
    trustGate = new TrustGateService(db);
  });

  after(() => {
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // Recipe Management
  // ═══════════════════════════════════════════════════════════════

  describe('createRecipe()', () => {
    it('creates a recipe with draft status', () => {
      const recipe = factory.createRecipe({
        recipe_name: 'PRINT_24x36',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      assert.ok(recipe.recipe_id);
      assert.equal(recipe.recipe_name, 'PRINT_24x36');
      assert.equal(recipe.status, 'draft');
      assert.equal(recipe.output_type, 'print');
      assert.ok(recipe.recipe_hash_sha256);
    });

    it('computes deterministic recipe hash', () => {
      const r1 = factory.createRecipe({
        recipe_name: 'HASH_TEST_1',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      const r2 = factory.createRecipe({
        recipe_name: 'HASH_TEST_2',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      // Same spec → same hash
      assert.equal(r1.recipe_hash_sha256, r2.recipe_hash_sha256);
    });

    it('different specs produce different hashes', () => {
      const r1 = factory.createRecipe({
        recipe_name: 'HASH_DIFF_1',
        recipe_spec_json: { ...VALID_SPEC, dpi: 300 },
        output_type: 'print',
      }, 'admin');
      const r2 = factory.createRecipe({
        recipe_name: 'HASH_DIFF_2',
        recipe_spec_json: { ...VALID_SPEC, dpi: 600 },
        output_type: 'print',
      }, 'admin');
      assert.notEqual(r1.recipe_hash_sha256, r2.recipe_hash_sha256);
    });

    it('stores recipe_spec_json as valid JSON', () => {
      const recipe = factory.createRecipe({
        recipe_name: 'JSON_TEST',
        recipe_spec_json: VALID_SPEC,
        output_type: 'web',
      }, 'admin');
      const parsed = JSON.parse(recipe.recipe_spec_json);
      assert.equal(parsed.dpi, 300);
      assert.equal(parsed.target_w_in, 24);
    });
  });

  describe('approveRecipe()', () => {
    it('approves a draft recipe', () => {
      const recipe = factory.createRecipe({
        recipe_name: 'APPROVE_TEST',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      const approved = factory.approveRecipe(recipe.recipe_id, 'approver-1');
      assert.equal(approved.status, 'approved');
      assert.equal(approved.approved_by, 'approver-1');
      assert.ok(approved.approved_at);
    });

    it('throws when recipe not found', () => {
      assert.throws(() => {
        factory.approveRecipe('nonexistent', 'admin');
      }, /not found/i);
    });

    it('throws when already approved', () => {
      const recipe = factory.createRecipe({
        recipe_name: 'DOUBLE_APPROVE',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      factory.approveRecipe(recipe.recipe_id, 'admin');
      assert.throws(() => {
        factory.approveRecipe(recipe.recipe_id, 'admin');
      }, /already approved/i);
    });
  });

  describe('getRecipe()', () => {
    it('returns recipe when it exists', () => {
      const recipe = factory.createRecipe({
        recipe_name: 'GET_TEST',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      const found = factory.getRecipe(recipe.recipe_id);
      assert.ok(found);
      assert.equal(found.recipe_id, recipe.recipe_id);
    });

    it('returns null when not found', () => {
      const found = factory.getRecipe('nonexistent');
      assert.equal(found, null);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Derivative Generation
  // ═══════════════════════════════════════════════════════════════

  describe('generate()', () => {
    let approvedRecipeId: string;

    before(() => {
      // Create and approve a recipe for generation tests
      const recipe = factory.createRecipe({
        recipe_name: 'GEN_RECIPE',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      factory.approveRecipe(recipe.recipe_id, 'admin');
      approvedRecipeId = recipe.recipe_id;
    });

    it('generates derivative for CHROMA_CAPTURED asset', () => {
      seedMaster('gen-cc-1');
      assignProvenance('gen-cc-1', 'CHROMA_CAPTURED');
      const result = factory.generate({ master_asset_id: 'gen-cc-1', recipe_id: approvedRecipeId }, 'admin');
      assert.ok(result.derivative);
      assert.ok(result.derivative.derivative_id);
      assert.equal(result.derivative.master_asset_id, 'gen-cc-1');
      assert.equal(result.derivative.status, 'complete');
      assert.equal(result.derivative.provenance_class, 'CHROMA_CAPTURED');
      assert.ok(result.derivative.output_sha256);
      // CHROMA_CAPTURED gets PRINT + LICENSE + MINT
      assert.equal(result.entitlements.length, 3);
      const types = result.entitlements.map((e: any) => e.entitlement_type).sort();
      assert.deepEqual(types, ['LICENSE', 'MINT', 'PRINT']);
    });

    it('generates derivative for ARTIST_VERIFIED asset', () => {
      seedMaster('gen-av-1', 'artist-gen-av-1');
      assignProvenance('gen-av-1', 'ARTIST_VERIFIED');
      const result = factory.generate({ master_asset_id: 'gen-av-1', recipe_id: approvedRecipeId }, 'admin');
      assert.equal(result.derivative.provenance_class, 'ARTIST_VERIFIED');
      // ARTIST_VERIFIED gets PRINT + LICENSE
      assert.equal(result.entitlements.length, 2);
      const types = result.entitlements.map((e: any) => e.entitlement_type).sort();
      assert.deepEqual(types, ['LICENSE', 'PRINT']);
    });

    it('blocks generation for UNVERIFIED asset', () => {
      seedMaster('gen-uv-1');
      assignProvenance('gen-uv-1', 'UNVERIFIED');
      assert.throws(() => {
        factory.generate({ master_asset_id: 'gen-uv-1', recipe_id: approvedRecipeId }, 'admin');
      }, /Trust Gate/i);
    });

    it('blocks generation when no provenance exists', () => {
      seedMaster('gen-none-1');
      assert.throws(() => {
        factory.generate({ master_asset_id: 'gen-none-1', recipe_id: approvedRecipeId }, 'admin');
      }, /Trust Gate/i);
    });

    it('blocks generation with unapproved recipe', () => {
      seedMaster('gen-draft-1');
      assignProvenance('gen-draft-1', 'CHROMA_CAPTURED');
      const draft = factory.createRecipe({
        recipe_name: 'UNAPPROVED',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      assert.throws(() => {
        factory.generate({ master_asset_id: 'gen-draft-1', recipe_id: draft.recipe_id }, 'admin');
      }, /not approved/i);
    });

    it('blocks generation with nonexistent recipe', () => {
      seedMaster('gen-norecipe-1');
      assignProvenance('gen-norecipe-1', 'CHROMA_CAPTURED');
      assert.throws(() => {
        factory.generate({ master_asset_id: 'gen-norecipe-1', recipe_id: 'nonexistent' }, 'admin');
      }, /not found/i);
    });

    it('computes correct output dimensions', () => {
      seedMaster('gen-dim-1');
      assignProvenance('gen-dim-1', 'CHROMA_CAPTURED');
      const result = factory.generate({ master_asset_id: 'gen-dim-1', recipe_id: approvedRecipeId }, 'admin');
      // 24in × 300dpi = 7200, 36in × 300dpi = 10800
      assert.equal(result.derivative.output_px_width, 7200);
      assert.equal(result.derivative.output_px_height, 10800);
    });

    it('produces deterministic output hash for same inputs', () => {
      seedMaster('gen-det-1');
      assignProvenance('gen-det-1', 'CHROMA_CAPTURED');
      const r1 = factory.generate({ master_asset_id: 'gen-det-1', recipe_id: approvedRecipeId }, 'admin');

      seedMaster('gen-det-2');
      // Same fingerprint_hash pattern → same master_sha256
      db.prepare(`UPDATE master_assets SET fingerprint_hash = 'hash-gen-det-1' WHERE master_id = 'gen-det-2'`).run();
      assignProvenance('gen-det-2', 'CHROMA_CAPTURED');
      const r2 = factory.generate({ master_asset_id: 'gen-det-2', recipe_id: approvedRecipeId }, 'admin');

      assert.equal(r1.derivative.output_sha256, r2.derivative.output_sha256);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Derivative Retrieval & Entitlements
  // ═══════════════════════════════════════════════════════════════

  describe('getDerivative()', () => {
    it('returns derivative with entitlements', () => {
      seedMaster('get-d-1');
      assignProvenance('get-d-1', 'CHROMA_CAPTURED');
      const recipe = factory.createRecipe({
        recipe_name: 'GET_D_RECIPE',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      factory.approveRecipe(recipe.recipe_id, 'admin');
      const gen = factory.generate({ master_asset_id: 'get-d-1', recipe_id: recipe.recipe_id }, 'admin');

      const result = factory.getDerivative(gen.derivative.derivative_id);
      assert.ok(result);
      assert.equal(result.derivative.derivative_id, gen.derivative.derivative_id);
      assert.ok(result.entitlements.length > 0);
    });

    it('returns null when not found', () => {
      const result = factory.getDerivative('nonexistent');
      assert.equal(result, null);
    });
  });

  describe('checkDerivativeEntitlement()', () => {
    it('returns true for existing PRINT entitlement', () => {
      seedMaster('ent-check-1');
      assignProvenance('ent-check-1', 'CHROMA_CAPTURED');
      const recipe = factory.createRecipe({
        recipe_name: 'ENT_CHECK',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      factory.approveRecipe(recipe.recipe_id, 'admin');
      const gen = factory.generate({ master_asset_id: 'ent-check-1', recipe_id: recipe.recipe_id }, 'admin');

      assert.equal(factory.checkDerivativeEntitlement(gen.derivative.derivative_id, 'PRINT'), true);
      assert.equal(factory.checkDerivativeEntitlement(gen.derivative.derivative_id, 'LICENSE'), true);
      assert.equal(factory.checkDerivativeEntitlement(gen.derivative.derivative_id, 'MINT'), true);
    });

    it('returns false for PREVIEW_ONLY (not granted)', () => {
      seedMaster('ent-check-2');
      assignProvenance('ent-check-2', 'CHROMA_CAPTURED');
      const recipe = factory.createRecipe({
        recipe_name: 'ENT_CHECK_2',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      factory.approveRecipe(recipe.recipe_id, 'admin');
      const gen = factory.generate({ master_asset_id: 'ent-check-2', recipe_id: recipe.recipe_id }, 'admin');

      assert.equal(factory.checkDerivativeEntitlement(gen.derivative.derivative_id, 'PREVIEW_ONLY'), false);
    });

    it('returns false for nonexistent derivative', () => {
      assert.equal(factory.checkDerivativeEntitlement('nonexistent', 'PRINT'), false);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Hash Chain Verification
  // ═══════════════════════════════════════════════════════════════

  describe('verifyHashChain()', () => {
    it('validates correct hash chain', () => {
      seedMaster('hash-v-1');
      assignProvenance('hash-v-1', 'CHROMA_CAPTURED');
      const recipe = factory.createRecipe({
        recipe_name: 'HASH_VERIFY',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      factory.approveRecipe(recipe.recipe_id, 'admin');
      const gen = factory.generate({ master_asset_id: 'hash-v-1', recipe_id: recipe.recipe_id }, 'admin');

      const result = factory.verifyHashChain(gen.derivative.derivative_id);
      assert.equal(result.valid, true);
    });

    it('detects tampered hash chain', () => {
      seedMaster('hash-v-2');
      assignProvenance('hash-v-2', 'CHROMA_CAPTURED');
      const recipe = factory.createRecipe({
        recipe_name: 'HASH_TAMPER',
        recipe_spec_json: VALID_SPEC,
        output_type: 'print',
      }, 'admin');
      factory.approveRecipe(recipe.recipe_id, 'admin');
      const gen = factory.generate({ master_asset_id: 'hash-v-2', recipe_id: recipe.recipe_id }, 'admin');

      // Tamper with the output hash
      db.prepare(`UPDATE arc_derivatives SET output_sha256 = 'tampered' WHERE derivative_id = ?`).run(gen.derivative.derivative_id);

      const result = factory.verifyHashChain(gen.derivative.derivative_id);
      assert.equal(result.valid, false);
      assert.ok(result.reason.includes('mismatch'));
    });

    it('returns not found for nonexistent derivative', () => {
      const result = factory.verifyHashChain('nonexistent');
      assert.equal(result.valid, false);
      assert.ok(result.reason.includes('not found'));
    });
  });
});
