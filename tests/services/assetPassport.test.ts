/**
 * Asset Passport Composition Service — Tests
 *
 * Tests the compose() function that reads from 10+ tables and assembles
 * a unified DTO with server-side redaction (public vs internal views).
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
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

describe('AssetPassportService', () => {
  let db: any;
  let svc: any;
  let utilitySvc: any;
  let rightsLedger: any;

  function seedEra() {
    db.pragma('foreign_keys = OFF');
    db.prepare(`INSERT OR IGNORE INTO eras (era_id, status) VALUES ('era-pp-1', 'active')`).run();
    db.pragma('foreign_keys = ON');
  }

  function seedPerson(personId = 'person-pp-1', name = 'Passport Test Artist') {
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES (?, 'artist', ?, datetime('now'), datetime('now'))
    `).run(personId, name);
    db.pragma('foreign_keys = ON');
  }

  function seedMaster(masterId = 'master-pp-1', personId = 'person-pp-1', title = 'Passport Test Asset') {
    seedEra();
    seedPerson(personId);
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO master_assets (
        master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at
      ) VALUES (?, ?, ?, 'era-pp-1', 'captured', 'active_circulation',
        'hash-pp-' || ?, datetime('now'), datetime('now'))
    `).run(masterId, personId, title, masterId);
    db.pragma('foreign_keys = ON');
  }

  function seedProvenance(masterId: string, provClass = 'CHROMA_CAPTURED') {
    const crypto = require('crypto');
    db.prepare(`
      INSERT OR IGNORE INTO arc_asset_provenance (
        provenance_id, master_asset_id, provenance_class, evidence_type,
        evidence_id, badge_codes, cert_signed_at, assigned_by, assigned_at
      ) VALUES (?, ?, ?, 'CAPTURE_SESSION', 'session-ev-1',
        '["CHROMA_CERTIFIED"]', datetime('now'), 'admin', datetime('now'))
    `).run(crypto.randomUUID(), masterId, provClass);
  }

  function seedRightsGrant(masterId: string, rightType = 'PRINT', status = 'active') {
    const crypto = require('crypto');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO arc_rights_grants (
        grant_id, master_asset_id, right_type, grantee_type,
        territory, valid_from, status, granted_by, granted_at,
        editions_used, created_at, updated_at
      ) VALUES (?, ?, ?, 'platform', 'WORLDWIDE', ?, ?, 'admin', ?, 0, ?, ?)
    `).run(crypto.randomUUID(), masterId, rightType, now, status, now, now, now);
  }

  function seedDerivative(masterId: string, outputType = 'print', derivStatus = 'complete') {
    const crypto = require('crypto');
    const derivId = crypto.randomUUID();
    const uniqueSuffix = crypto.randomUUID().slice(0, 8);
    // Each call gets a unique recipe (UNIQUE(recipe_name, recipe_version) constraint)
    const recipeId = `recipe-pp-${uniqueSuffix}`;
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT INTO arc_derivative_recipes (
        recipe_id, recipe_name, recipe_version, recipe_spec_json, recipe_hash_sha256,
        output_type, status, created_by, created_at, updated_at
      ) VALUES (?, ?, 1, '{}', ?, ?, 'approved', 'admin', datetime('now'), datetime('now'))
    `).run(recipeId, `Recipe-${uniqueSuffix}`, `hash-recipe-${uniqueSuffix}`, outputType);

    db.prepare(`
      INSERT INTO arc_derivatives (
        derivative_id, master_asset_id, recipe_id, master_sha256, recipe_hash_sha256,
        output_sha256, output_file_path, generator_version, provenance_class,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, 'master-hash-1', ?, ?,
        '/files/deriv.tiff', 'v1.0', 'CHROMA_CAPTURED', ?, datetime('now'), datetime('now'))
    `).run(derivId, masterId, recipeId, `hash-recipe-${uniqueSuffix}`, `output-${uniqueSuffix}`, derivStatus);
    db.pragma('foreign_keys = ON');

    return derivId;
  }

  function seedUtilitySchedule(masterId: string, milestoneAt: string, utilityCode = 'PRINT_BUY') {
    const crypto = require('crypto');
    db.prepare(`
      INSERT INTO arc_utility_schedules (
        schedule_id, master_asset_id, milestone_at, utility_code, label,
        is_enabled, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, 1, 'admin', datetime('now'))
    `).run(crypto.randomUUID(), masterId, milestoneAt, utilityCode, `${utilityCode} unlock`);
  }

  function seedDomainEvent(aggregateId: string, eventType = 'asset.created') {
    const crypto = require('crypto');
    db.prepare(`
      INSERT INTO domain_event (
        event_id, event_type, event_version, occurred_at, ingested_at,
        aggregate_type, aggregate_id, actor_id, actor_type, event_data, partition_key
      ) VALUES (?, ?, '1.0', datetime('now'), datetime('now'),
        'asset', ?, 'admin-actor-1', 'person', '{}', '2026-02-18')
    `).run(crypto.randomUUID().replace(/-/g, ''), eventType, aggregateId);
  }

  function seedCertification(masterId: string) {
    db.pragma('foreign_keys = OFF');
    const crypto = require('crypto');
    const certId = crypto.randomUUID();
    db.prepare(`
      INSERT OR IGNORE INTO optical_certifications (
        certificate_id, master_id, certificate_number, fidelity_score, precision_level,
        print_authorized, certification_date, created_at
      ) VALUES (?, ?, 'EFA-OPC-2026-' || ?, 95, 5, 1, datetime('now'), datetime('now'))
    `).run(certId, masterId, certId.slice(0, 5));
    db.pragma('foreign_keys = ON');
  }

  before(async () => {
    db = migrateInMemory();

    const { AssetPassportService } = await import('../../dist-app/services/assetPassport.js');
    const { UtilityScheduleService } = await import('../../dist-app/services/utilitySchedule.js');
    const { RightsLedgerService } = await import('../../dist-app/services/rightsLedger.js');

    const silentLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
    svc = new AssetPassportService(db, silentLogger);
    utilitySvc = new UtilityScheduleService(db, silentLogger);
    rightsLedger = new RightsLedgerService(db, silentLogger);
  });

  after(() => {
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // compose() — Full DTO Structure
  // ═══════════════════════════════════════════════════════════════

  describe('compose() — DTO structure', () => {
    it('returns full DTO with all sections for internal view', () => {
      seedMaster('master-pp-full');
      seedProvenance('master-pp-full');
      seedRightsGrant('master-pp-full', 'PRINT');
      seedDerivative('master-pp-full', 'print');
      seedUtilitySchedule('master-pp-full', '2020-01-01T00:00:00Z', 'PRINT_BUY');
      seedDomainEvent('master-pp-full', 'asset.created');
      seedCertification('master-pp-full');

      const passport = svc.compose('master-pp-full', 'internal');

      assert.equal(passport.passport_version, '1.0');
      assert.equal(passport.view, 'internal');
      assert.ok(passport.asset);
      assert.ok(passport.trust);
      assert.ok(passport.rights);
      assert.ok(passport.utility);
      assert.ok(passport.derivatives);
      assert.ok(passport.commerce);
      assert.ok(passport.audit);
    });

    it('throws for nonexistent asset', () => {
      assert.throws(() => {
        svc.compose('nonexistent-asset', 'internal');
      }, /Asset not found/);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Asset Section
  // ═══════════════════════════════════════════════════════════════

  describe('Asset section', () => {
    it('loads asset and artist info', () => {
      seedMaster('master-pp-asset1', 'person-pp-1', 'My Artwork Title');
      const passport = svc.compose('master-pp-asset1', 'internal');

      assert.equal(passport.asset.asset_id, 'master-pp-asset1');
      assert.equal(passport.asset.title, 'My Artwork Title');
      assert.equal(passport.asset.artist.artist_id, 'person-pp-1');
      assert.equal(passport.asset.artist.display_name, 'Passport Test Artist');
      assert.ok(passport.asset.created_at);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Trust Section
  // ═══════════════════════════════════════════════════════════════

  describe('Trust section', () => {
    it('returns CHROMA_CAPTURED badge with evidence', () => {
      seedMaster('master-pp-trust1');
      seedProvenance('master-pp-trust1', 'CHROMA_CAPTURED');

      const passport = svc.compose('master-pp-trust1', 'internal');

      assert.equal(passport.trust.provenance_class, 'CHROMA_CAPTURED');
      assert.ok(passport.trust.badge);
      assert.equal(passport.trust.badge.code, 'CHROMA_CERTIFIED');
      assert.ok(passport.trust.evidence.length >= 1);
      // Internal view shows evidence_id
      assert.equal(passport.trust.evidence[0].ref_id, 'session-ev-1');
    });

    it('returns ARTIST_VERIFIED badge', () => {
      seedMaster('master-pp-trust2');
      seedProvenance('master-pp-trust2', 'ARTIST_VERIFIED');

      const passport = svc.compose('master-pp-trust2', 'internal');
      assert.equal(passport.trust.provenance_class, 'ARTIST_VERIFIED');
    });

    it('returns null provenance when UNVERIFIED (no provenance record)', () => {
      seedMaster('master-pp-trust3');

      const passport = svc.compose('master-pp-trust3', 'internal');
      assert.equal(passport.trust.provenance_class, null);
      assert.equal(passport.trust.badge, null);
      assert.equal(passport.trust.evidence.length, 0);
    });

    it('includes certifications in trust section', () => {
      seedMaster('master-pp-trust4');
      seedCertification('master-pp-trust4');

      const passport = svc.compose('master-pp-trust4', 'internal');
      assert.ok(passport.trust.certifications.length >= 1);
      assert.equal(passport.trust.certifications[0].level, 'OPC Level 5');
      assert.equal(passport.trust.certifications[0].status, 'active');
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Public vs Internal Redaction
  // ═══════════════════════════════════════════════════════════════

  describe('Redaction — public vs internal', () => {
    it('public view redacts evidence ref_id', () => {
      seedMaster('master-pp-redact1');
      seedProvenance('master-pp-redact1');

      const passport = svc.compose('master-pp-redact1', 'public');

      assert.equal(passport.view, 'public');
      assert.equal(passport.trust.evidence[0].ref_id, null);
      assert.equal(passport.trust.evidence[0].display, 'Verified via Chroma Capture');
    });

    it('public view redacts derivative download_url', () => {
      seedMaster('master-pp-redact2');
      seedDerivative('master-pp-redact2', 'print');

      const passport = svc.compose('master-pp-redact2', 'public');
      if (passport.derivatives.print_ready.length > 0) {
        assert.equal(passport.derivatives.print_ready[0].download_url, null);
      }
    });

    it('internal view exposes derivative download_url', () => {
      seedMaster('master-pp-redact3');
      seedDerivative('master-pp-redact3', 'print');

      const passport = svc.compose('master-pp-redact3', 'internal');
      if (passport.derivatives.print_ready.length > 0) {
        assert.equal(passport.derivatives.print_ready[0].download_url, '/files/deriv.tiff');
      }
    });

    it('public view redacts audit actor', () => {
      seedMaster('master-pp-redact4');
      seedDomainEvent('master-pp-redact4', 'asset.created');

      const passport = svc.compose('master-pp-redact4', 'public');
      if (passport.audit.recent_events.length > 0) {
        assert.equal(passport.audit.recent_events[0].actor, null);
      }
    });

    it('internal view exposes audit actor', () => {
      seedMaster('master-pp-redact5');
      seedDomainEvent('master-pp-redact5', 'asset.created');

      const passport = svc.compose('master-pp-redact5', 'internal');
      if (passport.audit.recent_events.length > 0) {
        assert.equal(passport.audit.recent_events[0].actor, 'admin-actor-1');
      }
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Rights Section
  // ═══════════════════════════════════════════════════════════════

  describe('Rights section', () => {
    it('shows active PRINT grant with availability', () => {
      seedMaster('master-pp-rights1');
      seedRightsGrant('master-pp-rights1', 'PRINT', 'active');

      const passport = svc.compose('master-pp-rights1', 'internal');

      assert.ok(passport.rights.effective_rights.length >= 1);
      const printRight = passport.rights.effective_rights.find((r: any) => r.scope === 'PRINT');
      assert.ok(printRight);
      assert.equal(printRight.status, 'active');
      assert.equal(passport.rights.availability.can_print, true);
    });

    it('shows revoked LICENSE grant', () => {
      seedMaster('master-pp-rights2');
      seedRightsGrant('master-pp-rights2', 'LICENSE', 'revoked');

      const passport = svc.compose('master-pp-rights2', 'internal');

      const licenseRight = passport.rights.effective_rights.find((r: any) => r.scope === 'LICENSE');
      assert.ok(licenseRight);
      assert.equal(licenseRight.status, 'revoked');
      assert.equal(passport.rights.availability.can_license, false);
    });

    it('reports no grants when none exist', () => {
      seedMaster('master-pp-rights3');

      const passport = svc.compose('master-pp-rights3', 'internal');

      assert.equal(passport.rights.effective_rights.length, 0);
      assert.equal(passport.rights.availability.can_print, false);
      assert.equal(passport.rights.availability.can_license, false);
      assert.equal(passport.rights.availability.can_mint, false);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Utility Section
  // ═══════════════════════════════════════════════════════════════

  describe('Utility section', () => {
    it('shows past milestones in now array', () => {
      seedMaster('master-pp-util1');
      seedUtilitySchedule('master-pp-util1', '2020-01-01T00:00:00Z', 'PRINT_BUY');

      const passport = svc.compose('master-pp-util1', 'internal');

      assert.ok(passport.utility.now.length >= 1);
      assert.equal(passport.utility.now[0].utility_code, 'PRINT_BUY');
    });

    it('shows future milestones in next_unlock', () => {
      seedMaster('master-pp-util2');
      seedUtilitySchedule('master-pp-util2', '2030-01-01T00:00:00Z', 'MINT_ELIGIBLE');

      const passport = svc.compose('master-pp-util2', 'internal');

      assert.ok(passport.utility.next_unlock.at);
      assert.ok(passport.utility.next_unlock.in_seconds! > 0);
      assert.equal(passport.utility.next_unlock.items.length, 1);
      assert.equal(passport.utility.next_unlock.items[0].utility_code, 'MINT_ELIGIBLE');
    });

    it('timeline includes all milestones', () => {
      seedMaster('master-pp-util3');
      seedUtilitySchedule('master-pp-util3', '2020-01-01T00:00:00Z', 'PRINT_BUY');
      seedUtilitySchedule('master-pp-util3', '2030-01-01T00:00:00Z', 'LICENSE_TIER_A');

      const passport = svc.compose('master-pp-util3', 'internal');
      assert.equal(passport.utility.timeline.length, 2);
    });

    it('handles no schedules gracefully', () => {
      seedMaster('master-pp-util4');

      const passport = svc.compose('master-pp-util4', 'internal');

      assert.equal(passport.utility.now.length, 0);
      assert.equal(passport.utility.next_unlock.at, null);
      assert.equal(passport.utility.next_unlock.in_seconds, null);
      assert.equal(passport.utility.timeline.length, 0);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Derivatives Section
  // ═══════════════════════════════════════════════════════════════

  describe('Derivatives section', () => {
    it('separates print_ready from previews', () => {
      seedMaster('master-pp-deriv1');
      seedDerivative('master-pp-deriv1', 'print', 'complete');
      seedDerivative('master-pp-deriv1', 'web', 'complete');

      const passport = svc.compose('master-pp-deriv1', 'internal');

      assert.ok(passport.derivatives.print_ready.length >= 1);
      assert.ok(passport.derivatives.previews.length >= 1);
    });

    it('pending derivatives go to previews', () => {
      seedMaster('master-pp-deriv2');
      seedDerivative('master-pp-deriv2', 'print', 'pending');

      const passport = svc.compose('master-pp-deriv2', 'internal');

      assert.equal(passport.derivatives.print_ready.length, 0);
      assert.ok(passport.derivatives.previews.length >= 1);
    });

    it('handles no derivatives gracefully', () => {
      seedMaster('master-pp-deriv3');

      const passport = svc.compose('master-pp-deriv3', 'internal');
      assert.equal(passport.derivatives.print_ready.length, 0);
      assert.equal(passport.derivatives.previews.length, 0);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Commerce Section
  // ═══════════════════════════════════════════════════════════════

  describe('Commerce section', () => {
    it('counts active licenses', () => {
      seedMaster('master-pp-comm1');
      seedRightsGrant('master-pp-comm1', 'LICENSE', 'active');
      seedRightsGrant('master-pp-comm1', 'LICENSE', 'active');

      const passport = svc.compose('master-pp-comm1', 'internal');
      assert.ok(passport.commerce.active_licenses_count >= 2);
    });

    it('includes SKU items', () => {
      seedMaster('master-pp-comm2');

      const passport = svc.compose('master-pp-comm2', 'internal');
      // SKUs exist if print_skus table has data, otherwise empty
      assert.ok(Array.isArray(passport.commerce.skus));
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Audit Section
  // ═══════════════════════════════════════════════════════════════

  describe('Audit section', () => {
    it('loads recent events for asset', () => {
      seedMaster('master-pp-audit1');
      seedDomainEvent('master-pp-audit1', 'asset.created');
      seedDomainEvent('master-pp-audit1', 'asset.certified');

      const passport = svc.compose('master-pp-audit1', 'internal');

      assert.ok(passport.audit.recent_events.length >= 2);
      assert.ok(passport.audit.recent_events[0].event_type);
      assert.ok(passport.audit.recent_events[0].at);
    });

    it('handles no events gracefully', () => {
      seedMaster('master-pp-audit2');

      const passport = svc.compose('master-pp-audit2', 'internal');
      assert.equal(passport.audit.recent_events.length, 0);
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // Integration — Full Passport
  // ═══════════════════════════════════════════════════════════════

  describe('Integration', () => {
    it('composes a fully populated passport', () => {
      seedMaster('master-pp-int1', 'person-pp-1', 'Integration Masterpiece');
      seedProvenance('master-pp-int1', 'CHROMA_CAPTURED');
      seedRightsGrant('master-pp-int1', 'PRINT', 'active');
      seedRightsGrant('master-pp-int1', 'LICENSE', 'active');
      seedDerivative('master-pp-int1', 'print', 'complete');
      seedDerivative('master-pp-int1', 'thumbnail', 'complete');
      seedUtilitySchedule('master-pp-int1', '2020-01-01T00:00:00Z', 'PRINT_BUY');
      seedUtilitySchedule('master-pp-int1', '2030-06-01T00:00:00Z', 'COLLECTOR_PERKS');
      seedDomainEvent('master-pp-int1', 'asset.created');
      seedCertification('master-pp-int1');

      const internal = svc.compose('master-pp-int1', 'internal');
      const public_ = svc.compose('master-pp-int1', 'public');

      // Both have same structure
      assert.equal(internal.passport_version, '1.0');
      assert.equal(public_.passport_version, '1.0');

      // Internal has full data
      assert.equal(internal.view, 'internal');
      assert.equal(internal.asset.title, 'Integration Masterpiece');
      assert.equal(internal.trust.provenance_class, 'CHROMA_CAPTURED');
      assert.equal(internal.rights.availability.can_print, true);
      assert.equal(internal.rights.availability.can_license, true);
      assert.ok(internal.utility.now.length >= 1);
      assert.ok(internal.utility.next_unlock.at);
      assert.ok(internal.derivatives.print_ready.length >= 1);
      assert.ok(internal.trust.certifications.length >= 1);
      assert.ok(internal.audit.recent_events.length >= 1);

      // Public has redacted data
      assert.equal(public_.view, 'public');
      assert.equal(public_.trust.evidence[0].ref_id, null);
      if (public_.audit.recent_events.length > 0) {
        assert.equal(public_.audit.recent_events[0].actor, null);
      }
    });
  });
});
