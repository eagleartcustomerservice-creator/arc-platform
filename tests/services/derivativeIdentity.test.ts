import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'crypto';
import { migrate } from '../../dist-app/db/migrate.js';
import { DerivativeIdentityService } from '../../dist-app/services/derivativeIdentity.js';

describe('DerivativeIdentityService', () => {
  let db: any;
  let service: DerivativeIdentityService;
  const log = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };

  before(() => {
    db = migrate();
    service = new DerivativeIdentityService(db, log);
  });

  after(() => {
    db?.close();
  });

  beforeEach(() => {
    db.pragma('foreign_keys = OFF');
    db.prepare('DELETE FROM asset_derivatives').run();
    db.prepare('DELETE FROM derivative_global_config').run();

    // Seed defaults
    db.prepare(`
      INSERT OR IGNORE INTO derivative_global_config (config_key, config_value, description) VALUES
        ('renderer_commit', 'abc123', 'Current renderer commit'),
        ('default_policy_hash', 'policy-v1', 'Default policy hash')
    `).run();
  });

  // ── computeIdentityHash ───────────────────────────────────────────────

  describe('computeIdentityHash', () => {
    it('produces a deterministic hash for the same inputs', () => {
      const input = {
        master_sha256: 'sha256-master-1',
        spec_key: 'thumb_512',
        spec_version: 1,
        renderer_version: 'sharp-v1',
        watermark_template_hash: null,
        policy_hash: null,
      };

      const h1 = service.computeIdentityHash(input);
      const h2 = service.computeIdentityHash(input);
      assert.equal(h1, h2);
      assert.equal(h1.length, 64); // SHA-256 hex
    });

    it('produces different hashes for different spec versions', () => {
      const base = {
        master_sha256: 'sha256-master-1',
        spec_key: 'thumb_512',
        renderer_version: 'sharp-v1',
        watermark_template_hash: null,
        policy_hash: null,
      };

      const h1 = service.computeIdentityHash({ ...base, spec_version: 1 });
      const h2 = service.computeIdentityHash({ ...base, spec_version: 2 });
      assert.notEqual(h1, h2);
    });

    it('produces different hashes for different renderer versions', () => {
      const base = {
        master_sha256: 'sha256-master-1',
        spec_key: 'thumb_512',
        spec_version: 1,
        watermark_template_hash: null,
        policy_hash: null,
      };

      const h1 = service.computeIdentityHash({ ...base, renderer_version: 'sharp-v1' });
      const h2 = service.computeIdentityHash({ ...base, renderer_version: 'sharp-v2' });
      assert.notEqual(h1, h2);
    });

    it('produces different hashes for different watermark hashes', () => {
      const base = {
        master_sha256: 'sha256-master-1',
        spec_key: 'thumb_512',
        spec_version: 1,
        renderer_version: 'sharp-v1',
        policy_hash: null,
      };

      const h1 = service.computeIdentityHash({ ...base, watermark_template_hash: null });
      const h2 = service.computeIdentityHash({ ...base, watermark_template_hash: 'wm-hash-1' });
      assert.notEqual(h1, h2);
    });

    it('produces different hashes for different policy hashes', () => {
      const base = {
        master_sha256: 'sha256-master-1',
        spec_key: 'thumb_512',
        spec_version: 1,
        renderer_version: 'sharp-v1',
        watermark_template_hash: null,
      };

      const h1 = service.computeIdentityHash({ ...base, policy_hash: null });
      const h2 = service.computeIdentityHash({ ...base, policy_hash: 'policy-v2' });
      assert.notEqual(h1, h2);
    });
  });

  // ── buildVersionedObjectKey ───────────────────────────────────────────

  describe('buildVersionedObjectKey', () => {
    it('builds correct path with identity prefix', () => {
      const hash = 'abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890';
      const key = service.buildVersionedObjectKey(hash, 'thumb_512', 'jpeg');
      assert.equal(key, 'derivatives/v2/abcdef123456/thumb_512.jpg');
    });

    it('uses png extension for png format', () => {
      const hash = 'abcdef1234567890';
      const key = service.buildVersionedObjectKey(hash, 'card_1200', 'png');
      assert.equal(key, 'derivatives/v2/abcdef123456/card_1200.png');
    });

    it('uses webp extension for webp format', () => {
      const hash = 'abcdef1234567890';
      const key = service.buildVersionedObjectKey(hash, 'hero_2400', 'webp');
      assert.equal(key, 'derivatives/v2/abcdef123456/hero_2400.webp');
    });
  });

  // ── getRendererCommit / getDefaultPolicyHash ──────────────────────────

  describe('global config accessors', () => {
    it('reads renderer_commit from config', () => {
      assert.equal(service.getRendererCommit(), 'abc123');
    });

    it('reads default_policy_hash from config', () => {
      assert.equal(service.getDefaultPolicyHash(), 'policy-v1');
    });

    it('returns empty string when config is missing', () => {
      db.prepare('DELETE FROM derivative_global_config').run();
      assert.equal(service.getRendererCommit(), '');
      assert.equal(service.getDefaultPolicyHash(), '');
    });
  });

  // ── stampIdentity ─────────────────────────────────────────────────────

  describe('stampIdentity', () => {
    it('writes identity fields to a derivative row', () => {
      const derivId = randomUUID();
      const masterId = randomUUID();

      db.prepare(`
        INSERT INTO asset_derivatives (derivative_id, master_id, spec_key, spec_version, status, renderer_version)
        VALUES (?, ?, 'thumb_512', 1, 'ready', 'sharp-v1')
      `).run(derivId, masterId);

      const input = {
        master_sha256: 'sha256-test',
        spec_key: 'thumb_512',
        spec_version: 1,
        renderer_version: 'abc123',
        watermark_template_hash: null,
        policy_hash: 'policy-v1',
      };

      service.stampIdentity(derivId, input, 'derivatives/v2/abc123/thumb_512.jpg');

      const row = db.prepare('SELECT * FROM asset_derivatives WHERE derivative_id = ?').get(derivId) as any;
      assert.ok(row.derivative_identity_hash);
      assert.equal(row.renderer_commit, 'abc123');
      assert.equal(row.policy_hash, 'policy-v1');
      assert.equal(row.versioned_object_key, 'derivatives/v2/abc123/thumb_512.jpg');
    });
  });

  // ── flipPointer ───────────────────────────────────────────────────────

  describe('flipPointer', () => {
    it('deactivates old derivative and activates new one', () => {
      const masterId = randomUUID();
      const oldId = randomUUID();
      const newId = randomUUID();

      db.prepare(`
        INSERT INTO asset_derivatives (derivative_id, master_id, spec_key, spec_version, status, renderer_version, is_active)
        VALUES (?, ?, 'thumb_512', 1, 'ready', 'sharp-v1', 1)
      `).run(oldId, masterId);

      // Temporarily disable the unique index check for testing by making the old one inactive first,
      // then creating new, then flipping
      db.prepare(`UPDATE asset_derivatives SET is_active = 0 WHERE derivative_id = ?`).run(oldId);

      db.prepare(`
        INSERT INTO asset_derivatives (derivative_id, master_id, spec_key, spec_version, status, renderer_version, is_active)
        VALUES (?, ?, 'thumb_512', 2, 'ready', 'sharp-v2', 0)
      `).run(newId, masterId);

      // Re-activate old for the flip test
      db.prepare(`UPDATE asset_derivatives SET is_active = 1 WHERE derivative_id = ?`).run(oldId);

      service.flipPointer(oldId, newId);

      const oldRow = db.prepare('SELECT is_active FROM asset_derivatives WHERE derivative_id = ?').get(oldId) as any;
      const newRow = db.prepare('SELECT is_active, supersedes_derivative_id FROM asset_derivatives WHERE derivative_id = ?').get(newId) as any;

      assert.equal(oldRow.is_active, 0);
      assert.equal(newRow.is_active, 1);
      assert.equal(newRow.supersedes_derivative_id, oldId);
    });
  });

  // ── checkStale ────────────────────────────────────────────────────────

  describe('checkStale', () => {
    it('returns not stale when identity matches', () => {
      const derivId = randomUUID();
      const masterId = randomUUID();

      const input = {
        master_sha256: 'sha256-test',
        spec_key: 'thumb_512',
        spec_version: 1,
        renderer_version: 'abc123',
        watermark_template_hash: null,
        policy_hash: 'policy-v1',
      };
      const identityHash = service.computeIdentityHash(input);

      db.prepare(`
        INSERT INTO asset_derivatives (
          derivative_id, master_id, spec_key, spec_version, status, renderer_version,
          source_sha256, derivative_identity_hash, watermark_template_hash, policy_hash
        ) VALUES (?, ?, 'thumb_512', 1, 'ready', 'abc123', 'sha256-test', ?, NULL, 'policy-v1')
      `).run(derivId, masterId, identityHash);

      const result = service.checkStale(derivId);
      assert.equal(result.stale, false);
    });

    it('detects staleness when renderer changes', () => {
      const derivId = randomUUID();
      const masterId = randomUUID();

      db.prepare(`
        INSERT INTO asset_derivatives (
          derivative_id, master_id, spec_key, spec_version, status, renderer_version,
          source_sha256, derivative_identity_hash, policy_hash
        ) VALUES (?, ?, 'thumb_512', 1, 'ready', 'old-commit', 'sha256-test', 'old-hash', 'policy-v1')
      `).run(derivId, masterId);

      const result = service.checkStale(derivId);
      assert.equal(result.stale, true);
      assert.ok(result.reasons.includes('renderer_upgraded'));
    });

    it('returns not_found reason for missing derivative', () => {
      const result = service.checkStale(randomUUID());
      assert.equal(result.stale, false);
      assert.deepEqual(result.reasons, ['not_found']);
    });
  });

  // ── findStaleDerivatives ──────────────────────────────────────────────

  describe('findStaleDerivatives', () => {
    it('finds stale derivatives filtered by spec_key', () => {
      const masterId = randomUUID();

      // Create a derivative with old renderer version
      db.prepare(`
        INSERT INTO asset_derivatives (
          derivative_id, master_id, spec_key, spec_version, status, renderer_version,
          source_sha256, derivative_identity_hash, is_active
        ) VALUES (?, ?, 'thumb_512', 1, 'ready', 'old-commit', 'sha256-1', 'old', 1)
      `).run(randomUUID(), masterId);

      const stale = service.findStaleDerivatives({ specKey: 'thumb_512' });
      assert.ok(stale.length >= 1);
      assert.equal(stale[0].spec_key, 'thumb_512');
    });

    it('returns empty array when no derivatives are stale', () => {
      // No derivatives at all
      db.prepare('DELETE FROM asset_derivatives').run();
      const stale = service.findStaleDerivatives({});
      assert.equal(stale.length, 0);
    });
  });
});
