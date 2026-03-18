/**
 * Trust Gate Service — Unit Tests
 *
 * Tests for:
 *   assertAllowed() — standalone policy engine (18 combos + edge cases)
 *   TrustGateService — provenance assignment, capture sessions, artist verification, badges
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

describe('Trust Gate Service', () => {
  let db: any;
  let assertAllowed: any;
  let TrustGateService: any;
  let svc: any;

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

  function assignProvenanceDirect(masterId: string, provenanceClass: string) {
    const crypto = require('crypto');
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR REPLACE INTO arc_asset_provenance (
        provenance_id, master_asset_id, provenance_class, evidence_type,
        badge_codes, assigned_by, assigned_at, created_at, updated_at
      ) VALUES (?, ?, ?, 'MANUAL_ADMIN', '[]', 'test', datetime('now'), datetime('now'), datetime('now'))
    `).run(`p-${crypto.randomUUID()}`, masterId, provenanceClass);
    db.pragma('foreign_keys = ON');
  }

  before(async () => {
    db = migrate();
    const mod = await import('../../dist-app/services/trustGate.js');
    assertAllowed = mod.assertAllowed;
    TrustGateService = mod.TrustGateService;
    svc = new TrustGateService(db);
  });

  after(() => {
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // assertAllowed() — Policy Engine
  // ═══════════════════════════════════════════════════════════════

  describe('assertAllowed()', () => {
    it('returns not allowed when no provenance exists', () => {
      const result = assertAllowed(db, 'nonexistent-asset', 'DERIVATIVE_GENERATE');
      assert.equal(result.allowed, false);
      assert.equal(result.provenance_class, null);
      assert.ok(result.reason.includes('No provenance'));
    });

    // CHROMA_CAPTURED — all 6 actions allowed
    it('CHROMA_CAPTURED allows DERIVATIVE_GENERATE', () => {
      seedMaster('cc-1');
      assignProvenanceDirect('cc-1', 'CHROMA_CAPTURED');
      const result = assertAllowed(db, 'cc-1', 'DERIVATIVE_GENERATE');
      assert.equal(result.allowed, true);
      assert.equal(result.provenance_class, 'CHROMA_CAPTURED');
    });

    it('CHROMA_CAPTURED allows SKU_CREATE', () => {
      const result = assertAllowed(db, 'cc-1', 'SKU_CREATE');
      assert.equal(result.allowed, true);
    });

    it('CHROMA_CAPTURED allows LIST_PUBLISH', () => {
      const result = assertAllowed(db, 'cc-1', 'LIST_PUBLISH');
      assert.equal(result.allowed, true);
    });

    it('CHROMA_CAPTURED allows PRINT_SUBMIT', () => {
      const result = assertAllowed(db, 'cc-1', 'PRINT_SUBMIT');
      assert.equal(result.allowed, true);
    });

    it('CHROMA_CAPTURED allows LICENSE_ISSUE', () => {
      const result = assertAllowed(db, 'cc-1', 'LICENSE_ISSUE');
      assert.equal(result.allowed, true);
    });

    it('CHROMA_CAPTURED allows MINT_TOKEN', () => {
      const result = assertAllowed(db, 'cc-1', 'MINT_TOKEN');
      assert.equal(result.allowed, true);
    });

    // ARTIST_VERIFIED — 4 allowed, 2 blocked
    it('ARTIST_VERIFIED allows DERIVATIVE_GENERATE', () => {
      seedMaster('av-1');
      assignProvenanceDirect('av-1', 'ARTIST_VERIFIED');
      const result = assertAllowed(db, 'av-1', 'DERIVATIVE_GENERATE');
      assert.equal(result.allowed, true);
      assert.equal(result.provenance_class, 'ARTIST_VERIFIED');
    });

    it('ARTIST_VERIFIED allows SKU_CREATE', () => {
      const result = assertAllowed(db, 'av-1', 'SKU_CREATE');
      assert.equal(result.allowed, true);
    });

    it('ARTIST_VERIFIED allows LIST_PUBLISH', () => {
      const result = assertAllowed(db, 'av-1', 'LIST_PUBLISH');
      assert.equal(result.allowed, true);
    });

    it('ARTIST_VERIFIED allows PRINT_SUBMIT', () => {
      const result = assertAllowed(db, 'av-1', 'PRINT_SUBMIT');
      assert.equal(result.allowed, true);
    });

    it('ARTIST_VERIFIED blocks LICENSE_ISSUE', () => {
      const result = assertAllowed(db, 'av-1', 'LICENSE_ISSUE');
      assert.equal(result.allowed, false);
      assert.ok(result.reason.includes('ARTIST_VERIFIED'));
      assert.ok(result.reason.includes('LICENSE_ISSUE'));
    });

    it('ARTIST_VERIFIED blocks MINT_TOKEN', () => {
      const result = assertAllowed(db, 'av-1', 'MINT_TOKEN');
      assert.equal(result.allowed, false);
    });

    // UNVERIFIED — all 6 blocked
    it('UNVERIFIED blocks DERIVATIVE_GENERATE', () => {
      seedMaster('uv-1');
      assignProvenanceDirect('uv-1', 'UNVERIFIED');
      const result = assertAllowed(db, 'uv-1', 'DERIVATIVE_GENERATE');
      assert.equal(result.allowed, false);
      assert.equal(result.provenance_class, 'UNVERIFIED');
    });

    it('UNVERIFIED blocks SKU_CREATE', () => {
      const result = assertAllowed(db, 'uv-1', 'SKU_CREATE');
      assert.equal(result.allowed, false);
    });

    it('UNVERIFIED blocks LIST_PUBLISH', () => {
      const result = assertAllowed(db, 'uv-1', 'LIST_PUBLISH');
      assert.equal(result.allowed, false);
    });

    it('UNVERIFIED blocks PRINT_SUBMIT', () => {
      const result = assertAllowed(db, 'uv-1', 'PRINT_SUBMIT');
      assert.equal(result.allowed, false);
    });

    it('UNVERIFIED blocks LICENSE_ISSUE', () => {
      const result = assertAllowed(db, 'uv-1', 'LICENSE_ISSUE');
      assert.equal(result.allowed, false);
    });

    it('UNVERIFIED blocks MINT_TOKEN', () => {
      const result = assertAllowed(db, 'uv-1', 'MINT_TOKEN');
      assert.equal(result.allowed, false);
    });

    // Badge return
    it('returns badges from provenance record', () => {
      seedMaster('badge-1');
      db.pragma('foreign_keys = OFF');
      db.prepare(`
        INSERT OR REPLACE INTO arc_asset_provenance (
          provenance_id, master_asset_id, provenance_class, evidence_type,
          badge_codes, assigned_by, assigned_at, created_at, updated_at
        ) VALUES ('p-badge', 'badge-1', 'CHROMA_CAPTURED', 'CAPTURE_SESSION',
          '["CHROMA_CERTIFIED","OPC_LEVEL_5","PROVENANCE_COMPLETE"]',
          'test', datetime('now'), datetime('now'), datetime('now'))
      `).run();
      db.pragma('foreign_keys = ON');

      const result = assertAllowed(db, 'badge-1', 'PRINT_SUBMIT');
      assert.equal(result.allowed, true);
      assert.ok(result.badges.includes('CHROMA_CERTIFIED'));
      assert.ok(result.badges.includes('OPC_LEVEL_5'));
      assert.ok(result.badges.includes('PROVENANCE_COMPLETE'));
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // TrustGateService — assignProvenance
  // ═══════════════════════════════════════════════════════════════

  describe('assignProvenance()', () => {
    it('assigns UNVERIFIED without evidence', () => {
      seedMaster('assign-1');
      const result = svc.assignProvenance('assign-1', {
        provenance_class: 'UNVERIFIED',
        evidence_type: 'MANUAL_ADMIN',
      }, 'admin');
      assert.equal(result.provenance_class, 'UNVERIFIED');
      assert.equal(result.master_asset_id, 'assign-1');
      assert.ok(result.provenance_id);
    });

    it('assigns CHROMA_CAPTURED when OPC cert exists', () => {
      seedMaster('assign-2');
      seedOpcCert('assign-2', 5);
      const result = svc.assignProvenance('assign-2', {
        provenance_class: 'CHROMA_CAPTURED',
        evidence_type: 'CAPTURE_SESSION',
      }, 'admin');
      assert.equal(result.provenance_class, 'CHROMA_CAPTURED');
      // Should have CHROMA_CERTIFIED + OPC_LEVEL_5 + PROVENANCE_COMPLETE badges
      const badges = JSON.parse(result.badge_codes);
      assert.ok(badges.includes('CHROMA_CERTIFIED'));
      assert.ok(badges.includes('OPC_LEVEL_5'));
      assert.ok(badges.includes('PROVENANCE_COMPLETE'));
    });

    it('rejects CHROMA_CAPTURED when no OPC cert exists', () => {
      seedMaster('assign-3');
      assert.throws(() => {
        svc.assignProvenance('assign-3', {
          provenance_class: 'CHROMA_CAPTURED',
          evidence_type: 'CAPTURE_SESSION',
        }, 'admin');
      }, /no optical certification/i);
    });

    it('assigns ARTIST_VERIFIED when approved verification exists', () => {
      seedMaster('assign-4', 'artist-4');
      // Create and approve an artist verification
      const verification = svc.verifyArtist('artist-4', {
        verification_method: 'kyc_identity',
        verification_level: 'standard',
      });
      svc.approveVerification(verification.verification_id, 'reviewer-1');

      const result = svc.assignProvenance('assign-4', {
        provenance_class: 'ARTIST_VERIFIED',
        evidence_type: 'ARTIST_KYC',
      }, 'admin');
      assert.equal(result.provenance_class, 'ARTIST_VERIFIED');
      const badges = JSON.parse(result.badge_codes);
      assert.ok(badges.includes('ARTIST_VERIFIED'));
    });

    it('rejects ARTIST_VERIFIED when no approved verification exists', () => {
      seedMaster('assign-5', 'artist-5');
      assert.throws(() => {
        svc.assignProvenance('assign-5', {
          provenance_class: 'ARTIST_VERIFIED',
          evidence_type: 'ARTIST_KYC',
        }, 'admin');
      }, /no approved verification/i);
    });

    it('throws when master asset does not exist', () => {
      assert.throws(() => {
        svc.assignProvenance('nonexistent-master', {
          provenance_class: 'UNVERIFIED',
          evidence_type: 'MANUAL_ADMIN',
        }, 'admin');
      }, /not found/i);
    });

    it('upserts provenance (overwrites existing)', () => {
      seedMaster('assign-6');
      svc.assignProvenance('assign-6', {
        provenance_class: 'UNVERIFIED',
        evidence_type: 'MANUAL_ADMIN',
      }, 'admin');

      // Now upgrade to CHROMA_CAPTURED
      seedOpcCert('assign-6', 4);
      const result = svc.assignProvenance('assign-6', {
        provenance_class: 'CHROMA_CAPTURED',
        evidence_type: 'CAPTURE_SESSION',
      }, 'admin');
      assert.equal(result.provenance_class, 'CHROMA_CAPTURED');
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // TrustGateService — getProvenance
  // ═══════════════════════════════════════════════════════════════

  describe('getProvenance()', () => {
    it('returns provenance when it exists', () => {
      seedMaster('get-1');
      svc.assignProvenance('get-1', {
        provenance_class: 'UNVERIFIED',
        evidence_type: 'MANUAL_ADMIN',
      }, 'admin');

      const result = svc.getProvenance('get-1');
      assert.ok(result);
      assert.equal(result.master_asset_id, 'get-1');
      assert.equal(result.provenance_class, 'UNVERIFIED');
    });

    it('returns null when no provenance exists', () => {
      const result = svc.getProvenance('nonexistent');
      assert.equal(result, null);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // TrustGateService — Chroma Capture Sessions
  // ═══════════════════════════════════════════════════════════════

  describe('createChromaCaptureSession()', () => {
    it('creates a capture session', () => {
      seedPerson('operator-1');
      const session = svc.createChromaCaptureSession({
        operator_person_id: 'operator-1',
        session_type: 'full_capture',
      });
      assert.ok(session.capture_session_id);
      assert.equal(session.operator_person_id, 'operator-1');
      assert.equal(session.session_type, 'full_capture');
      assert.equal(session.status, 'open');
    });

    it('creates a calibration-only session', () => {
      const session = svc.createChromaCaptureSession({
        operator_person_id: 'operator-1',
        session_type: 'calibration_only',
        notes: 'Weekly calibration',
      });
      assert.equal(session.session_type, 'calibration_only');
      assert.equal(session.notes, 'Weekly calibration');
    });
  });

  describe('attachMasterToCaptureSession()', () => {
    it('attaches a master asset to a session', () => {
      seedMaster('attach-1');
      const session = svc.createChromaCaptureSession({
        operator_person_id: 'operator-1',
        session_type: 'full_capture',
      });

      const updated = svc.attachMasterToCaptureSession(
        session.capture_session_id, 'attach-1', 'admin'
      );
      assert.equal(updated.master_asset_id, 'attach-1');
    });

    it('auto-assigns CHROMA_CAPTURED when OPC cert exists', () => {
      seedMaster('attach-2');
      seedOpcCert('attach-2', 5);
      const session = svc.createChromaCaptureSession({
        operator_person_id: 'operator-1',
        session_type: 'full_capture',
      });

      svc.attachMasterToCaptureSession(
        session.capture_session_id, 'attach-2', 'admin'
      );

      const provenance = svc.getProvenance('attach-2');
      assert.ok(provenance);
      assert.equal(provenance.provenance_class, 'CHROMA_CAPTURED');
    });

    it('throws when session does not exist', () => {
      assert.throws(() => {
        svc.attachMasterToCaptureSession('nonexistent', 'attach-1', 'admin');
      }, /not found/i);
    });

    it('throws when master does not exist', () => {
      const session = svc.createChromaCaptureSession({
        operator_person_id: 'operator-1',
        session_type: 'full_capture',
      });
      assert.throws(() => {
        svc.attachMasterToCaptureSession(
          session.capture_session_id, 'nonexistent-master', 'admin'
        );
      }, /not found/i);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // TrustGateService — Artist Verification
  // ═══════════════════════════════════════════════════════════════

  describe('verifyArtist()', () => {
    it('creates a verification record', () => {
      seedPerson('verify-artist-1');
      const v = svc.verifyArtist('verify-artist-1', {
        verification_method: 'kyc_identity',
        verification_level: 'standard',
      });
      assert.ok(v.verification_id);
      assert.equal(v.artist_person_id, 'verify-artist-1');
      assert.equal(v.status, 'pending');
      assert.equal(v.verification_method, 'kyc_identity');
      assert.equal(v.verification_level, 'standard');
    });

    it('creates with evidence_json', () => {
      seedPerson('verify-artist-2');
      const v = svc.verifyArtist('verify-artist-2', {
        verification_method: 'portfolio_review',
        verification_level: 'enhanced',
        evidence_json: '{"portfolio_url":"https://example.com"}',
      });
      assert.equal(v.evidence_json, '{"portfolio_url":"https://example.com"}');
    });
  });

  describe('approveVerification()', () => {
    it('approves a pending verification', () => {
      seedPerson('approve-artist-1');
      const v = svc.verifyArtist('approve-artist-1', {
        verification_method: 'in_person',
        verification_level: 'enhanced',
      });
      const approved = svc.approveVerification(v.verification_id, 'reviewer-1');
      assert.equal(approved.status, 'approved');
      assert.equal(approved.reviewer_person_id, 'reviewer-1');
      assert.ok(approved.reviewed_at);
    });

    it('throws when verification does not exist', () => {
      assert.throws(() => {
        svc.approveVerification('nonexistent', 'reviewer-1');
      }, /not found/i);
    });

    it('throws when already approved', () => {
      seedPerson('approve-artist-2');
      const v = svc.verifyArtist('approve-artist-2', {
        verification_method: 'kyc_identity',
        verification_level: 'basic',
      });
      svc.approveVerification(v.verification_id, 'reviewer-1');
      assert.throws(() => {
        svc.approveVerification(v.verification_id, 'reviewer-2');
      }, /already approved/i);
    });
  });

  describe('getArtistVerification()', () => {
    it('returns the latest verification', () => {
      seedPerson('get-verify-1');
      svc.verifyArtist('get-verify-1', {
        verification_method: 'kyc_identity',
        verification_level: 'basic',
      });
      const v = svc.getArtistVerification('get-verify-1');
      assert.ok(v);
      assert.equal(v.artist_person_id, 'get-verify-1');
    });

    it('returns null when no verification exists', () => {
      const v = svc.getArtistVerification('nonexistent-artist');
      assert.equal(v, null);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Badge Computation
  // ═══════════════════════════════════════════════════════════════

  describe('computeBadges()', () => {
    it('CHROMA_CAPTURED + OPC Level 5 → 3 badges', () => {
      seedMaster('badge-cc-1');
      seedOpcCert('badge-cc-1', 5);
      const badges = svc.computeBadges('badge-cc-1', 'CHROMA_CAPTURED');
      assert.ok(badges.includes('CHROMA_CERTIFIED'));
      assert.ok(badges.includes('OPC_LEVEL_5'));
      assert.ok(badges.includes('PROVENANCE_COMPLETE'));
      assert.equal(badges.length, 3);
    });

    it('CHROMA_CAPTURED + OPC Level 4 → OPC_LEVEL_4 badge', () => {
      seedMaster('badge-cc-2');
      seedOpcCert('badge-cc-2', 4);
      const badges = svc.computeBadges('badge-cc-2', 'CHROMA_CAPTURED');
      assert.ok(badges.includes('OPC_LEVEL_4'));
      assert.ok(!badges.includes('OPC_LEVEL_5'));
    });

    it('CHROMA_CAPTURED without OPC cert → CHROMA_CERTIFIED + PROVENANCE_COMPLETE only', () => {
      seedMaster('badge-cc-3');
      const badges = svc.computeBadges('badge-cc-3', 'CHROMA_CAPTURED');
      assert.ok(badges.includes('CHROMA_CERTIFIED'));
      assert.ok(badges.includes('PROVENANCE_COMPLETE'));
      assert.ok(!badges.includes('OPC_LEVEL_5'));
      assert.ok(!badges.includes('OPC_LEVEL_4'));
    });

    it('ARTIST_VERIFIED → ARTIST_VERIFIED + PROVENANCE_COMPLETE', () => {
      seedMaster('badge-av-1');
      const badges = svc.computeBadges('badge-av-1', 'ARTIST_VERIFIED');
      assert.ok(badges.includes('ARTIST_VERIFIED'));
      assert.ok(badges.includes('PROVENANCE_COMPLETE'));
      assert.equal(badges.length, 2);
    });

    it('UNVERIFIED → empty badges', () => {
      seedMaster('badge-uv-1');
      const badges = svc.computeBadges('badge-uv-1', 'UNVERIFIED');
      assert.equal(badges.length, 0);
    });
  });
});
