/**
 * Metadata Extractor Service
 *
 * Automatically populates master_assets.metadata_json from AI analysis (vision/OCR)
 * with confidence-based gating and field-level selection.
 *
 * Confidence Gates:
 * - Auto-accept: confidence >= 80%
 * - Manual review: 60% <= confidence < 80%
 * - Auto-reject: confidence < 60%
 */

import { randomUUID } from 'crypto';
import type { MetadataRevisionService, MetadataSource } from './metadataRevision.js';
import type { VisionAnalysisService } from './visionAnalysis.js';

export interface FieldConfidence {
  field: string;
  value: any;
  confidence: number;
  source: 'vision' | 'ocr';
  decision: 'accept' | 'review' | 'reject';
}

export interface ExtractionResult {
  extraction_id: string;
  master_id: string;
  fields_accepted: string[];
  fields_pending_review: string[];
  fields_rejected: string[];
  metadata_revision_id?: string;
  auto_promoted: boolean;
  created_at: string;
}

// Confidence thresholds
const CONFIDENCE_THRESHOLD_AUTO_ACCEPT = 0.8;
const CONFIDENCE_THRESHOLD_REJECT = 0.6;

export class MetadataExtractorService {
  constructor(
    private db: any,
    private visionService: VisionAnalysisService,
    private revisionService: MetadataRevisionService,
    private logger?: any,
  ) {
    this.logger = logger || console;
  }

  /**
   * Extract and populate metadata from vision analysis
   */
  extractFromVision(masterId: string, visionAnalysisId: string, createdBy: string): ExtractionResult {
    const startTime = Date.now();

    // Get vision analysis results
    const metadata = this.visionService.visionToMetadata(visionAnalysisId);
    const confidenceScores = this.visionService.getConfidenceScores(visionAnalysisId);

    // Evaluate each field's confidence
    const fieldDecisions = this.evaluateFields(metadata, confidenceScores, 'vision');

    // Separate fields by decision
    const acceptedFields: Record<string, any> = {};
    const reviewFields: Record<string, any> = {};
    const rejectedFields: string[] = [];

    for (const decision of fieldDecisions) {
      if (decision.decision === 'accept') {
        acceptedFields[decision.field] = decision.value;
      } else if (decision.decision === 'review') {
        reviewFields[decision.field] = decision.value;
      } else {
        rejectedFields.push(decision.field);
      }
    }

    // Create metadata revision with accepted fields
    let revisionId: string | undefined;
    let autoPromoted = false;

    if (Object.keys(acceptedFields).length > 0) {
      // Determine status based on pending review fields
      const hasReviewFields = Object.keys(reviewFields).length > 0;
      const status = hasReviewFields ? 'pending_review' : 'draft';

      // Create revision with accepted fields
      revisionId = this.revisionService.createRevision(masterId, acceptedFields, {
        source: 'ai_vision',
        status,
        createdBy,
        confidenceScores: this.filterConfidenceScores(confidenceScores, Object.keys(acceptedFields)),
      });

      // If all fields accepted and no review needed, can auto-promote
      if (!hasReviewFields && rejectedFields.length === 0) {
        // Auto-promote to master_assets.metadata_json
        this.promoteTomasterAssets(masterId, acceptedFields);
        autoPromoted = true;
      }

      this.logger.info(
        {
          master_id: masterId,
          revision_id: revisionId,
          fields_accepted: Object.keys(acceptedFields).length,
          fields_review: Object.keys(reviewFields).length,
          fields_rejected: rejectedFields.length,
          auto_promoted: autoPromoted,
        },
        'Metadata extracted from vision analysis',
      );
    }

    // Store extraction record
    const extractionId = this.recordExtraction(
      masterId,
      visionAnalysisId,
      'vision',
      fieldDecisions,
      revisionId,
      autoPromoted,
      Date.now() - startTime,
    );

    return {
      extraction_id: extractionId,
      master_id: masterId,
      fields_accepted: Object.keys(acceptedFields),
      fields_pending_review: Object.keys(reviewFields),
      fields_rejected: rejectedFields,
      metadata_revision_id: revisionId,
      auto_promoted: autoPromoted,
      created_at: new Date().toISOString(),
    };
  }

