/**
 * Backup Monitoring Service
 *
 * Tracks backup freshness and alerts on staleness.
 * Integrates with the health endpoint and observability layer.
 *
 * Monitors:
 *   - Last successful backup timestamp
 *   - Backup age (staleness)
 *   - Database size
 *   - WAL file size (indicates pending writes)
 *   - Litestream replication lag (when available)
 *
 * Alert thresholds:
 *   WARNING:  Backup older than 25 hours (missed daily backup)
 *   CRITICAL: Backup older than 50 hours (2 missed backups)
 */

import fs from 'fs';
import { fireAlert } from './observability.js';

export interface BackupStatus {
  ok: boolean;
  database: {
    path: string;
    exists: boolean;
    size_bytes: number;
    size_human: string;
    wal_size_bytes: number;
    wal_size_human: string;
  };
  last_backup: {
    timestamp: string | null;
    age_seconds: number | null;
    age_human: string | null;
    filename: string | null;
  };
  litestream: {
    configured: boolean;
    replica_url: string | null;
  };
  thresholds: {
    warning_hours: number;
    critical_hours: number;
  };
  alerts: string[];
}

// Configurable thresholds
const WARNING_HOURS = parseInt(process.env.BACKUP_STALE_WARNING_HOURS || '25', 10);
const CRITICAL_HOURS = parseInt(process.env.BACKUP_STALE_CRITICAL_HOURS || '50', 10);

function humanSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)}GB`;
}

function humanDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const hours = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours < 24) return `${hours}h ${mins}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

/**
 * Check backup status and freshness
 */
