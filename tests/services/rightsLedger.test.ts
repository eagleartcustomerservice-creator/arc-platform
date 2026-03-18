/**
 * Rights Ledger Lite Service — Unit Tests
 *
 * Tests for:
 *   createGrant — validation, duplicate prevention
 *   getGrants — filtering
 *   checkRight — enforcement logic (active/expired/revoked/exhausted/perpetual)
 *   incrementEditionCount — auto-exhaust
 *   revokeGrant — revocation
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

describe('Rights Ledger Service', () => {
  let db: any;
  let RightsLedgerService: any;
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

  function seedMaster(masterId: string) {
    db.pragma('foreign_keys = OFF');
    db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES ('era-1', 'active')`).run();
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES ('person-1', 'artist', 'Test Artist', datetime('now'), datetime('now'))
    `).run();
    db.prepare(`
      INSERT OR IGNORE INTO master_assets (
        master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at
      ) VALUES (?, 'person-1', 'Test Asset', 'era-1', 'captured', 'active_circulation',
        'hash-' || ?, datetime('now'), datetime('now'))
    `).run(masterId, masterId);
    db.pragma('foreign_keys = ON');
  }

  before(async () => {
    db = migrate();
    const mod = await import('../../dist-app/services/rightsLedger.js');
    RightsLedgerService = mod.RightsLedgerService;
    svc = new RightsLedgerService(db);
  });

  after(() => {
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // createGrant()
  // ═══════════════════════════════════════════════════════════════

  describe('createGrant()', () => {
    it('creates a PRINT grant', () => {
      seedMaster('grant-1');
      const grant = svc.createGrant({
        master_asset_id: 'grant-1',
        right_type: 'PRINT',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      assert.ok(grant.grant_id);
      assert.equal(grant.master_asset_id, 'grant-1');
      assert.equal(grant.right_type, 'PRINT');
      assert.equal(grant.grantee_type, 'platform');
      assert.equal(grant.status, 'active');
      assert.equal(grant.territory, 'WORLDWIDE');
      assert.equal(grant.editions_used, 0);
    });

    it('creates a LICENSE grant with max_editions', () => {
      seedMaster('grant-2');
      const grant = svc.createGrant({
        master_asset_id: 'grant-2',
        right_type: 'LICENSE',
        grantee_type: 'person',
        grantee_id: 'person-123',
        max_editions: 100,
        granted_by: 'admin',
      });
      assert.equal(grant.right_type, 'LICENSE');
      assert.equal(grant.max_editions, 100);
      assert.equal(grant.grantee_id, 'person-123');
    });

    it('creates a MINT grant with valid_until', () => {
      seedMaster('grant-3');
      const futureDate = new Date(Date.now() + 86400000 * 365).toISOString();
      const grant = svc.createGrant({
        master_asset_id: 'grant-3',
        right_type: 'MINT',
        grantee_type: 'institution',
        valid_until: futureDate,
        granted_by: 'admin',
      });
      assert.equal(grant.right_type, 'MINT');
      assert.ok(grant.valid_until);
    });

    it('throws when master asset does not exist', () => {
      assert.throws(() => {
        svc.createGrant({
          master_asset_id: 'nonexistent',
          right_type: 'PRINT',
          grantee_type: 'platform',
          granted_by: 'admin',
        });
      }, /not found/i);
    });

    it('prevents duplicate active grants of same type', () => {
      seedMaster('grant-dup');
      svc.createGrant({
        master_asset_id: 'grant-dup',
        right_type: 'PRINT',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      assert.throws(() => {
        svc.createGrant({
          master_asset_id: 'grant-dup',
          right_type: 'PRINT',
          grantee_type: 'platform',
          granted_by: 'admin',
        });
      }, /already exists/i);
    });

    it('allows different right types for same asset', () => {
      seedMaster('grant-multi');
      svc.createGrant({
        master_asset_id: 'grant-multi',
        right_type: 'PRINT',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      const license = svc.createGrant({
        master_asset_id: 'grant-multi',
        right_type: 'LICENSE',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      assert.equal(license.right_type, 'LICENSE');
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // getGrants()
  // ═══════════════════════════════════════════════════════════════

  describe('getGrants()', () => {
    it('returns all grants for an asset', () => {
      const grants = svc.getGrants('grant-multi');
      assert.ok(grants.length >= 2);
    });

    it('filters by right_type', () => {
      const grants = svc.getGrants('grant-multi', { right_type: 'PRINT' });
      assert.ok(grants.every((g: any) => g.right_type === 'PRINT'));
    });

    it('filters by status', () => {
      const grants = svc.getGrants('grant-multi', { status: 'active' });
      assert.ok(grants.every((g: any) => g.status === 'active'));
    });

    it('returns empty array for unknown asset', () => {
      const grants = svc.getGrants('nonexistent');
      assert.equal(grants.length, 0);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // checkRight()
  // ═══════════════════════════════════════════════════════════════

  describe('checkRight()', () => {
    it('grants active right', () => {
      seedMaster('check-1');
      svc.createGrant({
        master_asset_id: 'check-1',
        right_type: 'PRINT',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      const result = svc.checkRight('check-1', 'PRINT');
      assert.equal(result.granted, true);
      assert.ok(result.grant_id);
    });

    it('denies when no grant exists', () => {
      seedMaster('check-none');
      const result = svc.checkRight('check-none', 'PRINT');
      assert.equal(result.granted, false);
    });

    it('denies when grant is revoked', () => {
      seedMaster('check-revoked');
      const grant = svc.createGrant({
        master_asset_id: 'check-revoked',
        right_type: 'PRINT',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      svc.revokeGrant(grant.grant_id, 'Testing', 'admin');
      const result = svc.checkRight('check-revoked', 'PRINT');
      assert.equal(result.granted, false);
    });

    it('denies when grant is exhausted', () => {
      seedMaster('check-exhausted');
      const grant = svc.createGrant({
        master_asset_id: 'check-exhausted',
        right_type: 'PRINT',
        grantee_type: 'platform',
        max_editions: 1,
        granted_by: 'admin',
      });
      svc.incrementEditionCount(grant.grant_id);
      const result = svc.checkRight('check-exhausted', 'PRINT');
      assert.equal(result.granted, false);
    });

    it('denies when valid_until has passed', () => {
      seedMaster('check-expired');
      db.pragma('foreign_keys = OFF');
      // Create an expired grant directly
      const crypto = require('crypto');
      const pastDate = new Date(Date.now() - 86400000).toISOString();
      db.prepare(`
        INSERT INTO arc_rights_grants (
          grant_id, master_asset_id, right_type, grantee_type,
          valid_from, valid_until, granted_by, granted_at, created_at, updated_at
        ) VALUES (?, 'check-expired', 'PRINT', 'platform',
          ?, ?, 'admin', ?, ?, ?)
      `).run(
        crypto.randomUUID(),
        new Date(Date.now() - 86400000 * 2).toISOString(),
        pastDate,
        pastDate,
        pastDate,
        pastDate,
      );
      db.pragma('foreign_keys = ON');

      const result = svc.checkRight('check-expired', 'PRINT');
      assert.equal(result.granted, false);
    });

    it('grants perpetual rights (null valid_until)', () => {
      seedMaster('check-perpetual');
      svc.createGrant({
        master_asset_id: 'check-perpetual',
        right_type: 'LICENSE',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      const result = svc.checkRight('check-perpetual', 'LICENSE');
      assert.equal(result.granted, true);
    });

    it('checks grantee_type when specified', () => {
      seedMaster('check-grantee');
      svc.createGrant({
        master_asset_id: 'check-grantee',
        right_type: 'PRINT',
        grantee_type: 'person',
        grantee_id: 'person-1',
        granted_by: 'admin',
      });
      // Should find when searching for 'person'
      const result1 = svc.checkRight('check-grantee', 'PRINT', 'person');
      assert.equal(result1.granted, true);
      // Should not find when searching for 'institution'
      const result2 = svc.checkRight('check-grantee', 'PRINT', 'institution');
      assert.equal(result2.granted, false);
    });

    it('checks wrong right_type', () => {
      const result = svc.checkRight('check-1', 'MINT');
      assert.equal(result.granted, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // incrementEditionCount()
  // ═══════════════════════════════════════════════════════════════

  describe('incrementEditionCount()', () => {
    it('increments edition count', () => {
      seedMaster('inc-1');
      const grant = svc.createGrant({
        master_asset_id: 'inc-1',
        right_type: 'PRINT',
        grantee_type: 'platform',
        max_editions: 10,
        granted_by: 'admin',
      });
      const updated = svc.incrementEditionCount(grant.grant_id);
      assert.equal(updated.editions_used, 1);
      assert.equal(updated.status, 'active');
    });

    it('auto-exhausts when reaching max_editions', () => {
      seedMaster('inc-exhaust');
      const grant = svc.createGrant({
        master_asset_id: 'inc-exhaust',
        right_type: 'PRINT',
        grantee_type: 'platform',
        max_editions: 2,
        granted_by: 'admin',
      });
      svc.incrementEditionCount(grant.grant_id);
      const exhausted = svc.incrementEditionCount(grant.grant_id);
      assert.equal(exhausted.editions_used, 2);
      assert.equal(exhausted.status, 'exhausted');
    });

    it('throws when grant not found', () => {
      assert.throws(() => {
        svc.incrementEditionCount('nonexistent');
      }, /not found/i);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // revokeGrant()
  // ═══════════════════════════════════════════════════════════════

  describe('revokeGrant()', () => {
    it('revokes an active grant', () => {
      seedMaster('revoke-1');
      const grant = svc.createGrant({
        master_asset_id: 'revoke-1',
        right_type: 'PRINT',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      const revoked = svc.revokeGrant(grant.grant_id, 'Policy violation', 'admin');
      assert.equal(revoked.status, 'revoked');
      assert.ok(revoked.revoked_at);
      assert.equal(revoked.revocation_reason, 'Policy violation');
    });

    it('throws when already revoked', () => {
      seedMaster('revoke-dup');
      const grant = svc.createGrant({
        master_asset_id: 'revoke-dup',
        right_type: 'PRINT',
        grantee_type: 'platform',
        granted_by: 'admin',
      });
      svc.revokeGrant(grant.grant_id, 'First revoke', 'admin');
      assert.throws(() => {
        svc.revokeGrant(grant.grant_id, 'Second revoke', 'admin');
      }, /already revoked/i);
    });

    it('throws when grant not found', () => {
      assert.throws(() => {
        svc.revokeGrant('nonexistent', 'reason', 'admin');
      }, /not found/i);
    });
  });
});