  /**
   * Extract and populate metadata from OCR analysis
   */
  extractFromOCR(masterId: string, ocrAnalysisId: string, createdBy: string): ExtractionResult {
    // Get OCR results
    const ocrData: any = this.db
      .prepare(`SELECT * FROM ocr_extraction WHERE analysis_id = ?`)
      .get(ocrAnalysisId);

    if (!ocrData) {
      throw new Error(`OCR analysis ${ocrAnalysisId} not found`);
    }

    const extractedText = JSON.parse(ocrData.extracted_text);
    const structuredData = JSON.parse(ocrData.structured_data || '{}');
    const confidence = ocrData.confidence || 0.5;

    // Build metadata from OCR structured data
    const metadata: Record<string, any> = {};
    const confidenceScores: Record<string, number> = {};

    // Common OCR fields
    if (structuredData.title) {
      metadata.title = structuredData.title;
      confidenceScores.title = confidence;
    }
    if (structuredData.artist) {
      metadata.artist = structuredData.artist;
      confidenceScores.artist = confidence;
    }
    if (structuredData.year) {
      metadata.year = structuredData.year;
      confidenceScores.year = confidence;
    }
    if (structuredData.dimensions) {
      metadata.dimensions = structuredData.dimensions;
      confidenceScores.dimensions = confidence;
    }
    if (structuredData.medium) {
      metadata.medium = structuredData.medium;
      confidenceScores.medium = confidence;
    }

    // Evaluate fields
    const fieldDecisions = this.evaluateFields(metadata, confidenceScores, 'ocr');

    // Process fields (same logic as vision)
    const acceptedFields: Record<string, any> = {};
    const reviewFields: Record<string, any> = {};
    const rejectedFields: string[] = [];

    for (const decision of fieldDecisions) {
      if (decision.decision === 'accept') {
        acceptedFields[decision.field] = decision.value;
      } else if (decision.decision === 'review') {
        reviewFields[decision.field] = decision.value;
      } else {
        rejectedFields.push(decision.field);
      }
    }

    // Create revision if we have accepted fields
    let revisionId: string | undefined;
    let autoPromoted = false;

    if (Object.keys(acceptedFields).length > 0) {
      const hasReviewFields = Object.keys(reviewFields).length > 0;
      const status = hasReviewFields ? 'pending_review' : 'draft';

      revisionId = this.revisionService.createRevision(masterId, acceptedFields, {
        source: 'ai_ocr',
        status,
        createdBy,
        confidenceScores: this.filterConfidenceScores(confidenceScores, Object.keys(acceptedFields)),
      });

      if (!hasReviewFields && rejectedFields.length === 0) {
        this.promoteTomasterAssets(masterId, acceptedFields);
        autoPromoted = true;
      }
    }

    // Record extraction
    const extractionId = this.recordExtraction(
      masterId,
      ocrAnalysisId,
      'ocr',
      fieldDecisions,
      revisionId,
      autoPromoted,
      0,
    );

    return {
      extraction_id: extractionId,
      master_id: masterId,
      fields_accepted: Object.keys(acceptedFields),
      fields_pending_review: Object.keys(reviewFields),
      fields_rejected: rejectedFields,
      metadata_revision_id: revisionId,
      auto_promoted: autoPromoted,
      created_at: new Date().toISOString(),
    };
  }

