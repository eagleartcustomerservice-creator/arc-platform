import { randomUUID } from 'crypto';
import crypto from 'crypto';

/**
 * Metadata Revision Service
 *
 * Manages versioned metadata with human oversight.
 * Core principle: AI never silently overwrites certified metadata.
 *
 * Confidence Gate Thresholds (apply to AI-sourced revisions only):
 *   ≥ 0.60 on ALL fields → pending_review (requires human review)
 *   < 0.60 on ANY field  → draft    (blocked; requires field-level remediation)
 */

const BLOCK_CONFIDENCE = 0.60; // Any field below this threshold → demoted to draft

export type MetadataSource = 'ai_vision' | 'ai_ocr' | 'ai_embeddings' | 'human' | 'system';
export type MetadataStatus = 'draft' | 'pending_review' | 'certified' | 'rejected';

export interface MetadataRevision {
  revision_id: string;
  master_id: string;
  revision_number: number;
  source: MetadataSource;
  status: MetadataStatus;
  metadata_json: Record<string, any>;
  confidence_scores?: Record<string, number>;
  diff_from_previous?: any;
  created_at: string;
  created_by?: string;
  certified_at?: string;
  certified_by?: string;
  rejection_reason?: string;
  metadata_hash: string;
}

export interface MetadataField {
  value: any;
  source: MetadataSource;
  confidence?: number; // 0.0-1.0
  certified: boolean;
  certified_by?: string;
  certified_at?: string;
}

