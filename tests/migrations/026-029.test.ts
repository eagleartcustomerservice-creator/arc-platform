/**
 * Migration Tests for 026-029
 *
 * Tests the new infrastructure hardening migrations:
 * - 026: Identity & Session Hardening
 * - 027: Person Credentials
 * - 028: Object Storage Hardening
 * - 029: Certification Binding
 */

import { describe, it, before } from 'node:test';
import assert from 'node:assert';
import Database from 'better-sqlite3';
import { migrate } from '../../dist-app/db/migrate.js';

describe('Migrations 026-029', () => {
  let db: Database.Database;

  before(() => {
    // Create fresh in-memory database and apply all migrations
    process.env.NODE_ENV = 'test';
    db = migrate();
  });

  describe('Migration 026: Identity & Session Hardening', () => {
    it('should add wallet_address column to people table', () => {
      // Check column exists
      const columns = db.prepare('PRAGMA table_info(people)').all() as any[];
      const walletColumn = columns.find(c => c.name === 'wallet_address');
      assert.ok(walletColumn, 'wallet_address column should exist');
      assert.strictEqual(walletColumn.type, 'TEXT');
    });

    it('should add role_overrides_json column to people table', () => {
      const columns = db.prepare('PRAGMA table_info(people)').all() as any[];
      const roleColumn = columns.find(c => c.name === 'role_overrides_json');
      assert.ok(roleColumn, 'role_overrides_json column should exist');
      assert.strictEqual(roleColumn.type, 'TEXT');
    });

    it('should create session hygiene index', () => {
      const indexes = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name='refresh_tokens'
      `).all() as any[];

      const sessionIndex = indexes.find(i => i.name === 'idx_refresh_tokens_person_revoked');
      assert.ok(sessionIndex, 'idx_refresh_tokens_person_revoked index should exist');
    });

    it('should allow setting wallet address for a person', () => {
      // Insert person with wallet address
      const personId = 'person-wallet-test';
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO people (person_id, identity_type, full_name, wallet_address, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(personId, 'artist', 'Test User', '0x1234567890abcdef', now, now);

      const person = db.prepare('SELECT * FROM people WHERE person_id = ?').get(personId) as any;
      assert.strictEqual(person.wallet_address, '0x1234567890abcdef');
    });

    it('should allow setting role overrides for a person', () => {
      const personId = 'person-role-override';
      const roleOverrides = JSON.stringify({ admin: true, lab_access: true });
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO people (person_id, identity_type, full_name, role_overrides_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(personId, 'artist', 'Admin User', roleOverrides, now, now);

      const person = db.prepare('SELECT * FROM people WHERE person_id = ?').get(personId) as any;
      assert.strictEqual(person.role_overrides_json, roleOverrides);

      const parsed = JSON.parse(person.role_overrides_json);
      assert.strictEqual(parsed.admin, true);
      assert.strictEqual(parsed.lab_access, true);
    });
  });

  describe('Migration 027: Person Credentials', () => {
    it('should create person_credentials table', () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='person_credentials'
      `).get() as any;

      assert.ok(table, 'person_credentials table should exist');
    });

    it('should have correct schema for person_credentials', () => {
      const columns = db.prepare('PRAGMA table_info(person_credentials)').all() as any[];
      const columnNames = columns.map(c => c.name);

      assert.ok(columnNames.includes('person_id'));
      assert.ok(columnNames.includes('password_hash'));
      assert.ok(columnNames.includes('password_salt'));
      assert.ok(columnNames.includes('password_algorithm'));
      assert.ok(columnNames.includes('failed_attempts'));
      assert.ok(columnNames.includes('locked_until'));
      assert.ok(columnNames.includes('last_verified_at'));
      assert.ok(columnNames.includes('disabled_at'));
      assert.ok(columnNames.includes('created_at'));
      assert.ok(columnNames.includes('updated_at'));
    });

    it('should enforce person_id as primary key', () => {
      const columns = db.prepare('PRAGMA table_info(person_credentials)').all() as any[];
      const personIdColumn = columns.find(c => c.name === 'person_id');
      assert.strictEqual(personIdColumn.pk, 1, 'person_id should be primary key');
    });

    it('should create lockout index', () => {
      const indexes = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name='person_credentials'
      `).all() as any[];

      const lockoutIndex = indexes.find(i => i.name === 'idx_person_credentials_lockout');
      assert.ok(lockoutIndex, 'idx_person_credentials_lockout index should exist');
    });

    it('should allow inserting credentials for a person', () => {
      // First create a person
      const personId = 'person-creds-test';
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(personId, 'artist', 'Test User', now, now);

      // Insert credentials
      db.prepare(`
        INSERT INTO person_credentials
        (person_id, password_hash, password_salt, password_algorithm)
        VALUES (?, ?, ?, ?)
      `).run(personId, 'hash123', 'salt123', 'scrypt-v1');

      const creds = db.prepare('SELECT * FROM person_credentials WHERE person_id = ?').get(personId) as any;
      assert.strictEqual(creds.password_hash, 'hash123');
      assert.strictEqual(creds.password_salt, 'salt123');
      assert.strictEqual(creds.password_algorithm, 'scrypt-v1');
      assert.strictEqual(creds.failed_attempts, 0);
    });

    it('should enforce foreign key cascade on person deletion', () => {
      const personId = 'person-fk-test';
      const now = new Date().toISOString();

      // Create person and credentials
      db.prepare(`
        INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(personId, 'artist', 'Test User', now, now);

      db.prepare(`
        INSERT INTO person_credentials
        (person_id, password_hash, password_salt)
        VALUES (?, ?, ?)
      `).run(personId, 'hash', 'salt');

      // Delete person should cascade
      db.prepare('DELETE FROM people WHERE person_id = ?').run(personId);

      const creds = db.prepare('SELECT * FROM person_credentials WHERE person_id = ?').get(personId);
      assert.strictEqual(creds, undefined, 'Credentials should be deleted when person is deleted');
    });
  });

  describe('Migration 028: Object Storage Hardening', () => {
    it('should add object storage columns to media_files', () => {
      const columns = db.prepare('PRAGMA table_info(media_files)').all() as any[];
      const columnNames = columns.map(c => c.name);

      assert.ok(columnNames.includes('storage_provider'));
      assert.ok(columnNames.includes('bucket_name'));
      assert.ok(columnNames.includes('object_key'));
      assert.ok(columnNames.includes('storage_etag'));
      assert.ok(columnNames.includes('content_hash_sha256'));
      assert.ok(columnNames.includes('content_hash_sha512'));
      assert.ok(columnNames.includes('source_file_id'));
      assert.ok(columnNames.includes('derivative_kind'));
      assert.ok(columnNames.includes('is_immutable'));
      assert.ok(columnNames.includes('retention_mode'));
      assert.ok(columnNames.includes('is_deprecated'));
      assert.ok(columnNames.includes('deprecated_at'));
      assert.ok(columnNames.includes('deprecated_by_file_id'));
      assert.ok(columnNames.includes('deprecation_reason'));
      assert.ok(columnNames.includes('last_verified_at'));
    });

    it('should create master_asset_archive_state table', () => {
      const table = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='table' AND name='master_asset_archive_state'
      `).get() as any;

      assert.ok(table, 'master_asset_archive_state table should exist');
    });

    it('should have correct schema for master_asset_archive_state', () => {
      const columns = db.prepare('PRAGMA table_info(master_asset_archive_state)').all() as any[];
      const columnNames = columns.map(c => c.name);

      assert.ok(columnNames.includes('master_id'));
      assert.ok(columnNames.includes('content_fingerprint'));
      assert.ok(columnNames.includes('fingerprint_calculated_at'));
      assert.ok(columnNames.includes('fingerprint_source_file_id'));
      assert.ok(columnNames.includes('is_archived'));
      assert.ok(columnNames.includes('archived_at'));
      assert.ok(columnNames.includes('archive_notes'));
      assert.ok(columnNames.includes('updated_at'));
    });

    it('should create object storage indexes', () => {
      const indexes = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name='media_files'
      `).all() as any[];

      const indexNames = indexes.map(i => i.name);
      assert.ok(indexNames.includes('idx_media_files_hash_sha256'));
      assert.ok(indexNames.includes('idx_media_files_source_file'));
      assert.ok(indexNames.includes('idx_media_files_deprecated'));
      assert.ok(indexNames.includes('idx_media_files_retention_mode'));
      assert.ok(indexNames.includes('idx_media_files_derivative_kind'));
      assert.ok(indexNames.includes('idx_media_files_object_locator'));
    });

    it('should allow storing media file with object storage metadata', () => {
      const fileId = 'file-storage-test';

      db.prepare(`
        INSERT INTO media_files
        (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path,
         storage_provider, bucket_name, object_key, content_hash_sha256)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(fileId, 'test.jpg', 'stored-test.jpg', 'image/jpeg', 12345, '/path/test.jpg',
              's3', 'arc-media', 'masters/test.jpg', 'sha256hash123');

      const file = db.prepare('SELECT * FROM media_files WHERE file_id = ?').get(fileId) as any;
      assert.strictEqual(file.storage_provider, 's3');
      assert.strictEqual(file.bucket_name, 'arc-media');
      assert.strictEqual(file.object_key, 'masters/test.jpg');
      assert.strictEqual(file.content_hash_sha256, 'sha256hash123');
    });

    it('should enforce unique object locator', () => {
      // Insert first file
      db.prepare(`
        INSERT INTO media_files
        (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path,
         storage_provider, bucket_name, object_key)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run('file1', 'file1.jpg', 'stored1.jpg', 'image/jpeg', 100, '/path/file1.jpg',
              's3', 'bucket1', 'key1');

      // Try to insert duplicate locator (should fail)
      assert.throws(() => {
        db.prepare(`
          INSERT INTO media_files
          (file_id, original_filename, stored_filename, mime_type, file_size_bytes, file_path,
           storage_provider, bucket_name, object_key)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run('file2', 'file2.jpg', 'stored2.jpg', 'image/jpeg', 100, '/path/file2.jpg',
                's3', 'bucket1', 'key1');
      }, /UNIQUE constraint failed/);
    });
  });

  describe('Migration 029: Certification Binding', () => {
    it('should add certification binding columns', () => {
      const columns = db.prepare('PRAGMA table_info(optical_certifications)').all() as any[];
      const columnNames = columns.map(c => c.name);

      assert.ok(columnNames.includes('asset_digest_sha256'));
      assert.ok(columnNames.includes('digest_source'));
      assert.ok(columnNames.includes('capture_session_id'));
      assert.ok(columnNames.includes('capture_session_snapshot_json'));
      assert.ok(columnNames.includes('calibration_context_json'));
      assert.ok(columnNames.includes('certificate_payload_hash'));
      assert.ok(columnNames.includes('verification_url'));
      assert.ok(columnNames.includes('qr_payload'));
      assert.ok(columnNames.includes('pdf_generated_at'));
    });

    it('should create certification indexes', () => {
      const indexes = db.prepare(`
        SELECT name FROM sqlite_master
        WHERE type='index' AND tbl_name='optical_certifications'
      `).all() as any[];

      const indexNames = indexes.map(i => i.name);
      assert.ok(indexNames.includes('idx_cert_digest_sha256'));
      assert.ok(indexNames.includes('idx_cert_capture_session'));
      assert.ok(indexNames.includes('idx_cert_payload_hash'));
    });

    it('should allow storing certification with digest and binding', () => {
      // Create prerequisites
      const personId = 'person-cert-test';
      const masterId = 'master-cert-test';
      const sessionId = 'session-cert-test';
      const certId = 'cert-binding-test';
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(personId, 'artist', 'Test Artist', now, now);

      db.prepare(`
        INSERT INTO master_assets
        (master_id, asset_kind, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(masterId, 'master_capture', 'Test Master', personId, 'era1', 'captured', 'active_circulation', 'a'.repeat(64), now, now);

      db.prepare(`
        INSERT INTO capture_sessions_v2
        (session_id, master_id, photographer_person_id, session_type, status, started_at, completed_at, created_at)
        VALUES (?, ?, ?, 'museum_grade', 'approved', ?, ?, ?)
      `).run(sessionId, masterId, personId, now, now, now);

      // Insert certification with binding
      db.prepare(`
        INSERT INTO optical_certifications
        (certificate_id, master_id, certificate_number, fidelity_score, precision_level,
         certification_date, asset_digest_sha256, digest_source,
         capture_session_id, certificate_payload_hash, verification_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(certId, masterId, 'EFA-OPC-TEST-001', 95, 5, now,
              'b'.repeat(64), 'capture', sessionId, 'payload123', 'https://verify.arc.test/cert1');

      const cert = db.prepare('SELECT * FROM optical_certifications WHERE certificate_id = ?').get(certId) as any;
      assert.strictEqual(cert.asset_digest_sha256, 'b'.repeat(64));
      assert.strictEqual(cert.digest_source, 'capture');
      assert.strictEqual(cert.capture_session_id, sessionId);
      assert.strictEqual(cert.certificate_payload_hash, 'payload123');
      assert.strictEqual(cert.verification_url, 'https://verify.arc.test/cert1');
    });

    it('should allow storing calibration context as JSON', () => {
      const personId = 'person-calib';
      const masterId = 'master-calib';
      const certId = 'cert-calib';
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO people (person_id, identity_type, full_name, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `).run(personId, 'artist', 'Test Artist', now, now);

      db.prepare(`
        INSERT INTO master_assets
        (master_id, asset_kind, title, creator_person_id, era_id, state, lifecycle_phase,
         fingerprint_hash, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(masterId, 'master_capture', 'Test Master', personId, 'era1', 'captured', 'active_circulation', 'c'.repeat(64), now, now);

      const calibration = JSON.stringify({
        light_temp: 5500,
        exposure: 'auto',
        calibration_card: 'xrite-colorchecker'
      });

      db.prepare(`
        INSERT INTO optical_certifications
        (certificate_id, master_id, certificate_number, fidelity_score, precision_level,
         certification_date, calibration_context_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(certId, masterId, 'EFA-OPC-TEST-002', 90, 4, now, calibration);

      const cert = db.prepare('SELECT * FROM optical_certifications WHERE certificate_id = ?').get(certId) as any;
      assert.strictEqual(cert.calibration_context_json, calibration);

      const parsed = JSON.parse(cert.calibration_context_json);
      assert.strictEqual(parsed.light_temp, 5500);
    });
  });
});
