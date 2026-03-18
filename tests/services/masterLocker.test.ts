/**
 * Tests for MasterLockerService
 *
 * Covers:
 * - Lock a master asset (creates version record, updates master)
 * - Increment version on re-lock
 * - Reject duplicate hash re-lock
 * - Reject locking non-existent master
 * - Get lock status
 * - List versions
 * - Version naming convention (v001, v002, ...)
 * - Canonical filename generation
 * - Derivative filename generation
 */

import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import Database from 'better-sqlite3';
import { randomUUID } from 'crypto';

import {
  MasterLockerService,
  buildCanonicalMasterFilename,
  buildDerivativeFilename,
  computePolicyHash,
} from '../../dist-app/services/masterLocker.js';

// ── In-Memory SQLite Setup ────────────────────────────────────────────────

function buildTestDb(): any {
  const db = new (Database as any)(':memory:');
  db.pragma('foreign_keys = ON');

  // Minimal master_assets table with the lock columns from migration 084
  db.exec(`
    CREATE TABLE IF NOT EXISTS master_assets (
      master_id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'Test',
      creator_person_id TEXT NOT NULL DEFAULT 'person-1',
      era_id TEXT NOT NULL DEFAULT 'era1',
      state TEXT NOT NULL DEFAULT 'mastered',
      lifecycle_phase TEXT NOT NULL DEFAULT 'active_circulation',
      fingerprint_hash TEXT NOT NULL DEFAULT 'abc123',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      is_locked INTEGER NOT NULL DEFAULT 0,
      locked_at TEXT,
      locked_by TEXT,
      lock_reason TEXT,
      current_master_version TEXT,
      policy_snapshot_hash TEXT,
      icc_profile_name TEXT,
      pixel_width INTEGER,
      pixel_height INTEGER,
      bit_depth INTEGER,
      file_format TEXT,
      spec_validation_status TEXT,
      spec_validated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS master_asset_versions (
      version_id TEXT PRIMARY KEY,
      master_id TEXT NOT NULL,
      version_number TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      icc_profile_name TEXT NOT NULL,
      icc_profile_hash TEXT,
      pixel_width INTEGER NOT NULL,
      pixel_height INTEGER NOT NULL,
      bit_depth INTEGER NOT NULL,
      file_size_bytes INTEGER,
      file_path TEXT NOT NULL,
      policy_snapshot_hash TEXT NOT NULL,
      policy_id TEXT NOT NULL DEFAULT 'print_policy_v1',
      operator_id TEXT NOT NULL,
      locked_at TEXT NOT NULL DEFAULT (datetime('now')),
      notes TEXT,
      UNIQUE(master_id, version_number),
      FOREIGN KEY(master_id) REFERENCES master_assets(master_id) ON DELETE CASCADE
    );
  `);

  return db;
}

function insertTestMaster(db: any, masterId: string): void {
  db.prepare(
    `INSERT INTO master_assets (master_id, title, creator_person_id, era_id, state, lifecycle_phase, fingerprint_hash, created_at, updated_at)
     VALUES (?, 'Test Artwork', 'person-1', 'era1', 'mastered', 'active_circulation', 'fp-hash', datetime('now'), datetime('now'))`,
  ).run(masterId);
}

// ── Test file helper ──────────────────────────────────────────────────────

let testDir: string;

function createTestFile(content = 'test-tiff-content'): string {
  const filePath = join(testDir, `test-${randomUUID()}.tif`);
  writeFileSync(filePath, content);
  return filePath;
}

before(() => {
  testDir = join(tmpdir(), `arc-test-${Date.now()}`);
  mkdirSync(testDir, { recursive: true });
});

after(() => {
  try { rmSync(testDir, { recursive: true }); } catch { /* ignore */ }
});

// ── MasterLockerService Tests ─────────────────────────────────────────────

