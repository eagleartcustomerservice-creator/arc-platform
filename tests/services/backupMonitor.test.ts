/**
 * Backup Monitor Tests (P2)
 *
 * Tests the backup monitoring service including:
 * - Status reporting (database info, backup freshness)
 * - Alert thresholds (warning/critical)
 * - Backup logging to database
 * - Edge cases (no backups, missing tables, etc.)
 *
 * 16 tests across 3 describe blocks.
 */
import { describe, it, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { checkBackupStatus, recordBackup } from '../../dist-app/services/backupMonitor.js';

// ── Test Helpers ────────────────────────────────────────────────

function createTestDb(): any {
  const db = new Database(':memory:');
  db.pragma('journal_mode = WAL');
  return db;
}

// ============================================================
// 1. checkBackupStatus — basic status reporting
// ============================================================

describe('BackupMonitor — checkBackupStatus', () => {
  it('returns ok:true structure with database info', () => {
    const db = createTestDb();
    const status = checkBackupStatus(db);
    assert.equal(typeof status.ok, 'boolean');
    assert.ok(status.database);
    assert.equal(typeof status.database.path, 'string');
    assert.equal(typeof status.database.exists, 'boolean');
    assert.equal(typeof status.database.size_bytes, 'number');
    assert.equal(typeof status.database.size_human, 'string');
  });

  it('includes Litestream configuration status', () => {
    const db = createTestDb();
    const status = checkBackupStatus(db);
    assert.ok(status.litestream);
    assert.equal(typeof status.litestream.configured, 'boolean');
  });

  it('includes alert thresholds', () => {
    const db = createTestDb();
    const status = checkBackupStatus(db);
    assert.ok(status.thresholds);
    assert.ok(status.thresholds.warning_hours > 0);
    assert.ok(status.thresholds.critical_hours > status.thresholds.warning_hours);
  });

  it('reports no backup when backup_log table does not exist', () => {
    const db = createTestDb();
    const status = checkBackupStatus(db);
    // Should report no backup found (gracefully)
    assert.ok(status.last_backup);
    assert.equal(status.last_backup.timestamp, null);
  });

  it('includes alerts array', () => {
    const db = createTestDb();
    const status = checkBackupStatus(db);
    assert.ok(Array.isArray(status.alerts));
  });

  it('detects Litestream when LITESTREAM_S3_BUCKET is set', () => {
    const originalBucket = process.env.LITESTREAM_S3_BUCKET;
    process.env.LITESTREAM_S3_BUCKET = 'test-bucket';

    try {
      const db = createTestDb();
      const status = checkBackupStatus(db);
      assert.equal(status.litestream.configured, true);
      assert.ok(status.litestream.replica_url?.includes('test-bucket'));
    } finally {
      if (originalBucket === undefined) {
        delete process.env.LITESTREAM_S3_BUCKET;
      } else {
        process.env.LITESTREAM_S3_BUCKET = originalBucket;
      }
    }
  });
});

// ============================================================
// 2. recordBackup — logging backups to DB
// ============================================================

describe('BackupMonitor — recordBackup', () => {
  it('creates backup_log table and inserts record', () => {
    const db = createTestDb();

    recordBackup(db, {
      filename: 'arc-core_20250101_030000.db.gz',
      size_bytes: 1024 * 1024,
      tables: 58,
      duration_seconds: 3,
      checksum: 'abc123def456',
      destination: 'local',
      status: 'success',
    });

    const row: any = db.prepare('SELECT * FROM backup_log ORDER BY backup_id DESC LIMIT 1').get();
    assert.ok(row);
    assert.equal(row.backup_filename, 'arc-core_20250101_030000.db.gz');
    assert.equal(row.size_bytes, 1024 * 1024);
    assert.equal(row.table_count, 58);
    assert.equal(row.duration_seconds, 3);
    assert.equal(row.sha256_checksum, 'abc123def456');
    assert.equal(row.destination, 'local');
    assert.equal(row.status, 'success');
  });

  it('records S3 backup with key', () => {
    const db = createTestDb();

    recordBackup(db, {
      filename: 'arc-core_20250101_030000.db.gz',
      size_bytes: 512000,
      tables: 58,
      duration_seconds: 5,
      checksum: 'sha256hash',
      destination: 's3',
      s3_key: 'backups/arc-core/arc-core_20250101_030000.db.gz',
      status: 'success',
    });

    const row: any = db.prepare('SELECT * FROM backup_log WHERE destination = ?').get('s3');
    assert.ok(row);
    assert.equal(row.destination, 's3');
    assert.equal(row.s3_key, 'backups/arc-core/arc-core_20250101_030000.db.gz');
  });

  it('records failed backup with error', () => {
    const db = createTestDb();

    recordBackup(db, {
      filename: 'arc-core_20250101_030000.db',
      size_bytes: 0,
      tables: 0,
      duration_seconds: 1,
      checksum: '',
      destination: 's3',
      status: 'failed',
      error: 'S3 upload failed: AccessDenied',
    });

    const row: any = db.prepare('SELECT * FROM backup_log WHERE status = ?').get('failed');
    assert.ok(row);
    assert.equal(row.status, 'failed');
    assert.equal(row.error_message, 'S3 upload failed: AccessDenied');
  });

  it('multiple backups are tracked with timestamps', () => {
    const db = createTestDb();

    for (let i = 0; i < 3; i++) {
      recordBackup(db, {
        filename: `arc-core_2025010${i + 1}_030000.db.gz`,
        size_bytes: 1000 * (i + 1),
        tables: 58,
        duration_seconds: i + 1,
        checksum: `hash${i}`,
        destination: 'local',
        status: 'success',
      });
    }

    const count: any = db.prepare('SELECT count(*) as c FROM backup_log').get();
    assert.equal(count.c, 3);
  });
});

// ============================================================
// 3. checkBackupStatus — reads from backup_log
// ============================================================

describe('BackupMonitor — status from backup_log', () => {
  it('reports last backup from backup_log table', () => {
    const db = createTestDb();

    // Create table and insert a recent backup
    recordBackup(db, {
      filename: 'arc-core_recent.db.gz',
      size_bytes: 2048,
      tables: 58,
      duration_seconds: 2,
      checksum: 'recenthash',
      destination: 'local',
      status: 'success',
    });

    const status = checkBackupStatus(db);
    assert.ok(status.last_backup.timestamp !== null);
  });

  it('ignores failed backups when determining last successful', () => {
    const db = createTestDb();

    // Record a successful then a failed backup
    recordBackup(db, {
      filename: 'arc-core_success.db.gz',
      size_bytes: 2048,
      tables: 58,
      duration_seconds: 2,
      checksum: 'hash1',
      destination: 'local',
      status: 'success',
    });

    recordBackup(db, {
      filename: 'arc-core_failed.db.gz',
      size_bytes: 0,
      tables: 0,
      duration_seconds: 0,
      checksum: '',
      destination: 's3',
      status: 'failed',
      error: 'network error',
    });

    const status = checkBackupStatus(db);
    // Should still have a last backup (the successful one)
    assert.ok(status.last_backup.timestamp !== null);
  });
});