export function checkBackupStatus(db: any, logger?: any): BackupStatus {
  const dbPath = process.env.DB_PATH || './data/arc-core.db';
  const backupDir = process.env.BACKUP_DIR || './backups';
  const alerts: string[] = [];

  // ── Database info ─────────────────────────────────────────
  let dbExists = false;
  let dbSizeBytes = 0;
  let walSizeBytes = 0;

  try {
    const stats = fs.statSync(dbPath);
    dbExists = true;
    dbSizeBytes = stats.size;
  } catch {
    alerts.push('Database file not found');
  }

  try {
    const walStats = fs.statSync(`${dbPath}-wal`);
    walSizeBytes = walStats.size;
  } catch {
    // WAL may not exist (checkpointed)
  }

  // ── Last backup info ──────────────────────────────────────
  let lastBackupTimestamp: string | null = null;
  let lastBackupAge: number | null = null;
  let lastBackupFilename: string | null = null;

  // Check local backups directory
  try {
    if (fs.existsSync(backupDir)) {
      const files = fs
        .readdirSync(backupDir)
        .filter((f) => f.startsWith('arc-core_') && (f.endsWith('.db') || f.endsWith('.db.gz')))
        .sort()
        .reverse();

      if (files.length > 0) {
        lastBackupFilename = files[0];
        // Parse timestamp from filename: arc-core_YYYYMMDD_HHMMSS.db
        const match = lastBackupFilename.match(/arc-core_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/);
        if (match) {
          const [, y, mo, d, h, mi, s] = match;
          lastBackupTimestamp = `${y}-${mo}-${d}T${h}:${mi}:${s}Z`;
        }
      }
    }
  } catch {
    // Backup directory not accessible
  }

  // Also check database-tracked backups (if table exists)
  try {
    const row: any = db
      .prepare(
        `
      SELECT backup_timestamp, backup_filename
      FROM backup_log
      WHERE status = 'success'
      ORDER BY backup_timestamp DESC
      LIMIT 1
    `,
      )
      .get();

    if (row && row.backup_timestamp) {
      const dbBackupTime = new Date(row.backup_timestamp).getTime();
      const localBackupTime = lastBackupTimestamp ? new Date(lastBackupTimestamp).getTime() : 0;

      if (dbBackupTime > localBackupTime) {
        lastBackupTimestamp = row.backup_timestamp;
        lastBackupFilename = row.backup_filename;
      }
    }
  } catch {
    // Table may not exist yet
  }

  // Calculate age
  if (lastBackupTimestamp) {
    lastBackupAge = Math.floor((Date.now() - new Date(lastBackupTimestamp).getTime()) / 1000);
  }

  // ── Staleness alerts ──────────────────────────────────────
  if (lastBackupAge === null) {
    alerts.push('No backup found — database has never been backed up');
  } else {
    const ageHours = lastBackupAge / 3600;
    if (ageHours > CRITICAL_HOURS) {
      alerts.push(`CRITICAL: Last backup is ${humanDuration(lastBackupAge)} old (threshold: ${CRITICAL_HOURS}h)`);
      fireAlert(
        'critical',
        'backup.stale',
        `Backup stale: ${humanDuration(lastBackupAge)} since last backup`,
        {
          age_hours: Math.round(ageHours),
          threshold_hours: CRITICAL_HOURS,
        },
        logger,
      ).catch(() => {});
    } else if (ageHours > WARNING_HOURS) {
      alerts.push(`WARNING: Last backup is ${humanDuration(lastBackupAge)} old (threshold: ${WARNING_HOURS}h)`);
      fireAlert(
        'warning',
        'backup.stale',
        `Backup aging: ${humanDuration(lastBackupAge)} since last backup`,
        {
          age_hours: Math.round(ageHours),
          threshold_hours: WARNING_HOURS,
        },
        logger,
      ).catch(() => {});
    }
  }

  // ── Litestream info ───────────────────────────────────────
  const litestreamBucket = process.env.LITESTREAM_S3_BUCKET;
  const litestreamConfigured = !!litestreamBucket;
  const replicaUrl = litestreamBucket
    ? `s3://${litestreamBucket}/${process.env.LITESTREAM_S3_PREFIX || 'db/arc-core'}`
    : null;

  // ── WAL size warning ──────────────────────────────────────
  if (walSizeBytes > 100 * 1024 * 1024) {
    // > 100MB WAL
    alerts.push(`WARNING: WAL file is ${humanSize(walSizeBytes)} — consider checkpointing`);
  }

  const ok = alerts.length === 0 || alerts.every((a) => a.startsWith('WARNING'));

  return {
    ok,
    database: {
      path: dbPath,
      exists: dbExists,
      size_bytes: dbSizeBytes,
      size_human: humanSize(dbSizeBytes),
      wal_size_bytes: walSizeBytes,
      wal_size_human: humanSize(walSizeBytes),
    },
    last_backup: {
      timestamp: lastBackupTimestamp,
      age_seconds: lastBackupAge,
      age_human: lastBackupAge !== null ? humanDuration(lastBackupAge) : null,
      filename: lastBackupFilename,
    },
    litestream: {
      configured: litestreamConfigured,
      replica_url: replicaUrl,
    },
    thresholds: {
      warning_hours: WARNING_HOURS,
      critical_hours: CRITICAL_HOURS,
    },
    alerts,
  };
}

/**
 * Record a backup event in the database
 */
export function recordBackup(
  db: any,
  backup: {
    filename: string;
    size_bytes: number;
    tables: number;
    duration_seconds: number;
    checksum: string;
    destination: 'local' | 's3';
    s3_key?: string;
    status: 'success' | 'failed';
    error?: string;
  },
): void {
  try {
    db.prepare(
      `
      CREATE TABLE IF NOT EXISTS backup_log (
        backup_id INTEGER PRIMARY KEY AUTOINCREMENT,
        backup_timestamp TEXT NOT NULL DEFAULT (datetime('now')),
        backup_filename TEXT NOT NULL,
        size_bytes INTEGER,
        table_count INTEGER,
        duration_seconds INTEGER,
        sha256_checksum TEXT,
        destination TEXT NOT NULL,
        s3_key TEXT,
        status TEXT NOT NULL,
        error_message TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `,
    ).run();

    db.prepare(
      `
      INSERT INTO backup_log (
        backup_filename, size_bytes, table_count,
        duration_seconds, sha256_checksum, destination,
        s3_key, status, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      backup.filename,
      backup.size_bytes,
      backup.tables,
      backup.duration_seconds,
      backup.checksum,
      backup.destination,
      backup.s3_key || null,
      backup.status,
      backup.error || null,
    );
  } catch {
    // Non-fatal: logging failure shouldn't break backup
  }
}

export default { checkBackupStatus, recordBackup };