describe('MasterLockerService', () => {
  test('lock a new master: creates v001 version', async () => {
    const db = buildTestDb();
    const masterId = randomUUID();
    insertTestMaster(db, masterId);
    const filePath = createTestFile('tiff-content-v1');
    const locker = new MasterLockerService(db);

    const result = await locker.lockMaster({
      master_id: masterId,
      operator_id: 'person-1',
      file_path: filePath,
      icc_profile_name: 'Adobe RGB (1998)',
      pixel_width: 6000,
      pixel_height: 4000,
      bit_depth: 16,
    });

    assert.equal(result.success, true);
    assert.equal(result.version.version_number, 'v001');
    assert.equal(result.version.icc_profile_name, 'Adobe RGB (1998)');
    assert.equal(result.was_already_locked, false);
    assert.ok(result.canonical_filename.includes('v001'));
    assert.ok(result.canonical_filename.includes('LOCKED_ADOBE1998_16B'));

    // Verify master updated
    const master = db.prepare('SELECT * FROM master_assets WHERE master_id = ?').get(masterId);
    assert.equal(master.is_locked, 1);
    assert.equal(master.current_master_version, 'v001');
    assert.equal(master.icc_profile_name, 'Adobe RGB (1998)');
    assert.equal(master.pixel_width, 6000);
    assert.equal(master.pixel_height, 4000);
    assert.equal(master.bit_depth, 16);
    assert.ok(master.locked_at);
    assert.equal(master.locked_by, 'person-1');
  });

  test('re-lock increments version to v002', async () => {
    const db = buildTestDb();
    const masterId = randomUUID();
    insertTestMaster(db, masterId);
    const locker = new MasterLockerService(db);

    // First lock
    await locker.lockMaster({
      master_id: masterId,
      operator_id: 'person-1',
      file_path: createTestFile('content-v1'),
      icc_profile_name: 'Adobe RGB (1998)',
      pixel_width: 6000,
      pixel_height: 4000,
      bit_depth: 16,
    });

    // Second lock with different content
    const result = await locker.lockMaster({
      master_id: masterId,
      operator_id: 'person-1',
      file_path: createTestFile('content-v2-different'),
      icc_profile_name: 'Adobe RGB (1998)',
      pixel_width: 6000,
      pixel_height: 4000,
      bit_depth: 16,
    });

    assert.equal(result.version.version_number, 'v002');
    assert.equal(result.was_already_locked, true);

    const status = locker.getLockStatus(masterId);
    assert.equal(status.version_count, 2);
    assert.equal(status.current_version, 'v002');
  });

  test('reject duplicate hash re-lock (same content)', async () => {
    const db = buildTestDb();
    const masterId = randomUUID();
    insertTestMaster(db, masterId);
    const locker = new MasterLockerService(db);
    const filePath = createTestFile('identical-content');

    await locker.lockMaster({
      master_id: masterId,
      operator_id: 'person-1',
      file_path: filePath,
      icc_profile_name: 'Adobe RGB (1998)',
      pixel_width: 6000,
      pixel_height: 4000,
      bit_depth: 16,
    });

    // Same file → same hash → should throw
    await assert.rejects(
      () => locker.lockMaster({
        master_id: masterId,
        operator_id: 'person-1',
        file_path: filePath,
        icc_profile_name: 'Adobe RGB (1998)',
        pixel_width: 6000,
        pixel_height: 4000,
        bit_depth: 16,
      }),
      { message: /identical content/ },
    );
  });

  test('reject locking non-existent master', async () => {
    const db = buildTestDb();
    const locker = new MasterLockerService(db);

    await assert.rejects(
      () => locker.lockMaster({
        master_id: 'non-existent-master',
        operator_id: 'person-1',
        file_path: createTestFile(),
        icc_profile_name: 'Adobe RGB (1998)',
        pixel_width: 6000,
        pixel_height: 4000,
        bit_depth: 16,
      }),
      { message: /not found/ },
    );
  });

  test('getLockStatus: unlocked master', () => {
    const db = buildTestDb();
    const masterId = randomUUID();
    insertTestMaster(db, masterId);
    const locker = new MasterLockerService(db);

    const status = locker.getLockStatus(masterId);
    assert.equal(status.is_locked, false);
    assert.equal(status.version_count, 0);
    assert.equal(status.current_version, undefined);
  });

  test('getLockStatus: locked master with version', async () => {
    const db = buildTestDb();
    const masterId = randomUUID();
    insertTestMaster(db, masterId);
    const locker = new MasterLockerService(db);

    await locker.lockMaster({
      master_id: masterId,
      operator_id: 'person-1',
      file_path: createTestFile('unique-v1'),
      icc_profile_name: 'Adobe RGB (1998)',
      pixel_width: 6000,
      pixel_height: 4000,
      bit_depth: 16,
    });

    const status = locker.getLockStatus(masterId);
    assert.equal(status.is_locked, true);
    assert.equal(status.version_count, 1);
    assert.equal(status.current_version, 'v001');
    assert.ok(status.latest_version);
    assert.equal(status.latest_version!.icc_profile_name, 'Adobe RGB (1998)');
  });

  test('listVersions returns all versions in order', async () => {
    const db = buildTestDb();
    const masterId = randomUUID();
    insertTestMaster(db, masterId);
    const locker = new MasterLockerService(db);

    await locker.lockMaster({ master_id: masterId, operator_id: 'p1', file_path: createTestFile('A'), icc_profile_name: 'Adobe RGB (1998)', pixel_width: 6000, pixel_height: 4000, bit_depth: 16 });
    await locker.lockMaster({ master_id: masterId, operator_id: 'p1', file_path: createTestFile('B'), icc_profile_name: 'Adobe RGB (1998)', pixel_width: 6000, pixel_height: 4000, bit_depth: 16 });
    await locker.lockMaster({ master_id: masterId, operator_id: 'p1', file_path: createTestFile('C'), icc_profile_name: 'Adobe RGB (1998)', pixel_width: 6000, pixel_height: 4000, bit_depth: 16 });

    const versions = locker.listVersions(masterId);
    assert.equal(versions.length, 3);
    assert.equal(versions[0].version_number, 'v001');
    assert.equal(versions[1].version_number, 'v002');
    assert.equal(versions[2].version_number, 'v003');
  });

  test('getVersion returns specific version', async () => {
    const db = buildTestDb();
    const masterId = randomUUID();
    insertTestMaster(db, masterId);
    const locker = new MasterLockerService(db);

    await locker.lockMaster({ master_id: masterId, operator_id: 'p1', file_path: createTestFile('v1-content'), icc_profile_name: 'Adobe RGB (1998)', pixel_width: 5000, pixel_height: 3333, bit_depth: 16 });
    await locker.lockMaster({ master_id: masterId, operator_id: 'p1', file_path: createTestFile('v2-content'), icc_profile_name: 'Adobe RGB (1998)', pixel_width: 6000, pixel_height: 4000, bit_depth: 16 });

    const v1 = locker.getVersion(masterId, 'v001');
    assert.ok(v1);
    assert.equal(v1!.pixel_width, 5000);

    const v2 = locker.getVersion(masterId, 'v002');
    assert.ok(v2);
    assert.equal(v2!.pixel_width, 6000);

    const vX = locker.getVersion(masterId, 'v099');
    assert.equal(vX, null);
  });

  test('version hash is persisted and consistent', async () => {
    const db = buildTestDb();
    const masterId = randomUUID();
    insertTestMaster(db, masterId);
    const locker = new MasterLockerService(db);
    const filePath = createTestFile('deterministic-content-abc');

    const r1 = await locker.lockMaster({ master_id: masterId, operator_id: 'p1', file_path: filePath, icc_profile_name: 'Adobe RGB (1998)', pixel_width: 6000, pixel_height: 4000, bit_depth: 16 });

    // Same file gives same hash
    const stored = locker.getVersion(masterId, 'v001');
    assert.equal(stored!.sha256_hash, r1.version.sha256_hash);
    assert.ok(stored!.sha256_hash.length === 64); // SHA-256 hex
  });
});

