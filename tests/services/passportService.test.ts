/**
 * PassportService Tests
 *
 * Covers: issuePassport, getPassport, getPassportByMaster, verifyPassport,
 * revokePassport, supersedePassport, openDispute, resolveDispute,
 * registerSignerKey, confidence vector, state machine transitions.
 *
 * Uses in-memory SQLite via migrate() — each test run is isolated.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { migrate } from '../../dist-app/db/migrate.js';
import { PassportService } from '../../dist-app/services/passportService.js';

describe('PassportService', () => {
  let db: any;
  let service: PassportService;
  const now = new Date().toISOString();
  const MASTER_ID = 'ps-master-1';
  const PERSON_ID = 'ps-person-1';
  const ISSUER_ORG = 'arc-test-org';

  before(() => {
    process.env.NODE_ENV = 'test';
    db = migrate();
    db.pragma('foreign_keys = OFF');
    service = new PassportService(db);

    // Seed people + master_assets
    db.prepare(
      `INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
       VALUES (?, 'artist', 'PS User', ?, ?)`,
    ).run(PERSON_ID, now, now);

    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'PS Master', 'era-1', 'mastered', 'active_circulation',
               'fp-ps-1', ?, ?)`,
    ).run(MASTER_ID, PERSON_ID, now, now);
  });

  // ── issuePassport ─────────────────────────────────────────────────────────

  it('issuePassport throws when master_asset not found', () => {
    assert.throws(
      () => service.issuePassport('nonexistent-master', ISSUER_ORG),
      /not found/i,
    );
  });

  it('issuePassport creates a passport and returns PassportV1', () => {
    const passport = service.issuePassport(MASTER_ID, ISSUER_ORG);
    assert.ok(passport.passport_id, 'should have passport_id');
    assert.equal(passport['@context'], 'https://arc.io/passport/v1');
    assert.equal(passport.status, 'valid');
    assert.equal(passport.subject.master_asset_id, MASTER_ID);
    assert.equal(passport.issuer.org_id, ISSUER_ORG);
    assert.ok(Array.isArray(passport.signatures) && passport.signatures.length >= 1);
    assert.ok(passport.integrity?.passport_hash, 'should have passport_hash');
    assert.equal(passport.integrity?.passport_hash?.length, 64);
  });

  it('issuePassport throws if passport already exists for same master', () => {
    assert.throws(
      () => service.issuePassport(MASTER_ID, ISSUER_ORG),
      /already exists/i,
    );
  });

  // ── getPassport / getPassportByMaster ─────────────────────────────────────

  it('getPassport returns null for unknown id', () => {
    assert.equal(service.getPassport('nonexistent'), null);
  });

  it('getPassportByMaster returns the issued passport', () => {
    const result = service.getPassportByMaster(MASTER_ID);
    assert.ok(result !== null);
    assert.ok(result?.passport?.passport_id);
    assert.equal(result?.passport?.subject?.master_asset_id, MASTER_ID);
  });

  it('getPassport returns the same passport as getPassportByMaster', () => {
    const byMaster = service.getPassportByMaster(MASTER_ID);
    const byId = service.getPassport(byMaster!.passport.passport_id);
    assert.equal(byId?.passport.passport_id, byMaster?.passport.passport_id);
  });

  // ── verifyPassport ────────────────────────────────────────────────────────

  it('verifyPassport returns state=unknown for nonexistent passport', () => {
    const result = service.verifyPassport('nonexistent-passport');
    assert.equal(result.status.state, 'unknown');
  });

  it('verifyPassport returns state=valid for issued passport', () => {
    const byMaster = service.getPassportByMaster(MASTER_ID);
    const result = service.verifyPassport(byMaster!.passport.passport_id);
    assert.equal(result.status.state, 'valid');
  });

  it('verifyPassport confidence.overall is in [0,1]', () => {
    const byMaster = service.getPassportByMaster(MASTER_ID);
    const result = service.verifyPassport(byMaster!.passport.passport_id);
    assert.ok(result.confidence);
    assert.ok(result.confidence!.overall >= 0 && result.confidence!.overall <= 1);
    assert.ok(result.confidence!.capture_integrity >= 0 && result.confidence!.capture_integrity <= 1);
    assert.ok(result.confidence!.provenance_depth >= 0 && result.confidence!.provenance_depth <= 0.9);
    assert.ok(result.confidence!.rights_clarity >= 0 && result.confidence!.rights_clarity <= 1);
  });

  it('verifyPassport includes subject and signatures', () => {
    const byMaster = service.getPassportByMaster(MASTER_ID);
    const result = service.verifyPassport(byMaster!.passport.passport_id);
    assert.ok(result.subject?.master_asset_id);
    assert.ok(Array.isArray(result.signatures));
  });

  // ── revokePassport ────────────────────────────────────────────────────────

  it('revokePassport sets passport status to revoked', () => {
    const MASTER_ID_2 = 'ps-master-revoke';
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'PS Master 2', 'era-1', 'mastered', 'active_circulation',
               'fp-ps-2', ?, ?)`,
    ).run(MASTER_ID_2, PERSON_ID, now, now);

    const passport = service.issuePassport(MASTER_ID_2, ISSUER_ORG);
    service.revokePassport(passport.passport_id, 'fraud', 'arc-admin');

    const result = service.verifyPassport(passport.passport_id);
    assert.equal(result.status.state, 'revoked');
  });

  it('revokePassport throws for nonexistent passport', () => {
    assert.throws(() => service.revokePassport('no-such', 'fraud', 'actor'), /not found/i);
  });

  // ── openDispute / resolveDispute ─────────────────────────────────────────

  it('openDispute transitions passport to disputed state', () => {
    const MASTER_ID_3 = 'ps-master-dispute';
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'PS Master 3', 'era-1', 'mastered', 'active_circulation',
               'fp-ps-3', ?, ?)`,
    ).run(MASTER_ID_3, PERSON_ID, now, now);

    const passport = service.issuePassport(MASTER_ID_3, ISSUER_ORG);
    const disputeId = service.openDispute(passport.passport_id, 'claimant-1', 'authenticity');

    assert.ok(typeof disputeId === 'string' && disputeId.length > 0);

    const verify = service.verifyPassport(passport.passport_id);
    assert.equal(verify.status.state, 'disputed');
  });

  it('resolveDispute with rejected restores passport to valid', () => {
    const MASTER_ID_4 = 'ps-master-dispute-2';
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'PS Master 4', 'era-1', 'mastered', 'active_circulation',
               'fp-ps-4', ?, ?)`,
    ).run(MASTER_ID_4, PERSON_ID, now, now);

    const passport = service.issuePassport(MASTER_ID_4, ISSUER_ORG);
    const disputeId = service.openDispute(passport.passport_id, 'claimant-2', 'rights');
    service.resolveDispute(disputeId, 'rejected', 'insufficient_evidence');

    const verify = service.verifyPassport(passport.passport_id);
    assert.equal(verify.status.state, 'valid');
  });

  it('resolveDispute with resolved moves passport to revoked', () => {
    const MASTER_ID_5 = 'ps-master-dispute-3';
    db.prepare(
      `INSERT OR IGNORE INTO master_assets
         (master_id, creator_person_id, title, era_id, state, lifecycle_phase,
          fingerprint_hash, created_at, updated_at)
       VALUES (?, ?, 'PS Master 5', 'era-1', 'mastered', 'active_circulation',
               'fp-ps-5', ?, ?)`,
    ).run(MASTER_ID_5, PERSON_ID, now, now);

    const passport = service.issuePassport(MASTER_ID_5, ISSUER_ORG);
    const disputeId = service.openDispute(passport.passport_id, 'claimant-3', 'ownership');
    service.resolveDispute(disputeId, 'resolved', 'fraud_confirmed');

    const verify = service.verifyPassport(passport.passport_id);
    assert.equal(verify.status.state, 'revoked');
  });

  // ── registerSignerKey ────────────────────────────────────────────────────

  it('registerSignerKey inserts and returns a key_id', () => {
    const keyId = service.registerSignerKey('arc-test', 'test-kid-1', 'ed25519', 'dGVzdHB1YmxpY2tleQ==');
    assert.ok(typeof keyId === 'string' && keyId.length > 0);

    const row: any = db
      .prepare(`SELECT * FROM signer_keys WHERE key_id = ?`)
      .get(keyId);
    assert.equal(row.kid, 'test-kid-1');
    assert.equal(row.alg, 'ed25519');
    assert.equal(row.status, 'active');
  });
});
