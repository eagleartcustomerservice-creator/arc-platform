/**
 * Ephemeral Cleanup Service
 *
 * Manages provider-side ephemeral artifacts — temporary files that exist on the
 * provider's infrastructure during print production. After the job completes
 * (or is cancelled), these artifacts should be cleaned up to maintain the
 * closed security model.
 *
 * Lifecycle:
 * 1. Asset fetch → artifact registered as 'active'
 * 2. Job completes → artifact marked 'cleanup_pending'
 * 3. Cleanup runs → artifact deleted + marked 'cleaned'
 *
 * Retention:
 * - Some artifacts may be retained for reprints (retain_until date)
 * - Failed cleanups are retried up to MAX_CLEANUP_ATTEMPTS
 * - Retained artifacts are never auto-cleaned until retain_until expires
 */

import { randomUUID } from 'crypto';
import { existsSync, unlinkSync } from 'fs';

// ============================================================
// TYPES
// ============================================================

export type ArtifactType = 'print_derivative' | 'proof_file' | 'job_manifest' | 'temp_cache';
export type ArtifactStatus = 'active' | 'cleanup_pending' | 'cleaned' | 'cleanup_failed' | 'retained';

export interface EphemeralArtifact {
  artifact_id: string;
  order_id: string;
  partner_id: string;
  ticket_id: string | null;
  access_id: string | null;
  artifact_type: ArtifactType;
  file_path: string | null;
  object_key: string | null;
  file_size_bytes: number | null;
  status: ArtifactStatus;
  cleanup_requested_at: string | null;
  cleanup_completed_at: string | null;
  cleanup_attempts: number;
  cleanup_error: string | null;
  retain_until: string | null;
  retention_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface RegisterArtifactParams {
  orderId: string;
  partnerId: string;
  ticketId?: string;
  accessId?: string;
  artifactType: ArtifactType;
  filePath?: string;
  objectKey?: string;
  fileSizeBytes?: number;
  retainUntil?: string;
  retentionReason?: string;
}

export interface CleanupResult {
  artifact_id: string;
  status: 'cleaned' | 'cleanup_failed' | 'retained' | 'skipped';
  error?: string;
}

// ============================================================
// CONSTANTS
// ============================================================

const MAX_CLEANUP_ATTEMPTS = 3;

// ============================================================
// SERVICE
// ============================================================

export class EphemeralCleanupService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Register an ephemeral artifact when a provider fetches a file.
   */
  register(params: RegisterArtifactParams): EphemeralArtifact {
    const artifactId = `EPA-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const now = new Date().toISOString();

    this.db
      .prepare(
        `
      INSERT INTO provider_ephemeral_artifacts (
        artifact_id, order_id, partner_id, ticket_id, access_id,
        artifact_type, file_path, object_key, file_size_bytes,
        status, retain_until, retention_reason,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
    `,
      )
      .run(
        artifactId,
        params.orderId,
        params.partnerId,
        params.ticketId || null,
        params.accessId || null,
        params.artifactType,
        params.filePath || null,
        params.objectKey || null,
        params.fileSizeBytes || null,
        params.retainUntil || null,
        params.retentionReason || null,
        now,
        now,
      );

    this.logger.info(
      {
        artifact_id: artifactId,
        order_id: params.orderId,
        artifact_type: params.artifactType,
      },
      'Ephemeral artifact registered',
    );

    return this.getById(artifactId)!;
  }

  /**
   * Mark artifacts for cleanup when a job completes or is cancelled.
   * Respects retention dates — artifacts with retain_until in the future
   * are marked as 'retained' instead.
   */
  requestCleanup(orderId: string): number {
    const now = new Date().toISOString();

    // Mark retained artifacts
    this.db
      .prepare(
        `
      UPDATE provider_ephemeral_artifacts
      SET status = 'retained', updated_at = ?
      WHERE order_id = ? AND status = 'active'
        AND retain_until IS NOT NULL AND retain_until > ?
    `,
      )
      .run(now, orderId, now);

    // Mark remaining active artifacts for cleanup
    const result = this.db
      .prepare(
        `
      UPDATE provider_ephemeral_artifacts
      SET status = 'cleanup_pending', cleanup_requested_at = ?, updated_at = ?
      WHERE order_id = ? AND status = 'active'
    `,
      )
      .run(now, now, orderId);

    if (result.changes > 0) {
      this.logger.info(
        {
          order_id: orderId,
          pending_count: result.changes,
        },
        'Cleanup requested for ephemeral artifacts',
      );
    }

    return result.changes;
  }

  /**
   * Execute cleanup for pending artifacts.
   *
   * Deletes files from the local filesystem by default, or delegates to a
   * custom deleteCallback for remote storage (S3, etc).
   *
   * @param deleteCallback Optional callback to perform actual file deletion.
   *   Receives (filePath, objectKey) and should return true if deletion succeeded.
   */
  executeCleanup(deleteCallback?: (filePath: string | null, objectKey: string | null) => boolean): CleanupResult[] {
    const now = new Date().toISOString();
    const results: CleanupResult[] = [];

    // Get pending artifacts that haven't exceeded max attempts
    const pending: any[] = this.db
      .prepare(
        `
      SELECT * FROM provider_ephemeral_artifacts
      WHERE status = 'cleanup_pending'
        AND cleanup_attempts < ?
      ORDER BY cleanup_requested_at ASC
      LIMIT 100
    `,
      )
      .all(MAX_CLEANUP_ATTEMPTS);

    for (const artifact of pending) {
      try {
        // Attempt deletion via callback or default filesystem unlink
        if (deleteCallback) {
          const deleted = deleteCallback(artifact.file_path, artifact.object_key);
          if (!deleted) {
            throw new Error('Delete callback returned false');
          }
        } else if (artifact.file_path) {
          // Default: delete from local filesystem
          if (existsSync(artifact.file_path)) {
            unlinkSync(artifact.file_path);
          }
        }

        // Mark as cleaned
        this.db
          .prepare(
            `
          UPDATE provider_ephemeral_artifacts
          SET status = 'cleaned', cleanup_completed_at = ?,
              cleanup_attempts = cleanup_attempts + 1, updated_at = ?
          WHERE artifact_id = ?
        `,
          )
          .run(now, now, artifact.artifact_id);

        results.push({ artifact_id: artifact.artifact_id, status: 'cleaned' });
      } catch (err: any) {
        // Increment attempt counter
        const newAttempts = artifact.cleanup_attempts + 1;
        const newStatus = newAttempts >= MAX_CLEANUP_ATTEMPTS ? 'cleanup_failed' : 'cleanup_pending';

        this.db
          .prepare(
            `
          UPDATE provider_ephemeral_artifacts
          SET status = ?, cleanup_attempts = ?, cleanup_error = ?, updated_at = ?
          WHERE artifact_id = ?
        `,
          )
          .run(newStatus, newAttempts, err.message, now, artifact.artifact_id);

        results.push({
          artifact_id: artifact.artifact_id,
          status: 'cleanup_failed',
          error: err.message,
        });

        this.logger.error(
          {
            artifact_id: artifact.artifact_id,
            attempt: newAttempts,
            error: err.message,
          },
          'Ephemeral artifact cleanup failed',
        );
      }
    }

    // Also check for retained artifacts whose retain_until has passed
    const expiredRetained: any[] = this.db
      .prepare(
        `
      SELECT * FROM provider_ephemeral_artifacts
      WHERE status = 'retained'
        AND retain_until IS NOT NULL AND retain_until <= ?
      LIMIT 50
    `,
      )
      .all(now);

    for (const artifact of expiredRetained) {
      // Move expired retained artifacts to cleanup_pending
      this.db
        .prepare(
          `
        UPDATE provider_ephemeral_artifacts
        SET status = 'cleanup_pending', cleanup_requested_at = ?, updated_at = ?
        WHERE artifact_id = ?
      `,
        )
        .run(now, now, artifact.artifact_id);
    }

    return results;
  }

  /**
   * Get artifact by ID.
   */
  getById(artifactId: string): EphemeralArtifact | null {
    const row: any = this.db
      .prepare(`SELECT * FROM provider_ephemeral_artifacts WHERE artifact_id = ?`)
      .get(artifactId);
    return row || null;
  }

  /**
   * Get all artifacts for an order.
   */
  getByOrderId(orderId: string): EphemeralArtifact[] {
    return this.db
      .prepare(`SELECT * FROM provider_ephemeral_artifacts WHERE order_id = ? ORDER BY created_at DESC`)
      .all(orderId);
  }

  /**
   * Get artifacts by status.
   */
  getByStatus(status: ArtifactStatus): EphemeralArtifact[] {
    return this.db
      .prepare(`SELECT * FROM provider_ephemeral_artifacts WHERE status = ? ORDER BY created_at ASC`)
      .all(status);
  }

  /**
   * Get cleanup statistics.
   */
  getStats(): {
    active: number;
    cleanup_pending: number;
    cleaned: number;
    cleanup_failed: number;
    retained: number;
    total_size_bytes: number;
  } {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT
        status,
        COUNT(*) as count,
        COALESCE(SUM(file_size_bytes), 0) as total_bytes
      FROM provider_ephemeral_artifacts
      GROUP BY status
    `,
      )
      .all();

    const stats: any = {
      active: 0,
      cleanup_pending: 0,
      cleaned: 0,
      cleanup_failed: 0,
      retained: 0,
      total_size_bytes: 0,
    };

    for (const row of rows) {
      stats[row.status] = row.count;
      if (row.status !== 'cleaned') {
        stats.total_size_bytes += row.total_bytes;
      }
    }

    return stats;
  }

  /**
   * Retain an artifact (e.g., for reprints). Sets retain_until date.
   */
  retain(artifactId: string, retainUntil: string, reason: string): void {
    const now = new Date().toISOString();

    this.db
      .prepare(
        `
      UPDATE provider_ephemeral_artifacts
      SET status = 'retained', retain_until = ?, retention_reason = ?, updated_at = ?
      WHERE artifact_id = ? AND status IN ('active', 'cleanup_pending')
    `,
      )
      .run(retainUntil, reason, now, artifactId);
  }
}

export default EphemeralCleanupService;