// ── Filename Generation Tests ─────────────────────────────────────────────

describe('buildCanonicalMasterFilename', () => {
  test('produces correct format', () => {
    const fn = buildCanonicalMasterFilename('abc123-master', 'v001');
    assert.match(fn, /^MA-/);
    assert.ok(fn.includes('v001'));
    assert.ok(fn.includes('LOCKED_ADOBE1998_16B'));
    assert.ok(fn.endsWith('.tif'));
  });

  test('version number is preserved', () => {
    const fn = buildCanonicalMasterFilename('test-master-id', 'v042');
    assert.ok(fn.includes('v042'));
  });
});

describe('buildDerivativeFilename', () => {
  test('produces correct format with all parts', () => {
    const fn = buildDerivativeFilename(
      'master-id-abc',
      'v001',
      'PRINT-RAG-16X24-B1-STD',
      'license-xyz-123',
      'abc123def456',
    );
    assert.match(fn, /^MA-/);
    assert.ok(fn.includes('v001'));
    assert.ok(fn.includes('PRINT-RAG-16X24-B1-STD'));
    assert.ok(fn.endsWith('.tif'));
  });
});

// ── Policy Hash Tests ─────────────────────────────────────────────────────

describe('computePolicyHash', () => {
  test('same policy + content gives same hash', () => {
    const content = 'policy: v1\nrules: ...\n';
    const h1 = computePolicyHash('print_policy_v1', content);
    const h2 = computePolicyHash('print_policy_v1', content);
    assert.equal(h1, h2);
    assert.equal(h1.length, 64); // SHA-256 hex
  });

  test('different content gives different hash', () => {
    const h1 = computePolicyHash('print_policy_v1', 'content A');
    const h2 = computePolicyHash('print_policy_v1', 'content B');
    assert.notEqual(h1, h2);
  });

  test('different policy id gives different hash', () => {
    const content = 'same content';
    const h1 = computePolicyHash('print_policy_v1', content);
    const h2 = computePolicyHash('print_policy_v2', content);
    assert.notEqual(h1, h2);
  });
});
