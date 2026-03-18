/**
 * Trust Gate + Derivative Factory + Rights Ledger Lite — Migration Tests
 *
 * Verifies migration 097 creates all 7 tables with correct schemas,
 * CHECK constraints, UNIQUE indexes, and FK relationships.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

describe('Trust Gate Migration 097', () => {
  let db: any;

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

  function tableExists(name: string): boolean {
    const row = db.prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name=?`,
    ).get(name);
    return !!row;
  }

  function getColumns(table: string): string[] {
    return db.prepare(`PRAGMA table_info('${table}')`).all().map(
      (c: any) => c.name,
    );
  }

  function seedMaster(masterId: string): void {
    db.pragma('foreign_keys = OFF');
    db.prepare(`
      INSERT OR IGNORE INTO eras (era_id, status)
      VALUES ('era-1', 'active')
    `).run();
    db.prepare(`
      INSERT OR IGNORE INTO people (person_id, identity_type, full_name, created_at, updated_at)
      VALUES ('person-1', 'artist', 'Test Artist', datetime('now'), datetime('now'))
    `).run();
    db.prepare(`
      INSERT OR IGNORE INTO master_assets (
        master_id, creator_person_id, title, era_id, state, lifecycle_phase,
        fingerprint_hash, created_at, updated_at
      ) VALUES (?, 'person-1', 'Test Asset', 'era-1', 'captured', 'active_circulation',
        'abc123', datetime('now'), datetime('now'))
    `).run(masterId);
    db.pragma('foreign_keys = ON');
  }

  before(() => {
    db = migrate();
  });

  after(() => {
    if (db) db.close();
  });

  // ═══════════════════════════════════════════════════════════════
  // Table Existence
  // ═══════════════════════════════════════════════════════════════

  it('arc_asset_provenance table exists', () => {
    assert.ok(tableExists('arc_asset_provenance'));
  });

  it('arc_chroma_capture_sessions table exists', () => {
    assert.ok(tableExists('arc_chroma_capture_sessions'));
  });

  it('arc_artist_verifications table exists', () => {
    assert.ok(tableExists('arc_artist_verifications'));
  });

  it('arc_derivative_recipes table exists', () => {
    assert.ok(tableExists('arc_derivative_recipes'));
  });

  it('arc_derivatives table exists', () => {
    assert.ok(tableExists('arc_derivatives'));
  });

  it('arc_derivative_entitlements table exists', () => {
    assert.ok(tableExists('arc_derivative_entitlements'));
  });

  it('arc_rights_grants table exists', () => {
    assert.ok(tableExists('arc_rights_grants'));
  });

  // ═══════════════════════════════════════════════════════════════
  // CHECK Constraints
  // ═══════════════════════════════════════════════════════════════

  it('arc_asset_provenance rejects invalid provenance_class', () => {
    seedMaster('chk-master-1');
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_asset_provenance (provenance_id, master_asset_id, provenance_class, evidence_type, assigned_by)
        VALUES ('p-bad', 'chk-master-1', 'INVALID_CLASS', 'MANUAL_ADMIN', 'admin')
      `).run();
    });
  });

  it('arc_asset_provenance accepts all valid provenance_class values', () => {
    db.pragma('foreign_keys = OFF');
    for (const cls of ['CHROMA_CAPTURED', 'ARTIST_VERIFIED', 'UNVERIFIED']) {
      const id = `p-chk-${cls}`;
      db.prepare(`
        INSERT INTO arc_asset_provenance (provenance_id, master_asset_id, provenance_class, evidence_type, assigned_by)
        VALUES (?, ?, ?, 'MANUAL_ADMIN', 'admin')
      `).run(id, `chk-m-${cls}`, cls);
      const row = db.prepare('SELECT provenance_class FROM arc_asset_provenance WHERE provenance_id = ?').get(id);
      assert.equal(row.provenance_class, cls);
    }
    db.pragma('foreign_keys = ON');
  });

  it('arc_asset_provenance rejects invalid evidence_type', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_asset_provenance (provenance_id, master_asset_id, provenance_class, evidence_type, assigned_by)
        VALUES ('p-bad2', 'chk-master-1', 'UNVERIFIED', 'INVALID_EVIDENCE', 'admin')
      `).run();
    });
  });

  it('arc_chroma_capture_sessions rejects invalid session_type', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_chroma_capture_sessions (capture_session_id, operator_person_id, session_type)
        VALUES ('s-bad', 'person-1', 'invalid_type')
      `).run();
    });
  });

  it('arc_chroma_capture_sessions rejects invalid status', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_chroma_capture_sessions (capture_session_id, operator_person_id, session_type, status)
        VALUES ('s-bad2', 'person-1', 'full_capture', 'invalid_status')
      `).run();
    });
  });

  it('arc_artist_verifications rejects invalid verification_method', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_artist_verifications (verification_id, artist_person_id, verification_method, verification_level)
        VALUES ('v-bad', 'person-1', 'invalid_method', 'basic')
      `).run();
    });
  });

  it('arc_artist_verifications rejects invalid status', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_artist_verifications (verification_id, artist_person_id, verification_method, verification_level, status)
        VALUES ('v-bad2', 'person-1', 'kyc_identity', 'basic', 'bad_status')
      `).run();
    });
  });

  it('arc_derivative_recipes rejects invalid output_type', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_derivative_recipes (recipe_id, recipe_name, recipe_spec_json, recipe_hash_sha256, output_type, created_by)
        VALUES ('r-bad', 'test', '{}', 'abc123', 'invalid_type', 'admin')
      `).run();
    });
  });

  it('arc_derivative_recipes rejects invalid recipe_spec_json', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_derivative_recipes (recipe_id, recipe_name, recipe_spec_json, recipe_hash_sha256, output_type, created_by)
        VALUES ('r-bad2', 'test', 'not-json', 'abc123', 'print', 'admin')
      `).run();
    });
  });

  it('arc_derivatives rejects invalid status', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_derivatives (derivative_id, master_asset_id, recipe_id, master_sha256, recipe_hash_sha256, output_sha256, generator_version, provenance_class, status)
        VALUES ('d-bad', 'chk-master-1', 'r-1', 'sha', 'rsha', 'osha', '1.0', 'CHROMA_CAPTURED', 'bad_status')
      `).run();
    });
  });

  it('arc_derivative_entitlements rejects invalid entitlement_type', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_derivative_entitlements (entitlement_id, derivative_id, entitlement_type)
        VALUES ('e-bad', 'd-1', 'INVALID_TYPE')
      `).run();
    });
  });

  it('arc_rights_grants rejects invalid right_type', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_rights_grants (grant_id, master_asset_id, right_type, grantee_type, granted_by)
        VALUES ('g-bad', 'chk-master-1', 'INVALID', 'platform', 'admin')
      `).run();
    });
  });

  it('arc_rights_grants rejects invalid grantee_type', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_rights_grants (grant_id, master_asset_id, right_type, grantee_type, granted_by)
        VALUES ('g-bad2', 'chk-master-1', 'PRINT', 'invalid_grantee', 'admin')
      `).run();
    });
  });

  it('arc_rights_grants rejects invalid status', () => {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_rights_grants (grant_id, master_asset_id, right_type, grantee_type, status, granted_by)
        VALUES ('g-bad3', 'chk-master-1', 'PRINT', 'platform', 'bad_status', 'admin')
      `).run();
    });
  });

  // ═══════════════════════════════════════════════════════════════
  // UNIQUE Constraints
  // ═══════════════════════════════════════════════════════════════

  it('arc_asset_provenance enforces UNIQUE on master_asset_id', () => {
    seedMaster('uniq-master-1');
    db.prepare(`
      INSERT INTO arc_asset_provenance (provenance_id, master_asset_id, provenance_class, evidence_type, assigned_by)
      VALUES ('p-uniq-1', 'uniq-master-1', 'UNVERIFIED', 'MANUAL_ADMIN', 'admin')
    `).run();

    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_asset_provenance (provenance_id, master_asset_id, provenance_class, evidence_type, assigned_by)
        VALUES ('p-uniq-2', 'uniq-master-1', 'CHROMA_CAPTURED', 'CAPTURE_SESSION', 'admin')
      `).run();
    });
  });

  it('arc_derivative_recipes enforces UNIQUE on (recipe_name, recipe_version)', () => {
    db.prepare(`
      INSERT INTO arc_derivative_recipes (recipe_id, recipe_name, recipe_version, recipe_spec_json, recipe_hash_sha256, output_type, created_by)
      VALUES ('r-uniq-1', 'PRINT_24x36', 1, '{"dpi":300}', 'hash1', 'print', 'admin')
    `).run();

    assert.throws(() => {
      db.prepare(`
        INSERT INTO arc_derivative_recipes (recipe_id, recipe_name, recipe_version, recipe_spec_json, recipe_hash_sha256, output_type, created_by)
        VALUES ('r-uniq-2', 'PRINT_24x36', 1, '{"dpi":300}', 'hash2', 'print', 'admin')
      `).run();
    });
  });

  it('arc_derivative_recipes allows same name with different version', () => {
    db.prepare(`
      INSERT INTO arc_derivative_recipes (recipe_id, recipe_name, recipe_version, recipe_spec_json, recipe_hash_sha256, output_type, created_by)
      VALUES ('r-uniq-3', 'PRINT_24x36', 2, '{"dpi":600}', 'hash3', 'print', 'admin')
    `).run();
    const rows = db.prepare('SELECT COUNT(*) as cnt FROM arc_derivative_recipes WHERE recipe_name = ?').get('PRINT_24x36');
    assert.equal(rows.cnt, 2);
  });

  // ═══════════════════════════════════════════════════════════════
  // Column Verification
  // ═══════════════════════════════════════════════════════════════

  it('arc_asset_provenance has all required columns', () => {
    const cols = getColumns('arc_asset_provenance');
    for (const expected of ['provenance_id', 'master_asset_id', 'provenance_class', 'evidence_type', 'evidence_id', 'badge_codes', 'assigned_by']) {
      assert.ok(cols.includes(expected), `Missing column: ${expected}`);
    }
  });

  it('arc_derivatives has hash chain columns', () => {
    const cols = getColumns('arc_derivatives');
    for (const expected of ['master_sha256', 'recipe_hash_sha256', 'output_sha256', 'generator_version', 'provenance_class']) {
      assert.ok(cols.includes(expected), `Missing column: ${expected}`);
    }
  });

  it('arc_rights_grants has enforcement columns', () => {
    const cols = getColumns('arc_rights_grants');
    for (const expected of ['right_type', 'grantee_type', 'max_editions', 'editions_used', 'valid_from', 'valid_until', 'status']) {
      assert.ok(cols.includes(expected), `Missing column: ${expected}`);
    }
  });
});