export class MetadataRevisionService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Create a new metadata revision
   */
  createRevision(
    masterId: string,
    metadata: Record<string, any>,
    options: {
      source: MetadataSource;
      status?: MetadataStatus;
      createdBy?: string;
      confidenceScores?: Record<string, number>;
    },
  ): string {
    const revisionId = randomUUID();

    // Get next revision number
    const latestRevision: any = this.db
      .prepare(
        `
      SELECT MAX(revision_number) as max_rev
      FROM metadata_revision
      WHERE master_id = ?
    `,
      )
      .get(masterId);

    const revisionNumber = (latestRevision?.max_rev || 0) + 1;

    // Get previous revision for diff
    const previousRevision = this.getLatestRevision(masterId);
    const diff = previousRevision ? this.calculateDiff(previousRevision.metadata_json, metadata) : null;

    // Calculate metadata hash
    const metadataJson = JSON.stringify(metadata);
    const metadataHash = crypto.createHash('sha256').update(metadataJson).digest('hex');

    const now = new Date().toISOString();

    this.db
      .prepare(
        `
      INSERT INTO metadata_revision (
        revision_id, master_id, revision_number, source, status,
        metadata_json, confidence_scores, diff_from_previous,
        created_at, created_by, metadata_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        revisionId,
        masterId,
        revisionNumber,
        options.source,
        options.status || 'draft',
        metadataJson,
        options.confidenceScores ? JSON.stringify(options.confidenceScores) : null,
        diff ? JSON.stringify(diff) : null,
        now,
        options.createdBy || null,
        metadataHash,
      );

    this.logger.info(
      {
        revision_id: revisionId,
        master_id: masterId,
        revision_number: revisionNumber,
        source: options.source,
        status: options.status || 'draft',
      },
      'Metadata revision created',
    );

    return revisionId;
  }

  /**
   * Evaluate confidence scores and determine the appropriate revision status.
   *
   * Rules:
   *  - If any score < BLOCK_CONFIDENCE (0.60)  → 'draft'         (blocked, needs remediation)
   *  - If all scores ≥ HIGH_CONFIDENCE  (0.80)  → 'pending_review' (high confidence, quick approve)
   *  - Otherwise (mixed 0.60–0.79)              → 'pending_review' (needs human review)
   *
   * When no confidence scores are provided we default to 'pending_review'.
   */
  evaluateConfidenceStatus(
    confidenceScores: Record<string, number> | undefined,
  ): { status: MetadataStatus; blocked_fields: string[] } {
    if (!confidenceScores || Object.keys(confidenceScores).length === 0) {
      return { status: 'pending_review', blocked_fields: [] };
    }

    const entries = Object.entries(confidenceScores);
    const blocked_fields = entries
      .filter(([, score]) => score < BLOCK_CONFIDENCE)
      .map(([field]) => field);

    if (blocked_fields.length > 0) {
      return { status: 'draft', blocked_fields };
    }

    return { status: 'pending_review', blocked_fields: [] };
  }

  /**
   * Create AI-generated metadata (respects certified metadata + confidence gates).
   *
   * Confidence gate logic (applies only when not overriding certified metadata):
   *  - Any field confidence < 0.60 → draft (blocked until remediated)
   *  - All fields ≥ 0.60            → pending_review (standard human approval)
   *
   * When certified metadata already exists, the AI revision always becomes
   * a draft regardless of confidence (certified data is immutable by AI).
   */
  createAIMetadata(
    masterId: string,
    metadata: Record<string, any>,
    options: {
      source: Extract<MetadataSource, 'ai_vision' | 'ai_ocr' | 'ai_embeddings'>;
      confidenceScores?: Record<string, number>;
    },
  ): string {
    // Check if certified metadata exists
    const certified = this.getCertifiedMetadata(masterId);

    if (certified) {
      // Certified metadata exists - AI can only create draft for review (never overwrite)
      this.logger.info(
        { master_id: masterId, source: options.source },
        'Certified metadata exists, creating draft for review',
      );

      return this.createRevision(masterId, metadata, {
        source: options.source,
        status: 'draft',
        createdBy: 'system',
        confidenceScores: options.confidenceScores,
      });
    }

    // No certified metadata — apply confidence gates to determine status
    const { status, blocked_fields } = this.evaluateConfidenceStatus(options.confidenceScores);

    if (blocked_fields.length > 0) {
      this.logger.warn(
        {
          master_id: masterId,
          source: options.source,
          blocked_fields,
          threshold: BLOCK_CONFIDENCE,
        },
        'AI metadata blocked by confidence gate — creating draft for remediation',
      );
    }

    return this.createRevision(masterId, metadata, {
      source: options.source,
      status,
      createdBy: 'system',
      confidenceScores: options.confidenceScores,
    });
  }

  /**
   * Certify a metadata revision (human approval)
   */
  certifyRevision(revisionId: string, certifiedBy: string): void {
    const revision: any = this.db
      .prepare(
        `
      SELECT * FROM metadata_revision WHERE revision_id = ?
    `,
      )
      .get(revisionId);

    if (!revision) {
      throw new Error(`Revision ${revisionId} not found`);
    }

    if (revision.status === 'certified') {
      throw new Error('Revision already certified');
    }

    const now = new Date().toISOString();

    this.db
      .prepare(
        `
      UPDATE metadata_revision
      SET status = 'certified',
          certified_at = ?,
          certified_by = ?
      WHERE revision_id = ?
    `,
      )
      .run(now, certifiedBy, revisionId);

    // Update master_assets with certified metadata
    const metadata = JSON.parse(revision.metadata_json);
    this.updateMasterAssets(revision.master_id, metadata);

    this.logger.info(
      {
        revision_id: revisionId,
        master_id: revision.master_id,
        certified_by: certifiedBy,
      },
      'Metadata revision certified',
    );
  }

  /**
   * Reject a metadata revision
   */
  rejectRevision(revisionId: string, reason: string): void {
    this.db
      .prepare(
        `
      UPDATE metadata_revision
      SET status = 'rejected',
          rejection_reason = ?
      WHERE revision_id = ?
    `,
      )
      .run(reason, revisionId);

    this.logger.info({ revision_id: revisionId, reason }, 'Metadata revision rejected');
  }

  /**
   * Get certified metadata for a master
   */
  getCertifiedMetadata(masterId: string): MetadataRevision | null {
    const revision: any = this.db
      .prepare(
        `
      SELECT * FROM metadata_revision
      WHERE master_id = ?
        AND status = 'certified'
      ORDER BY revision_number DESC
      LIMIT 1
    `,
      )
      .get(masterId);

    if (!revision) return null;

    return this.parseRevision(revision);
  }

  /**
   * Get latest revision (any status)
   */
  getLatestRevision(masterId: string): MetadataRevision | null {
    const revision: any = this.db
      .prepare(
        `
      SELECT * FROM metadata_revision
      WHERE master_id = ?
      ORDER BY revision_number DESC
      LIMIT 1
    `,
      )
      .get(masterId);

    if (!revision) return null;

    return this.parseRevision(revision);
  }

  /**
   * Get all revisions for a master (audit trail)
   */
  getRevisionHistory(masterId: string): MetadataRevision[] {
    const revisions: any[] = this.db
      .prepare(
        `
      SELECT * FROM metadata_revision
      WHERE master_id = ?
      ORDER BY revision_number DESC
    `,
      )
      .all(masterId);

    return revisions.map((r) => this.parseRevision(r));
  }

  /**
   * Get pending review queue
   */
  getReviewQueue(limit: number = 50): MetadataRevision[] {
    const revisions: any[] = this.db
      .prepare(
        `
      SELECT * FROM metadata_revision
      WHERE status = 'pending_review'
      ORDER BY created_at ASC
      LIMIT ?
    `,
      )
      .all(limit);

    return revisions.map((r) => this.parseRevision(r));
  }

  /**
   * Calculate diff between two metadata objects
   */
  private calculateDiff(previous: any, current: any): any {
    const diff: any = {
      added: {},
      modified: {},
      removed: {},
    };

    // Check for added and modified fields
    for (const key in current) {
      if (!(key in previous)) {
        diff.added[key] = current[key];
      } else if (JSON.stringify(previous[key]) !== JSON.stringify(current[key])) {
        diff.modified[key] = {
          from: previous[key],
          to: current[key],
        };
      }
    }

    // Check for removed fields
    for (const key in previous) {
      if (!(key in current)) {
        diff.removed[key] = previous[key];
      }
    }

    return diff;
  }

  /**
   * Update master_assets with certified metadata
   */
  private updateMasterAssets(masterId: string, metadata: any): void {
    // Only update specific fields in master_assets table
    // Avoid overwriting system-managed fields

    const updateFields = [
      'title',
      'description',
      'medium',
      'dimensions',
      'year_created',
      'style',
      'subject_matter',
      'tags',
    ];

    const updates: string[] = [];
    const values: any[] = [];

    for (const field of updateFields) {
      if (field in metadata) {
        updates.push(`${field} = ?`);
        values.push(typeof metadata[field] === 'object' ? JSON.stringify(metadata[field]) : metadata[field]);
      }
    }

    if (updates.length > 0) {
      values.push(masterId);

      this.db
        .prepare(
          `
        UPDATE master_assets
        SET ${updates.join(', ')}
        WHERE master_id = ?
      `,
        )
        .run(...values);
    }
  }

  /**
   * Parse database row to MetadataRevision
   */
  private parseRevision(row: any): MetadataRevision {
    return {
      ...row,
      metadata_json: JSON.parse(row.metadata_json),
      confidence_scores: row.confidence_scores ? JSON.parse(row.confidence_scores) : undefined,
      diff_from_previous: row.diff_from_previous ? JSON.parse(row.diff_from_previous) : undefined,
    };
  }

  /**
   * Get confidence summary for a revision
   */
  getConfidenceSummary(revisionId: string): {
    average: number;
    high: number; // Count of fields > 0.9
    medium: number; // Count of fields 0.7-0.9
    low: number; // Count of fields < 0.7
  } {
    const revision: any = this.db
      .prepare(
        `
      SELECT confidence_scores FROM metadata_revision WHERE revision_id = ?
    `,
      )
      .get(revisionId);

    if (!revision || !revision.confidence_scores) {
      return { average: 0, high: 0, medium: 0, low: 0 };
    }

    const scores: Record<string, number> = JSON.parse(revision.confidence_scores);
    const values = Object.values(scores);

    const high = values.filter((s) => s > 0.9).length;
    const medium = values.filter((s) => s >= 0.7 && s <= 0.9).length;
    const low = values.filter((s) => s < 0.7).length;
    const average = values.reduce((sum, s) => sum + s, 0) / values.length;

    return {
      average: Math.round(average * 100) / 100,
      high,
      medium,
      low,
    };
  }
}

export default MetadataRevisionService;
