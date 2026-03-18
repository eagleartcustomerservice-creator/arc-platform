/**
 * Audit Log S3 Exporter
 *
 * Ships admin_audit_log entries to an append-only S3 bucket (WORM)
 * for tamper-evident, SOC2-compliant audit trail storage.
 *
 * Architecture:
 *   - Periodically scans for un-exported audit entries (cursor-based)
 *   - Batches entries into NDJSON files (newline-delimited JSON)
 *   - Uploads to S3 with key: audit-logs/{date}/{timestamp}-{batch_id}.ndjson
 *   - Stores the export cursor (last exported audit_id) in SQLite for resumability
 *   - Files are immutable once written (S3 Object Lock / WORM bucket policy)
 *
 * Env vars:
 *   AUDIT_LOG_S3_ENABLED    — "true" to enable S3 export (default: "false")
 *   AUDIT_LOG_S3_BUCKET     — S3 bucket name (must have Object Lock enabled)
 *   AUDIT_LOG_S3_REGION     — AWS region (default: us-east-1)
 *   AUDIT_LOG_S3_ENDPOINT   — Custom S3 endpoint (for R2/MinIO)
 *   AUDIT_LOG_S3_PREFIX     — Key prefix (default: "audit-logs")
 *   AUDIT_LOG_EXPORT_INTERVAL_MS — Export interval in ms (default: 300000 = 5 min)
 *   AUDIT_LOG_EXPORT_BATCH_SIZE  — Max entries per batch (default: 500)
 *
 * SOC2 Evidence:
 *   CC6.1 — Logical access: audit trail of all admin actions
 *   CC7.1 — System operations: tamper-evident external storage
 *   CC7.2 — Incident response: searchable audit archive
 *   PI1.3 — Data integrity: immutable append-only storage
 */

import type { Database } from 'better-sqlite3';
import { randomUUID } from 'node:crypto';

// ============================================================================
// Types
// ============================================================================

interface AuditExportEntry {
  audit_id: string;
  timestamp: string;
  actor_person_id: string;
  actor_email: string | null;
  actor_role: string | null;
  action_type: string;
  action_category: string;
  resource_type: string;
  resource_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  request_id: string | null;
  before_state: string | null;
  after_state: string | null;
  changes_summary: string | null;
  success: number;
  failure_reason: string | null;
  metadata: string | null;
  sensitive_data: number;
  requires_review: number;
  flagged_for_investigation: number;
}

interface ExportResult {
  batchId: string;
  entriesExported: number;
  s3Key: string;
  timestamp: string;
}

// ============================================================================
// Service
// ============================================================================

export class AuditLogExporter {
  private db: Database;
  private logger: any;
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  private readonly bucket: string;
  private readonly region: string;
  private readonly endpoint: string;
  private readonly prefix: string;
  private readonly intervalMs: number;
  private readonly batchSize: number;

