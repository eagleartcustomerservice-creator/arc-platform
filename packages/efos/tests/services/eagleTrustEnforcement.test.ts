/**
 * Eagle Trust Enforcement — Integration Tests
 *
 * Tests that Eagle's addItems() respects the ARC trust chain:
 *   1. Provenance gate (assertAllowed)
 *   2. Derivative entitlement gate
 *   3. Rights grant gate
 *   Plus graceful degradation when arc tables don't exist.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

describe('Eagle Trust Enforcement', () => {
  let db: any;
  let EaglePrintJobService: any;
  let TrustGateService: any;
  let RightsLedgerService: any;
  let eagleSvc: any;
  let trustSvc: any;
  let rightsSvc: any;

  const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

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

  function seedIccProfile(profileId = 'icc-eagle-test') {
    db.prepare(`
      INSERT OR IGNORE INTO eagle_icc_profiles (
        icc_profile_id, vendor, paper_name, printer_model,
        profile_version, file_sha256
      ) VALUES (?, 'TestVendor', 'TestPaper', 'Epson P9570', '1.0', 'sha256-icc')
    `).run(profileId);
  }

  function seedPreset(presetId = 'preset-eagle-test', iccProfileId = 'icc-eagle-test') {
    seedIccProfile(iccProfileId);
    db.prepare(`
      INSERT OR IGNORE INTO eagle_print_presets (
        preset_id, printer_model, paper_vendor, paper_name, gsm,
        roll_widths_csv, quality_mode, resolution_dpi, rendering_intent,
        black_point_comp, printable_margin_each_side_in, icc_profile_id,
        hotfolder_key, is_active
      ) VALUES (?, 'Epson P9570', 'TestVendor', 'TestPaper', 200,
        '24,36,44', 'HQ', 300, 'PERCEPTUAL', 1, 0.25, ?,
        'test-hotfolder', 1)
    `).run(presetId, iccProfileId);
  }

  function createDraftJob(): string {
    const job = eagleSvc.createDraft({
      preset_id: 'preset-eagle-test',
      printer_id: 'printer-test',
      roll_width_in: 24,
    }, 'admin');
    return job.eagle_print_job_id;
  }

  function seedDerivativeEntitlement(derivativeId: string) {
    const crypto = require('crypto');
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO arc_derivatives (
        derivative_id, master_asset_id, recipe_id,
        master_sha256, recipe_hash_sha256, output_sha256,
        generator_version, provenance_class, status, created_by, created_at
      ) VALUES (?, 'placeholder', 'placeholder',
        'sha256-master', 'sha256-recipe', 'sha256-output',
        '1.0.0', 'CHROMA_CAPTURED', 'complete', 'admin', datetime('now'))
    `).run(derivativeId);
    db.prepare(`
      INSERT INTO arc_derivative_entitlements (
        entitlement_id, derivative_id, entitlement_type, granted_at, granted_by
      ) VALUES (?, ?, 'PRINT', datetime('now'), 'admin')
    `).run(crypto.randomUUID(), derivativeId);
    db.pragma('foreign_keys = ON');
  }

  before(async () => {
    db = migrateInMemory();

    const eagleMod = await import('../../src/services/eaglePrintJob.js');
    const trustMod = await import('../../../../src/services/trustGate.js');
    const rightsMod = await import('../../../../src/services/rightsLedger.js');

    EaglePrintJobService = eagleMod.EaglePrintJobService;
    TrustGateService = trustMod.TrustGateService;
    RightsLedgerService = rightsMod.RightsLedgerService;

    eagleSvc = new EaglePrintJobService(db, silentLogger);
    trustSvc = new TrustGateService(db, silentLogger);
    rightsSvc = new RightsLedgerService(db, silentLogger);

    seedPreset();
  });

  after(() => {
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // Full valid chain — CHROMA_CAPTURED + entitlement + grant
  // ═══════════════════════════════════════════════════════════════

  it('addItems passes with full valid chain (CHROMA_CAPTURED + entitlement + grant)', () => {
    seedMaster('eagle-trust-1');
    seedOpcCert('eagle-trust-1');

    // Assign provenance
    trustSvc.assignProvenance('eagle-trust-1', {
      provenance_class: 'CHROMA_CAPTURED',
      evidence_type: 'CAPTURE_SESSION',
    }, 'admin');

    // Create rights grant
    rightsSvc.createGrant({
      master_asset_id: 'eagle-trust-1',
      right_type: 'PRINT',
      grantee_type: 'platform',
      granted_by: 'admin',
    });

    // Create derivative entitlement
    seedDerivativeEntitlement('deriv-eagle-1');

    // Should succeed
    const jobId = createDraftJob();
    const items = eagleSvc.addItems(jobId, [{
      master_asset_id: 'eagle-trust-1',
      derivative_asset_id: 'deriv-eagle-1',
      derivative_sha256: 'sha256-test',
      final_w_in: 24,
      final_h_in: 36,
    }]);
    assert.ok(items.length >= 1);
  });

  // ═══════════════════════════════════════════════════════════════
  // ARTIST_VERIFIED with PRINT grant passes
  // ═══════════════════════════════════════════════════════════════

  it('addItems passes for ARTIST_VERIFIED with PRINT grant', () => {
    seedMaster('eagle-trust-av', 'artist-eagle-av');

    // Create and approve artist verification
    const verification = trustSvc.verifyArtist('artist-eagle-av', {
      verification_method: 'kyc_identity',
      verification_level: 'standard',
    });
    trustSvc.approveVerification(verification.verification_id, 'admin');

    // Assign provenance
    trustSvc.assignProvenance('eagle-trust-av', {
      provenance_class: 'ARTIST_VERIFIED',
      evidence_type: 'ARTIST_KYC',
    }, 'admin');

    // Create rights grant
    rightsSvc.createGrant({
      master_asset_id: 'eagle-trust-av',
      right_type: 'PRINT',
      grantee_type: 'platform',
      granted_by: 'admin',
    });

    // Seed derivative entitlement
    seedDerivativeEntitlement('deriv-eagle-av');

    const jobId = createDraftJob();
    const items = eagleSvc.addItems(jobId, [{
      master_asset_id: 'eagle-trust-av',
      derivative_asset_id: 'deriv-eagle-av',
      derivative_sha256: 'sha256-test',
      final_w_in: 16,
      final_h_in: 20,
    }]);
    assert.ok(items.length >= 1);
  });

  // ═══════════════════════════════════════════════════════════════
  // Provenance block — UNVERIFIED
  // ═══════════════════════════════════════════════════════════════

  it('addItems throws on UNVERIFIED provenance', () => {
    seedMaster('eagle-trust-uv');

    trustSvc.assignProvenance('eagle-trust-uv', {
      provenance_class: 'UNVERIFIED',
      evidence_type: 'MANUAL_ADMIN',
    }, 'admin');

    const jobId = createDraftJob();
    assert.throws(() => {
      eagleSvc.addItems(jobId, [{
        master_asset_id: 'eagle-trust-uv',
        derivative_asset_id: 'deriv-test',
        derivative_sha256: 'sha256-test',
        final_w_in: 24,
        final_h_in: 36,
      }]);
    }, /Trust Gate/i);
  });

  // ═══════════════════════════════════════════════════════════════
  // No provenance assigned
  // ═══════════════════════════════════════════════════════════════

  it('addItems throws when no provenance assigned', () => {
    seedMaster('eagle-trust-no-prov');

    const jobId = createDraftJob();
    assert.throws(() => {
      eagleSvc.addItems(jobId, [{
        master_asset_id: 'eagle-trust-no-prov',
        derivative_asset_id: 'deriv-test',
        derivative_sha256: 'sha256-test',
        final_w_in: 24,
        final_h_in: 36,
      }]);
    }, /Trust Gate/i);
  });

  // ═══════════════════════════════════════════════════════════════
  // Missing derivative entitlement
  // ═══════════════════════════════════════════════════════════════

  it('addItems throws on missing derivative PRINT entitlement', () => {
    seedMaster('eagle-trust-no-ent');
    seedOpcCert('eagle-trust-no-ent');

    trustSvc.assignProvenance('eagle-trust-no-ent', {
      provenance_class: 'CHROMA_CAPTURED',
      evidence_type: 'CAPTURE_SESSION',
    }, 'admin');

    rightsSvc.createGrant({
      master_asset_id: 'eagle-trust-no-ent',
      right_type: 'PRINT',
      grantee_type: 'platform',
      granted_by: 'admin',
    });

    const jobId = createDraftJob();
    assert.throws(() => {
      eagleSvc.addItems(jobId, [{
        master_asset_id: 'eagle-trust-no-ent',
        derivative_asset_id: 'deriv-no-entitlement',
        derivative_sha256: 'sha256-test',
        final_w_in: 24,
        final_h_in: 36,
      }]);
    }, /lacks PRINT entitlement/i);
  });

  // ═══════════════════════════════════════════════════════════════
  // Missing rights grant
  // ═══════════════════════════════════════════════════════════════

  it('addItems throws on missing PRINT rights grant', () => {
    seedMaster('eagle-trust-no-grant');
    seedOpcCert('eagle-trust-no-grant');

    trustSvc.assignProvenance('eagle-trust-no-grant', {
      provenance_class: 'CHROMA_CAPTURED',
      evidence_type: 'CAPTURE_SESSION',
    }, 'admin');

    // No grant created — should fail on rights gate
    const jobId = createDraftJob();
    assert.throws(() => {
      eagleSvc.addItems(jobId, [{
        master_asset_id: 'eagle-trust-no-grant',
        derivative_asset_id: 'deriv-test',
        derivative_sha256: 'sha256-test',
        final_w_in: 24,
        final_h_in: 36,
      }]);
    }, /PRINT/i);
  });

  // ═══════════════════════════════════════════════════════════════
  // Revoked rights grant
  // ═══════════════════════════════════════════════════════════════

  it('addItems throws on revoked rights grant', () => {
    seedMaster('eagle-trust-revoked');
    seedOpcCert('eagle-trust-revoked');

    trustSvc.assignProvenance('eagle-trust-revoked', {
      provenance_class: 'CHROMA_CAPTURED',
      evidence_type: 'CAPTURE_SESSION',
    }, 'admin');

    const grant = rightsSvc.createGrant({
      master_asset_id: 'eagle-trust-revoked',
      right_type: 'PRINT',
      grantee_type: 'platform',
      granted_by: 'admin',
    });
    rightsSvc.revokeGrant(grant.grant_id, 'Testing', 'admin');

    const jobId = createDraftJob();
    assert.throws(() => {
      eagleSvc.addItems(jobId, [{
        master_asset_id: 'eagle-trust-revoked',
        derivative_asset_id: 'deriv-test',
        derivative_sha256: 'sha256-test',
        final_w_in: 24,
        final_h_in: 36,
      }]);
    }, /PRINT/i);
  });

  // ═══════════════════════════════════════════════════════════════
  // Exhausted rights grant
  // ═══════════════════════════════════════════════════════════════

  it('addItems throws on exhausted rights grant', () => {
    seedMaster('eagle-trust-exhaust');
    seedOpcCert('eagle-trust-exhaust');

    trustSvc.assignProvenance('eagle-trust-exhaust', {
      provenance_class: 'CHROMA_CAPTURED',
      evidence_type: 'CAPTURE_SESSION',
    }, 'admin');

    const grant = rightsSvc.createGrant({
      master_asset_id: 'eagle-trust-exhaust',
      right_type: 'PRINT',
      grantee_type: 'platform',
      max_editions: 1,
      granted_by: 'admin',
    });
    rightsSvc.incrementEditionCount(grant.grant_id); // exhaust it

    const jobId = createDraftJob();
    assert.throws(() => {
      eagleSvc.addItems(jobId, [{
        master_asset_id: 'eagle-trust-exhaust',
        derivative_asset_id: 'deriv-test',
        derivative_sha256: 'sha256-test',
        final_w_in: 24,
        final_h_in: 36,
      }]);
    }, /PRINT/i);
  });

  // ═══════════════════════════════════════════════════════════════
  // Items without master_asset_id bypass enforcement
  // ═══════════════════════════════════════════════════════════════

  it('addItems passes when no master_asset_id (manual items)', () => {
    const jobId = createDraftJob();
    const items = eagleSvc.addItems(jobId, [{
      derivative_asset_id: 'manual-deriv-1',
      derivative_sha256: 'sha256-manual',
      final_w_in: 8,
      final_h_in: 10,
    }]);
    assert.ok(items.length >= 1);
  });

  // ═══════════════════════════════════════════════════════════════
  // Multiple items: valid + invalid = all fail (transaction)
  // ═══════════════════════════════════════════════════════════════

  it('addItems with mixed valid/invalid items fails entirely', () => {
    // The trust gate check happens before the transaction insert,
    // so the first failing item throws before any inserts
    seedMaster('eagle-trust-mixed-ok');
    seedOpcCert('eagle-trust-mixed-ok');
    trustSvc.assignProvenance('eagle-trust-mixed-ok', {
      provenance_class: 'CHROMA_CAPTURED',
      evidence_type: 'CAPTURE_SESSION',
    }, 'admin');
    rightsSvc.createGrant({
      master_asset_id: 'eagle-trust-mixed-ok',
      right_type: 'PRINT',
      grantee_type: 'platform',
      granted_by: 'admin',
    });
    seedDerivativeEntitlement('deriv-mixed-ok');

    seedMaster('eagle-trust-mixed-fail');
    // No provenance for mixed-fail → will trigger trust gate

    const jobId = createDraftJob();
    assert.throws(() => {
      eagleSvc.addItems(jobId, [
        {
          master_asset_id: 'eagle-trust-mixed-ok',
          derivative_asset_id: 'deriv-mixed-ok',
          derivative_sha256: 'sha256-ok',
          final_w_in: 24,
          final_h_in: 36,
        },
        {
          master_asset_id: 'eagle-trust-mixed-fail',
          derivative_asset_id: 'deriv-fail',
          derivative_sha256: 'sha256-fail',
          final_w_in: 24,
          final_h_in: 36,
        },
      ]);
    }, /Trust Gate/i);

    // Verify no items were added (transactional safety - the throw is before the insert transaction)
    const items = eagleSvc.getJobItems(jobId);
    assert.equal(items.length, 0);
  });
});

// ═══════════════════════════════════════════════════════════════
// Separate describe: graceful degradation when arc tables don't exist
// ═══════════════════════════════════════════════════════════════

describe('Eagle Trust Enforcement — Graceful Degradation', () => {
  let db: any;
  let eagleSvc: any;

  const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

  function migrateWithoutArcTables() {
    const Database = require('better-sqlite3');
    const fs = require('fs');
    const path = require('path');
    const tmpDb = new Database(':memory:');
    tmpDb.pragma('journal_mode = WAL');
    tmpDb.pragma('foreign_keys = ON');

    const migrationsDir = path.join(process.cwd(), 'db', 'migrations');
    const files = fs.readdirSync(migrationsDir)
      .filter((f: string) => f.endsWith('.sql'))
      .sort()
      .filter((f: string) => !f.includes('097_trust_gate')); // skip arc tables migration

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      tmpDb.exec(sql);
    }
    return tmpDb;
  }

  before(async () => {
    db = migrateWithoutArcTables();
    const eagleMod = await import('../../src/services/eaglePrintJob.js');
    eagleSvc = new eagleMod.EaglePrintJobService(db, silentLogger);

    // Seed preset
    db.prepare(`
      INSERT OR IGNORE INTO eagle_icc_profiles (
        icc_profile_id, vendor, paper_name, printer_model,
        profile_version, file_sha256
      ) VALUES ('icc-degrade', 'TestVendor', 'DegradePaper', 'Epson P9570', '1.0', 'sha256-icc-deg')
    `).run();
    db.prepare(`
      INSERT OR IGNORE INTO eagle_print_presets (
        preset_id, printer_model, paper_vendor, paper_name, gsm,
        roll_widths_csv, quality_mode, resolution_dpi, rendering_intent,
        black_point_comp, printable_margin_each_side_in, icc_profile_id,
        hotfolder_key, is_active
      ) VALUES ('preset-degrade', 'Epson P9570', 'TestVendor', 'DegradePaper', 200,
        '24,36,44', 'HQ', 300, 'PERCEPTUAL', 1, 0.25, 'icc-degrade',
        'test-hotfolder', 1)
    `).run();
  });

  after(() => {
    if (db) db.close();
  });

  it('addItems passes when arc tables do not exist (graceful degradation)', () => {
    const job = eagleSvc.createDraft({
      preset_id: 'preset-degrade',
      printer_id: 'printer-test',
      roll_width_in: 24,
    }, 'admin');

    // This should succeed even with master_asset_id because arc tables don't exist
    const items = eagleSvc.addItems(job.eagle_print_job_id, [{
      master_asset_id: 'some-asset',
      derivative_asset_id: 'some-deriv',
      derivative_sha256: 'sha256-test',
      final_w_in: 24,
      final_h_in: 36,
    }]);
    assert.ok(items.length >= 1);
  });
});