  /**
   * Merge metadata from multiple sources with conflict resolution
   */
  mergeMetadata(
    masterId: string,
    visionAnalysisId?: string,
    ocrAnalysisId?: string,
    createdBy?: string,
  ): ExtractionResult {
    const mergedMetadata: Record<string, any> = {};
    const mergedConfidence: Record<string, number> = {};
    const sources: Record<string, 'vision' | 'ocr'> = {};

    // Extract from vision if provided
    if (visionAnalysisId) {
      const visionMetadata = this.visionService.visionToMetadata(visionAnalysisId);
      const visionConfidence = this.visionService.getConfidenceScores(visionAnalysisId);

      for (const [field, value] of Object.entries(visionMetadata)) {
        const confidence = visionConfidence[field] || 0.5;

        if (!mergedMetadata[field] || confidence > (mergedConfidence[field] || 0)) {
          mergedMetadata[field] = value;
          mergedConfidence[field] = confidence;
          sources[field] = 'vision';
        }
      }
    }

    // Extract from OCR if provided
    if (ocrAnalysisId) {
      const ocrData: any = this.db
        .prepare(`SELECT * FROM ocr_extraction WHERE analysis_id = ?`)
        .get(ocrAnalysisId);

      if (ocrData) {
        const structuredData = JSON.parse(ocrData.structured_data || '{}');
        const ocrConfidence = ocrData.confidence || 0.5;

        for (const [field, value] of Object.entries(structuredData)) {
          const confidence = ocrConfidence;

          if (!mergedMetadata[field] || confidence > (mergedConfidence[field] || 0)) {
            mergedMetadata[field] = value;
            mergedConfidence[field] = confidence;
            sources[field] = 'ocr';
          }
        }
      }
    }

    // Evaluate merged fields
    const fieldDecisions = this.evaluateFields(mergedMetadata, mergedConfidence, 'vision'); // Use vision as default

    // Process fields
    const acceptedFields: Record<string, any> = {};
    const reviewFields: Record<string, any> = {};
    const rejectedFields: string[] = [];

    for (const decision of fieldDecisions) {
      if (decision.decision === 'accept') {
        acceptedFields[decision.field] = decision.value;
      } else if (decision.decision === 'review') {
        reviewFields[decision.field] = decision.value;
      } else {
        rejectedFields.push(decision.field);
      }
    }

    // Create revision
    let revisionId: string | undefined;
    let autoPromoted = false;

    if (Object.keys(acceptedFields).length > 0) {
      const hasReviewFields = Object.keys(reviewFields).length > 0;
      const status = hasReviewFields ? 'pending_review' : 'draft';

      revisionId = this.revisionService.createRevision(masterId, acceptedFields, {
        source: 'ai_vision', // Combined source
        status,
        createdBy: createdBy || 'system',
        confidenceScores: this.filterConfidenceScores(mergedConfidence, Object.keys(acceptedFields)),
      });

      if (!hasReviewFields && rejectedFields.length === 0) {
        this.promoteTomasterAssets(masterId, acceptedFields);
        autoPromoted = true;
      }
    }

    // Record extraction
    const extractionId = randomUUID();
    const now = new Date().toISOString();

    this.db
      .prepare(
        `INSERT INTO metadata_extractions
        (extraction_id, master_id, source_type, vision_analysis_id, ocr_analysis_id,
         fields_accepted, fields_pending_review, fields_rejected, metadata_revision_id,
         auto_promoted, created_at, processing_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        extractionId,
        masterId,
        'merged',
        visionAnalysisId,
        ocrAnalysisId,
        JSON.stringify(Object.keys(acceptedFields)),
        JSON.stringify(Object.keys(reviewFields)),
        JSON.stringify(rejectedFields),
        revisionId,
        autoPromoted ? 1 : 0,
        now,
        0,
      );

    return {
      extraction_id: extractionId,
      master_id: masterId,
      fields_accepted: Object.keys(acceptedFields),
      fields_pending_review: Object.keys(reviewFields),
      fields_rejected: rejectedFields,
      metadata_revision_id: revisionId,
      auto_promoted: autoPromoted,
      created_at: now,
    };
  }

  /**
   * Evaluate fields based on confidence thresholds
   */
  private evaluateFields(
    metadata: Record<string, any>,
    confidenceScores: Record<string, number>,
    source: 'vision' | 'ocr',
  ): FieldConfidence[] {
    const decisions: FieldConfidence[] = [];

    for (const [field, value] of Object.entries(metadata)) {
      const confidence = confidenceScores[field] || 0.5; // Default to medium confidence if missing

      let decision: 'accept' | 'review' | 'reject';
      if (confidence >= CONFIDENCE_THRESHOLD_AUTO_ACCEPT) {
        decision = 'accept';
      } else if (confidence >= CONFIDENCE_THRESHOLD_REJECT) {
        decision = 'review';
      } else {
        decision = 'reject';
      }

      decisions.push({
        field,
        value,
        confidence,
        source,
        decision,
      });
    }

    return decisions;
  }

  /**
   * Promote metadata to master_assets.metadata_json
   */
  private promoteTomasterAssets(masterId: string, metadata: Record<string, any>): void {
    // Get existing metadata
    const existing: any = this.db
      .prepare(`SELECT metadata_json FROM master_assets WHERE master_id = ?`)
      .get(masterId);

    const existingMetadata = existing?.metadata_json ? JSON.parse(existing.metadata_json) : {};

    // Merge new metadata (new fields take precedence)
    const mergedMetadata = { ...existingMetadata, ...metadata };

    // Update master_assets
    this.db
      .prepare(`UPDATE master_assets SET metadata_json = ? WHERE master_id = ?`)
      .run(JSON.stringify(mergedMetadata), masterId);

    this.logger.info(
      {
        master_id: masterId,
        fields_updated: Object.keys(metadata).length,
      },
      'Metadata promoted to master_assets',
    );
  }

  /**
   * Filter confidence scores to only include specified fields
   */
  private filterConfidenceScores(
    allScores: Record<string, number>,
    fields: string[],
  ): Record<string, number> {
    const filtered: Record<string, number> = {};
    for (const field of fields) {
      if (allScores[field] !== undefined) {
        filtered[field] = allScores[field];
      }
    }
    return filtered;
  }

  /**
   * Record metadata extraction in database
   */
  private recordExtraction(
    masterId: string,
    sourceAnalysisId: string,
    sourceType: 'vision' | 'ocr',
    fieldDecisions: FieldConfidence[],
    revisionId: string | undefined,
    autoPromoted: boolean,
    processingMs: number,
  ): string {
    const extractionId = randomUUID();
    const now = new Date().toISOString();

    const acceptedFields = fieldDecisions.filter((d) => d.decision === 'accept').map((d) => d.field);
    const reviewFields = fieldDecisions.filter((d) => d.decision === 'review').map((d) => d.field);
    const rejectedFields = fieldDecisions.filter((d) => d.decision === 'reject').map((d) => d.field);

    this.db
      .prepare(
        `INSERT INTO metadata_extractions
        (extraction_id, master_id, source_type, vision_analysis_id, ocr_analysis_id,
         fields_accepted, fields_pending_review, fields_rejected, metadata_revision_id,
         auto_promoted, created_at, processing_ms)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        extractionId,
        masterId,
        sourceType,
        sourceType === 'vision' ? sourceAnalysisId : null,
        sourceType === 'ocr' ? sourceAnalysisId : null,
        JSON.stringify(acceptedFields),
        JSON.stringify(reviewFields),
        JSON.stringify(rejectedFields),
        revisionId,
        autoPromoted ? 1 : 0,
        now,
        processingMs,
      );

    return extractionId;
  }

