/**
 * Chroma Master Studio (CMS) Metadata Service
 *
 * Legacy compatibility:
 * - File/class names retain `aiMetadata*` for now
 * - Canonical module naming is CMS
 *
 * Orchestrates the full metadata pipeline:
 * 1. Vision analysis (style, subject, medium, quality signals)
 * 2. OCR extraction (text, structured data)
 * 3. Quality scoring (composite quality score)
 * 4. Metadata extraction (auto-populate master_assets.metadata_json)
 *
 * This service is triggered automatically when a capture session is approved.
 */

import type { VisionAnalysisService } from './visionAnalysis.js';
import type { QualityScoringService } from './qualityScoring.js';
import type { MetadataExtractorService } from './metadataExtractor.js';

export interface AIPipelineResult {
  master_id: string;
  vision_analysis_id?: string;
  ocr_analysis_id?: string;
  quality_score_id?: string;
  metadata_extraction_id?: string;
  quality_score?: number;
  auto_promoted: boolean;
  errors: string[];
  processing_time_ms: number;
}

export class AIMetadataService {
  constructor(
    private db: any,
    private visionService: VisionAnalysisService,
    private qualityScoring: QualityScoringService,
    private metadataExtractor: MetadataExtractorService,
    private logger?: any,
  ) {
    this.logger = logger || console;
  }

  /**
   * Process full AI metadata pipeline for a master asset
   */
  async processFullPipeline(masterId: string, actorPersonId: string): Promise<AIPipelineResult> {
    const startTime = Date.now();
    const errors: string[] = [];

    let visionAnalysisId: string | undefined;
    let ocrAnalysisId: string | undefined;
    let qualityScoreId: string | undefined;
    let metadataExtractionId: string | undefined;
    let qualityScore: number | undefined;
    let autoPromoted = false;

    this.logger.info({ master_id: masterId }, 'Starting AI metadata pipeline');

    try {
      // Step 1: Get master asset and find latest capture file
      const masterAsset: any = this.db
        .prepare(`SELECT * FROM master_assets WHERE master_id = ?`)
        .get(masterId);

      if (!masterAsset) {
        throw new Error(`Master asset ${masterId} not found`);
      }

      // Find the analysis image file (usually the highest resolution derivative)
      const imageFile: any = this.db
        .prepare(
          `
          SELECT mf.*
          FROM media_files mf
          JOIN image_derivatives id ON mf.file_id = id.output_file_id
          WHERE id.master_id = ? AND id.derivative_type = 'analysis'
          ORDER BY id.created_at DESC
          LIMIT 1
        `,
        )
        .get(masterId);

      if (!imageFile) {
        errors.push('No analysis image derivative found');
        // Try to find any image file for this master
        const anyImageFile: any = this.db
          .prepare(
            `
            SELECT mf.*
            FROM media_files mf
            JOIN image_derivatives id ON mf.file_id = id.output_file_id
            WHERE id.master_id = ?
            ORDER BY id.created_at DESC
            LIMIT 1
          `,
          )
          .get(masterId);

        if (!anyImageFile) {
          throw new Error('No image files found for master asset');
        }
      }

      const fileToAnalyze = imageFile || this.db
        .prepare(
          `
          SELECT mf.*
          FROM media_files mf
          JOIN image_derivatives id ON mf.file_id = id.output_file_id
          WHERE id.master_id = ?
          ORDER BY id.created_at DESC
          LIMIT 1
        `,
        )
        .get(masterId);

      // Step 2: Vision Analysis
      try {
        visionAnalysisId = await this.visionService.analyzeImage(
          masterId,
          fileToAnalyze.file_id,
          fileToAnalyze.file_path,
        );
        this.logger.info({ master_id: masterId, analysis_id: visionAnalysisId }, 'Vision analysis complete');
      } catch (error: any) {
        errors.push(`Vision analysis failed: ${error.message}`);
        this.logger.error({ master_id: masterId, error: error.message }, 'Vision analysis failed');
      }

      // Step 3: Quality Scoring (if vision analysis succeeded)
      if (visionAnalysisId) {
        try {
          const qualityResult = this.qualityScoring.scoreFromVisionAnalysis(
            masterId,
            visionAnalysisId,
            null, // metadata_revision_id
            actorPersonId,
          );
          qualityScoreId = qualityResult.score_id;
          qualityScore = qualityResult.quality_score;
          this.logger.info(
            { master_id: masterId, quality_score: qualityScore.toFixed(3) },
            'Quality score calculated',
          );
        } catch (error: any) {
          errors.push(`Quality scoring failed: ${error.message}`);
          this.logger.error({ master_id: masterId, error: error.message }, 'Quality scoring failed');
        }
      }

      // Step 4: OCR Extraction (if text is expected)
      // Note: OCR service would need to be implemented separately
      // For now, we'll skip this step if no OCR service is available

      // Step 5: Metadata Extraction (if vision analysis succeeded)
      if (visionAnalysisId) {
        try {
          const extractionResult = this.metadataExtractor.extractFromVision(
            masterId,
            visionAnalysisId,
            actorPersonId,
          );
          metadataExtractionId = extractionResult.extraction_id;
          autoPromoted = extractionResult.auto_promoted;

          this.logger.info(
            {
              master_id: masterId,
              extraction_id: metadataExtractionId,
              fields_accepted: extractionResult.fields_accepted.length,
              fields_pending: extractionResult.fields_pending_review.length,
              auto_promoted: autoPromoted,
            },
            'Metadata extraction complete',
          );
        } catch (error: any) {
          errors.push(`Metadata extraction failed: ${error.message}`);
          this.logger.error({ master_id: masterId, error: error.message }, 'Metadata extraction failed');
        }
      }

      const processingTimeMs = Date.now() - startTime;

      this.logger.info(
        {
          master_id: masterId,
          processing_time_ms: processingTimeMs,
          vision_analysis: !!visionAnalysisId,
          quality_score: qualityScore?.toFixed(3),
          metadata_extracted: !!metadataExtractionId,
          auto_promoted: autoPromoted,
          errors: errors.length,
        },
        'AI metadata pipeline complete',
      );

      return {
        master_id: masterId,
        vision_analysis_id: visionAnalysisId,
        ocr_analysis_id: ocrAnalysisId,
        quality_score_id: qualityScoreId,
        metadata_extraction_id: metadataExtractionId,
        quality_score: qualityScore,
        auto_promoted: autoPromoted,
        errors,
        processing_time_ms: processingTimeMs,
      };
    } catch (error: any) {
      errors.push(`Pipeline failed: ${error.message}`);
      this.logger.error(
        { master_id: masterId, error: error.message, stack: error.stack },
        'AI metadata pipeline failed',
      );

      return {
        master_id: masterId,
        vision_analysis_id: visionAnalysisId,
        ocr_analysis_id: ocrAnalysisId,
        quality_score_id: qualityScoreId,
        metadata_extraction_id: metadataExtractionId,
        quality_score: qualityScore,
        auto_promoted: false,
        errors,
        processing_time_ms: Date.now() - startTime,
      };
    }
  }