  constructor(db: Database, logger?: any) {
    this.db = db;
    this.logger = logger;
    this.bucket = process.env.AUDIT_LOG_S3_BUCKET || '';
    this.region = process.env.AUDIT_LOG_S3_REGION || 'us-east-1';
    this.endpoint = process.env.AUDIT_LOG_S3_ENDPOINT || '';
    this.prefix = process.env.AUDIT_LOG_S3_PREFIX || 'audit-logs';
    this.intervalMs = parseInt(process.env.AUDIT_LOG_EXPORT_INTERVAL_MS || '300000', 10);
    this.batchSize = parseInt(process.env.AUDIT_LOG_EXPORT_BATCH_SIZE || '500', 10);

    // Ensure the cursor table exists
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS audit_export_cursor (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        last_exported_rowid INTEGER NOT NULL DEFAULT 0,
        last_export_timestamp TEXT,
        total_exported INTEGER NOT NULL DEFAULT 0
      )
    `);

    // Seed initial row if empty
    this.db.prepare(`
      INSERT OR IGNORE INTO audit_export_cursor (id, last_exported_rowid, total_exported)
      VALUES (1, 0, 0)
    `).run();
  }

  /**
   * Start periodic export
   */
  start(): void {
    if (this.timer) return;

    if (!this.bucket) {
      this.logger?.info?.('[audit-exporter] S3 bucket not configured, export disabled');
      return;
    }

    this.logger?.info?.(
      { bucket: this.bucket, prefix: this.prefix, intervalMs: this.intervalMs },
      '[audit-exporter] Starting periodic audit log export',
    );

    // Run immediately, then on interval
    this.exportBatch().catch((err) => {
      this.logger?.warn?.({ error: err.message }, '[audit-exporter] Initial export failed');
    });

    this.timer = setInterval(() => {
      this.exportBatch().catch((err) => {
        this.logger?.warn?.({ error: err.message }, '[audit-exporter] Export failed');
      });
    }, this.intervalMs);
    this.timer.unref();
  }

  /**
   * Stop periodic export and flush remaining
   */
  async stop(): Promise<void> {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    // Final flush
    try {
      await this.exportBatch();
    } catch (err: any) {
      this.logger?.warn?.({ error: err.message }, '[audit-exporter] Final flush failed');
    }
  }

  /**
   * Export a batch of un-exported audit entries to S3
   */
  async exportBatch(): Promise<ExportResult | null> {
    if (this.running) return null;
    this.running = true;

    try {
      // Get the cursor
      const cursor = this.db.prepare(`
        SELECT last_exported_rowid, total_exported
        FROM audit_export_cursor WHERE id = 1
      `).get() as { last_exported_rowid: number; total_exported: number } | undefined;

      const lastRowid = cursor?.last_exported_rowid ?? 0;

      // Fetch new entries since last export
      const entries: AuditExportEntry[] = this.db.prepare(`
        SELECT
          audit_id,
          timestamp,
          actor_person_id,
          actor_email,
          actor_role,
          action_type,
          action_category,
          resource_type,
          resource_id,
          ip_address,
          user_agent,
          request_id,
          before_state,
          after_state,
          changes_summary,
          success,
          failure_reason,
          metadata,
          sensitive_data,
          requires_review,
          flagged_for_investigation
        FROM admin_audit_log
        WHERE rowid > ?
        ORDER BY rowid ASC
        LIMIT ?
      `).all(lastRowid, this.batchSize) as AuditExportEntry[];

      if (entries.length === 0) {
        return null;
      }

      // Build NDJSON payload
      const ndjson = entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n';

      // Generate S3 key
      const now = new Date();
      const datePrefix = now.toISOString().slice(0, 10); // YYYY-MM-DD
      const batchId = randomUUID().slice(0, 8);
      const s3Key = `${this.prefix}/${datePrefix}/${now.toISOString().replace(/[:.]/g, '-')}-${batchId}.ndjson`;

      // Upload to S3 using native fetch (presigned or IAM role auth via AWS SDK env vars)
      await this.uploadToS3(s3Key, ndjson);

      // Get the rowid of the last entry we exported
      const lastEntry = entries[entries.length - 1];
      const lastEntryRowid = (this.db.prepare(`
        SELECT rowid FROM admin_audit_log WHERE audit_id = ?
      `).get(lastEntry.audit_id) as { rowid: number })?.rowid ?? lastRowid;

      // Update cursor
      this.db.prepare(`
        UPDATE audit_export_cursor
        SET last_exported_rowid = ?,
            last_export_timestamp = ?,
            total_exported = total_exported + ?
        WHERE id = 1
      `).run(lastEntryRowid, now.toISOString(), entries.length);

      const result: ExportResult = {
        batchId,
        entriesExported: entries.length,
        s3Key,
        timestamp: now.toISOString(),
      };

      this.logger?.info?.(
        { entries: entries.length, s3Key },
        '[audit-exporter] Batch exported to S3',
      );

      return result;
    } finally {
      this.running = false;
    }
  }

  /**
   * Upload NDJSON payload to S3 using AWS SDK v4 Signature
   *
   * Uses native fetch with AWS Signature V4 headers.
   * In K8s, the pod uses IAM Roles for Service Accounts (IRSA)
   * so AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY are automatically provided.
   */
  private async uploadToS3(key: string, body: string): Promise<void> {
    const { createHash, createHmac } = await import('node:crypto');

    const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
    const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
    const sessionToken = process.env.AWS_SESSION_TOKEN;

    if (!accessKeyId || !secretAccessKey) {
      throw new Error('AWS credentials not available (AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY)');
    }

    const host = this.endpoint
      ? new URL(this.endpoint).host
      : `${this.bucket}.s3.${this.region}.amazonaws.com`;
    const baseUrl = this.endpoint || `https://${this.bucket}.s3.${this.region}.amazonaws.com`;
    const url = `${baseUrl}/${key}`;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);

    // SHA-256 of body
    const payloadHash = createHash('sha256').update(body).digest('hex');

    // Canonical request
    const headers: Record<string, string> = {
      host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      'content-type': 'application/x-ndjson',
      'content-length': Buffer.byteLength(body).toString(),
    };

    if (sessionToken) {
      headers['x-amz-security-token'] = sessionToken;
    }

    const signedHeaders = Object.keys(headers).sort().join(';');
    const canonicalHeaders = Object.keys(headers)
      .sort()
      .map((k) => `${k}:${headers[k]}\n`)
      .join('');

    const canonicalRequest = [
      'PUT',
      `/${key}`,
      '', // query string
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    // String to sign
    const credentialScope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      createHash('sha256').update(canonicalRequest).digest('hex'),
    ].join('\n');

    // Signing key
    const hmac = (key: Buffer | string, data: string) =>
      createHmac('sha256', key).update(data).digest();

    const signingKey = hmac(
      hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), this.region), 's3'),
      'aws4_request',
    );

    const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

    // Authorization header
    const authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    // Upload
    const response = await fetch(url, {
      method: 'PUT',
      headers: {
        ...headers,
        authorization,
      },
      body,
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) {
      const responseBody = await response.text();
      throw new Error(`S3 upload failed: ${response.status} ${response.statusText} — ${responseBody}`);
    }
  }

  /**
   * Get export status (for health/ops endpoints)
   */
  getExportStatus(): {
    enabled: boolean;
    bucket: string;
    lastExportTimestamp: string | null;
    totalExported: number;
  } {
    const cursor = this.db.prepare(`
      SELECT last_export_timestamp, total_exported
      FROM audit_export_cursor WHERE id = 1
    `).get() as { last_export_timestamp: string | null; total_exported: number } | undefined;

    return {
      enabled: !!this.bucket,
      bucket: this.bucket,
      lastExportTimestamp: cursor?.last_export_timestamp ?? null,
      totalExported: cursor?.total_exported ?? 0,
    };
  }
}

/**
 * Factory function
 */
export function createAuditLogExporter(db: Database, logger?: any): AuditLogExporter {
  return new AuditLogExporter(db, logger);
}