  /**
   * Get extraction record
   */
  getExtraction(extractionId: string): ExtractionResult | null {
    const row: any = this.db
      .prepare(`SELECT * FROM metadata_extractions WHERE extraction_id = ?`)
      .get(extractionId);

    if (!row) return null;

    return {
      extraction_id: row.extraction_id,
      master_id: row.master_id,
      fields_accepted: JSON.parse(row.fields_accepted),
      fields_pending_review: JSON.parse(row.fields_pending_review),
      fields_rejected: JSON.parse(row.fields_rejected),
      metadata_revision_id: row.metadata_revision_id,
      auto_promoted: row.auto_promoted === 1,
      created_at: row.created_at,
    };
  }

  /**
   * Get extractions for a master asset
   */
  getExtractions(masterId: string): ExtractionResult[] {
    const rows: any[] = this.db
      .prepare(
        `SELECT * FROM metadata_extractions
        WHERE master_id = ?
        ORDER BY created_at DESC`,
      )
      .all(masterId);

    return rows.map((row) => ({
      extraction_id: row.extraction_id,
      master_id: row.master_id,
      fields_accepted: JSON.parse(row.fields_accepted),
      fields_pending_review: JSON.parse(row.fields_pending_review),
      fields_rejected: JSON.parse(row.fields_rejected),
      metadata_revision_id: row.metadata_revision_id,
      auto_promoted: row.auto_promoted === 1,
      created_at: row.created_at,
    }));
  }

  /**
   * Get statistics on metadata extraction
   */
  getStats(days: number = 30): {
    total_extractions: number;
    auto_promoted_count: number;
    avg_fields_accepted: number;
    avg_fields_pending_review: number;
    avg_fields_rejected: number;
    by_source: Record<string, number>;
  } {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const stats: any = this.db
      .prepare(
        `SELECT
          COUNT(*) as total,
          SUM(auto_promoted) as auto_promoted,
          AVG(json_array_length(fields_accepted)) as avg_accepted,
          AVG(json_array_length(fields_pending_review)) as avg_pending,
          AVG(json_array_length(fields_rejected)) as avg_rejected
        FROM metadata_extractions
        WHERE created_at >= ?`,
      )
      .get(since);

    const bySource: any[] = this.db
      .prepare(
        `SELECT source_type, COUNT(*) as count
        FROM metadata_extractions
        WHERE created_at >= ?
        GROUP BY source_type`,
      )
      .all(since);

    const sourceMap: Record<string, number> = {};
    for (const row of bySource) {
      sourceMap[row.source_type] = row.count;
    }

    return {
      total_extractions: stats.total || 0,
      auto_promoted_count: stats.auto_promoted || 0,
      avg_fields_accepted: stats.avg_accepted ?? 0,
      avg_fields_pending_review: stats.avg_pending ?? 0,
      avg_fields_rejected: stats.avg_rejected ?? 0,
      by_source: sourceMap,
    };
  }
}

export default MetadataExtractorService;