  /**
   * Reprocess metadata for an existing master asset
   */
  async reprocessMetadata(masterId: string, actorPersonId: string): Promise<AIPipelineResult> {
    // Same as processFullPipeline, but explicitly for reprocessing
    return this.processFullPipeline(masterId, actorPersonId);
  }

  /**
   * Get pipeline status for a master asset
   */
  getPipelineStatus(masterId: string): {
    has_vision_analysis: boolean;
    has_ocr_analysis: boolean;
    has_quality_score: boolean;
    has_metadata_extraction: boolean;
    quality_score?: number;
    auto_promoted: boolean;
    latest_extraction_created_at?: string;
  } {
    // Check vision analysis
    const visionAnalysis: any = this.db
      .prepare(
        `SELECT analysis_id FROM vision_analysis WHERE master_id = ? ORDER BY analyzed_at DESC LIMIT 1`,
      )
      .get(masterId);

    // Check OCR analysis
    const ocrAnalysis: any = this.db
      .prepare(`SELECT analysis_id FROM ocr_extraction WHERE master_id = ? ORDER BY extracted_at DESC LIMIT 1`)
      .get(masterId);

    // Check quality score
    const qualityScoreRow: any = this.db
      .prepare(`SELECT quality_score FROM master_assets WHERE master_id = ?`)
      .get(masterId);

    // Check metadata extraction
    const extraction: any = this.db
      .prepare(
        `SELECT extraction_id, auto_promoted, created_at
        FROM metadata_extractions
        WHERE master_id = ?
        ORDER BY created_at DESC
        LIMIT 1`,
      )
      .get(masterId);

    return {
      has_vision_analysis: !!visionAnalysis,
      has_ocr_analysis: !!ocrAnalysis,
      has_quality_score: qualityScoreRow?.quality_score !== null,
      has_metadata_extraction: !!extraction,
      quality_score: qualityScoreRow?.quality_score,
      auto_promoted: extraction?.auto_promoted === 1,
      latest_extraction_created_at: extraction?.created_at,
    };
  }
}

export default AIMetadataService;
