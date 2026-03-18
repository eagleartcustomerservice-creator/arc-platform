import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import ImageDerivativeService from '../services/imageDerivative.js';
import VisionAnalysisService from '../services/visionAnalysis.js';
import OCRExtractionService from '../services/ocrExtraction.js';
import EmbeddingGenerationService from '../services/embeddingGeneration.js';
import HybridSearchService from '../services/hybridSearch.js';
import MetadataRevisionService from '../services/metadataRevision.js';
import { checkBudget, recordUsage, enforceConfidence } from '../services/aiCostControl.js';
import {
  sendOk,
  sendNotFound,
  sendBadRequest,
  sendError,
  HttpError,
  toHttpError,
  ERROR_CODES,
} from '../utils/response.js';
import { certifyRevisionSchema, rejectRevisionSchema } from '../schemas/aiMetadata.js';

/**
 * Chroma Master Studio (CMS) Routes
 *
 * Legacy compatibility:
 * - Path namespace remains `/ai-metadata/*`
 * - Canonical module naming is CMS
 *
 * Endpoints for:
 * - Image derivative generation
 * - Vision analysis
 * - OCR text extraction
 * - Embedding generation
 * - Hybrid search
 * - Metadata QC workflow
 */

export default async function aiMetadataRoutes(fastify: FastifyInstance) {
  const db = (fastify as any).db;
  const logger = fastify.log;

  // Initialize services
  const storageDir = process.env.UPLOAD_DIR || './uploads';
  const openaiKey = process.env.OPENAI_API_KEY;

  const derivativeService = new ImageDerivativeService(db, storageDir, logger);
  const visionService = new VisionAnalysisService(db, openaiKey!, logger);
  const ocrService = new OCRExtractionService(db, logger);
  const embeddingService = new EmbeddingGenerationService(db, logger, openaiKey);
  const searchService = new HybridSearchService(db, embeddingService, logger);
  const metadataService = new MetadataRevisionService(db, logger);

  // Initialize FTS on startup
  searchService.initializeFTS();

  /**
   * POST /ai-metadata/derivatives/:masterId
   * Generate all derivatives for an asset
   */
  fastify.post(
    '/ai-metadata/derivatives/:masterId',
    async (request: FastifyRequest<{ Params: { masterId: string } }>, reply: FastifyReply) => {
      const { masterId } = request.params;

      // Get source file
      const sourceFile: any = db
        .prepare(
          `
      SELECT mf.*
      FROM media_files mf
      INNER JOIN master_asset_media ma ON mf.file_id = ma.file_id
      WHERE ma.master_id = ?
        AND ma.media_role = 'primary'
      LIMIT 1
    `,
        )
        .get(masterId);

      if (!sourceFile) {
        return sendNotFound(reply, 'Source file not found');
      }

      try {
        const derivatives = await derivativeService.generateAllDerivatives(
          masterId,
          sourceFile.file_id,
          sourceFile.file_path,
        );

        return sendOk(reply, {
          master_id: masterId,
          derivatives,
        });
      } catch (err: any) {
        logger.error({ error: err.message, master_id: masterId }, 'Failed to generate derivatives');
        throw toHttpError(err);
      }
    },
  );

  /**
   * GET /ai-metadata/derivatives/:masterId
   * Get all derivatives for an asset
   */
  fastify.get(
    '/ai-metadata/derivatives/:masterId',
    async (request: FastifyRequest<{ Params: { masterId: string } }>, reply: FastifyReply) => {
      const { masterId } = request.params;

      try {
        const derivatives = derivativeService.getAllDerivatives(masterId);
        return sendOk(reply, { master_id: masterId, derivatives });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Failed to get derivatives');
        throw toHttpError(err);
      }
    },
  );

  /**
   * POST /ai-metadata/vision/:masterId
   * Run vision analysis on an asset
   */
  fastify.post(
    '/ai-metadata/vision/:masterId',
    async (request: FastifyRequest<{ Params: { masterId: string } }>, reply: FastifyReply) => {
      const { masterId } = request.params;

      if (!openaiKey) {
        return sendBadRequest(reply, 'OpenAI API key not configured');
      }

      // Budget gate — check AI spend before calling OpenAI
      const personId = (request as any).actor?.sub || 'anonymous';
      try {
        const budget = checkBudget(db, personId);
        if (!budget.allowed) {
          throw new HttpError(429, ERROR_CODES.RATE_LIMIT_EXCEEDED, budget.reason ?? 'AI budget exceeded');
        }
      } catch (budgetErr) {
        if (budgetErr instanceof HttpError) throw budgetErr;
        // Budget tables may not exist in older schemas — allow gracefully
      }

      // Get analysis derivative (1024px for AI)
      const analysisImage = derivativeService.getDerivative(masterId, 'analysis');

      if (!analysisImage) {
        return sendNotFound(reply, 'Analysis derivative not found. Generate derivatives first.');
      }

      try {
        const analysisId = await visionService.analyzeImage(masterId, analysisImage.file_id, analysisImage.file_path);

        const analysis = visionService.getAnalysis(masterId);

        // Convert to metadata and create AI revision
        const metadata = visionService.visionToMetadata(analysisId);
        const confidenceScores = visionService.getConfidenceScores(analysisId);

        // Record AI usage cost (vision analysis ≈ $0.02 per call)
        try {
          recordUsage(db, {
            personId,
            service: 'vision',
            model: 'gpt-4o',
            costUsd: 0.02,
            masterId,
          });
        } catch {
          // Usage tables may not exist — non-blocking
        }

        // Confidence gates (advisory — included in response, not blocking)
        let confidenceGates: { passed: boolean; failures: string[]; threshold: number } | undefined;
        try {
          confidenceGates = enforceConfidence(confidenceScores || {});
        } catch {
          // Non-blocking
        }

        const revisionId = metadataService.createAIMetadata(masterId, metadata, {
          source: 'ai_vision',
          confidenceScores,
        });

        return sendOk(reply, {
          master_id: masterId,
          analysis_id: analysisId,
          revision_id: revisionId,
          analysis,
          metadata,
          confidence_gates: confidenceGates,
        });
      } catch (err: any) {
        logger.error({ error: err.message, master_id: masterId }, 'Vision analysis failed');
        throw toHttpError(err);
      }
    },
  );

  /**
   * GET /ai-metadata/vision/:masterId
   * Get vision analysis for an asset
   */
  fastify.get(
    '/ai-metadata/vision/:masterId',
    async (request: FastifyRequest<{ Params: { masterId: string } }>, reply: FastifyReply) => {
      const { masterId } = request.params;

      try {
        const analysis = visionService.getAnalysis(masterId);

        if (!analysis) {
          return sendNotFound(reply, 'Vision analysis not found');
        }

        return sendOk(reply, { master_id: masterId, analysis });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Failed to get vision analysis');
        throw toHttpError(err);
      }
    },
  );

  /**
   * POST /ai-metadata/ocr/:masterId
   * Run OCR extraction on an asset
   */
  fastify.post(
    '/ai-metadata/ocr/:masterId',
    async (
      request: FastifyRequest<{
        Params: { masterId: string };
        Querystring: { language?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const { masterId } = request.params;
      const { language = 'eng' } = request.query;

      // Get web derivative for OCR
      const webImage = derivativeService.getDerivative(masterId, 'web');

      if (!webImage) {
        return sendNotFound(reply, 'Web derivative not found. Generate derivatives first.');
      }

      try {
        const extractionId = await ocrService.extractText(masterId, webImage.file_id, webImage.file_path, language);

        const extraction = ocrService.getExtraction(masterId);

        // Convert to metadata and create AI revision (if text found)
        if (extraction && extraction.full_text && extraction.full_text.length > 0) {
          const metadata = ocrService.ocrToMetadata(extractionId);

          const revisionId = metadataService.createAIMetadata(masterId, metadata, {
            source: 'ai_ocr',
            confidenceScores: { ocr_text: extraction.confidence ?? 0 },
          });

          return sendOk(reply, {
            master_id: masterId,
            extraction_id: extractionId,
            revision_id: revisionId,
            extraction,
            metadata,
          });
        }

        return sendOk(reply, {
          master_id: masterId,
          extraction_id: extractionId,
          extraction,
        });
      } catch (err: any) {
        logger.error({ error: err.message, master_id: masterId }, 'OCR extraction failed');
        throw toHttpError(err);
      }
    },
  );

  /**
   * GET /ai-metadata/ocr/:masterId
   * Get OCR extraction for an asset
   */
  fastify.get(
    '/ai-metadata/ocr/:masterId',
    async (request: FastifyRequest<{ Params: { masterId: string } }>, reply: FastifyReply) => {
      const { masterId } = request.params;

      try {
        const extraction = ocrService.getExtraction(masterId);

        if (!extraction) {
          return sendNotFound(reply, 'OCR extraction not found');
        }

        return sendOk(reply, { master_id: masterId, extraction });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Failed to get OCR extraction');
        throw toHttpError(err);
      }
    },
  );

  /**
   * POST /ai-metadata/embeddings/:masterId
   * Generate embedding for an asset
   */
  fastify.post(
    '/ai-metadata/embeddings/:masterId',
    async (
      request: FastifyRequest<{
        Params: { masterId: string };
        Querystring: { model?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const { masterId } = request.params;
      const { model = 'openai-embedding-3-small' } = request.query;

      if (!openaiKey) {
        return sendBadRequest(reply, 'OpenAI API key not configured');
      }

      // Get analysis derivative
      const analysisImage = derivativeService.getDerivative(masterId, 'analysis');

      if (!analysisImage) {
        return sendNotFound(reply, 'Analysis derivative not found. Generate derivatives first.');
      }

      try {
        const embeddingId = await embeddingService.generateEmbedding(
          masterId,
          analysisImage.file_id,
          analysisImage.file_path,
          model as any,
        );

        return sendOk(reply, {
          master_id: masterId,
          embedding_id: embeddingId,
          model,
        });
      } catch (err: any) {
        logger.error({ error: err.message, master_id: masterId }, 'Embedding generation failed');
        throw toHttpError(err);
      }
    },
  );

  /**
   * POST /ai-metadata/process/:masterId
   * Run full AI pipeline (derivatives + vision + OCR + embeddings)
   */
  fastify.post(
    '/ai-metadata/process/:masterId',
    async (request: FastifyRequest<{ Params: { masterId: string } }>, reply: FastifyReply) => {
      const { masterId } = request.params;

      // Get source file
      const sourceFile: any = db
        .prepare(
          `
      SELECT mf.*
      FROM media_files mf
      INNER JOIN master_asset_media ma ON mf.file_id = ma.file_id
      WHERE ma.master_id = ?
        AND ma.media_role = 'primary'
      LIMIT 1
    `,
        )
        .get(masterId);

      if (!sourceFile) {
        return sendNotFound(reply, 'Source file not found');
      }

      try {
        const results: any = {
          master_id: masterId,
          steps: {},
        };

        // Step 1: Generate derivatives
        logger.info({ master_id: masterId }, 'Step 1: Generating derivatives');
        results.steps.derivatives = await derivativeService.generateAllDerivatives(
          masterId,
          sourceFile.file_id,
          sourceFile.file_path,
        );

        // Step 2: Vision analysis (if OpenAI configured)
        const pipelinePersonId = (request as any).actor?.sub || 'anonymous';
        if (openaiKey) {
          try {
            // Budget gate
            let budgetOk = true;
            try {
              const budget = checkBudget(db, pipelinePersonId);
              if (!budget.allowed) {
                budgetOk = false;
                results.steps.vision = {
                  error: 'AI_BUDGET_EXCEEDED',
                  remaining_usd: budget.remaining_usd,
                };
              }
            } catch {
              /* budget tables may not exist */
            }

            if (budgetOk) {
              logger.info({ master_id: masterId }, 'Step 2: Running vision analysis');
              const analysisImage = derivativeService.getDerivative(masterId, 'analysis');

              const analysisId = await visionService.analyzeImage(
                masterId,
                analysisImage.file_id,
                analysisImage.file_path,
              );

              const metadata = visionService.visionToMetadata(analysisId);
              const confidenceScores = visionService.getConfidenceScores(analysisId);

              // Record usage
              try {
                recordUsage(db, {
                  personId: pipelinePersonId,
                  service: 'vision',
                  model: 'gpt-4o',
                  costUsd: 0.02,
                  masterId,
                });
              } catch {
                /* non-blocking */
              }

              const revisionId = metadataService.createAIMetadata(masterId, metadata, {
                source: 'ai_vision',
                confidenceScores,
              });

              // Advisory confidence gates
              let confidenceGates;
              try {
                confidenceGates = enforceConfidence(confidenceScores || {});
              } catch {
                /* */
              }

              results.steps.vision = {
                analysis_id: analysisId,
                revision_id: revisionId,
                confidence_gates: confidenceGates,
              };
            }
          } catch (err: any) {
            logger.warn({ error: err.message }, 'Vision analysis failed, continuing');
            results.steps.vision = { error: err.message };
          }
        }

        // Step 3: OCR extraction
        try {
          logger.info({ master_id: masterId }, 'Step 3: Running OCR extraction');
          const webImage = derivativeService.getDerivative(masterId, 'web');

          const extractionId = await ocrService.extractText(masterId, webImage.file_id, webImage.file_path);

          results.steps.ocr = { extraction_id: extractionId };
        } catch (err: any) {
          logger.warn({ error: err.message }, 'OCR extraction failed, continuing');
          results.steps.ocr = { error: err.message };
        }

        // Step 4: Generate embeddings (if OpenAI configured)
        if (openaiKey) {
          try {
            logger.info({ master_id: masterId }, 'Step 4: Generating embeddings');
            const analysisImage = derivativeService.getDerivative(masterId, 'analysis');

            const embeddingId = await embeddingService.generateEmbedding(
              masterId,
              analysisImage.file_id,
              analysisImage.file_path,
            );

            results.steps.embeddings = { embedding_id: embeddingId };
          } catch (err: any) {
            logger.warn({ error: err.message }, 'Embedding generation failed, continuing');
            results.steps.embeddings = { error: err.message };
          }
        }

        logger.info({ master_id: masterId }, 'AI pipeline completed');

        return sendOk(reply, results);
      } catch (err: any) {
        logger.error({ error: err.message, master_id: masterId }, 'AI pipeline failed');
        throw toHttpError(err);
      }
    },
  );

  /**
   * GET /ai-metadata/search
   * Hybrid search (keyword + visual)
   */
  fastify.get(
    '/ai-metadata/search',
    async (
      request: FastifyRequest<{
        Querystring: {
          q?: string;
          similar_to?: string;
          limit?: number;
          offset?: number;
          lexical_weight?: number;
          vector_weight?: number;
          creator_id?: string;
          medium?: string;
          year_min?: number;
          year_max?: number;
          style?: string;
        };
      }>,
      reply: FastifyReply,
    ) => {
      const {
        q,
        similar_to,
        limit = 50,
        offset = 0,
        lexical_weight,
        vector_weight,
        creator_id,
        medium,
        year_min,
        year_max,
        style,
      } = request.query;

      if (!q && !similar_to) {
        return sendBadRequest(reply, 'Either q or similar_to must be provided');
      }

      try {
        const options = {
          limit,
          offset,
          lexicalWeight: lexical_weight,
          vectorWeight: vector_weight,
          filters: {
            creator_id,
            medium,
            year_min,
            year_max,
            style,
          },
        };

        let results;

        if (q && similar_to) {
          // Hybrid search
          results = searchService.hybridSearch(q, similar_to, options);
        } else if (q) {
          // Keyword search
          results = searchService.keywordSearch(q, options);
        } else {
          // Visual similarity search
          results = searchService.similaritySearch(similar_to!, options);
        }

        return sendOk(reply, {
          query: { q, similar_to },
          total: results.length,
          results,
        });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Search failed');
        throw toHttpError(err);
      }
    },
  );

  /**
   * GET /ai-metadata/search/facets
   * Get facets for search filters
   */
  fastify.get(
    '/ai-metadata/search/facets',
    async (request: FastifyRequest<{ Querystring: { q?: string } }>, reply: FastifyReply) => {
      const { q } = request.query;

      try {
        const facets = searchService.getFacets(q);
        return sendOk(reply, { facets });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Failed to get facets');
        throw toHttpError(err);
      }
    },
  );

  /**
   * GET /ai-metadata/metadata/:masterId/revisions
   * Get all metadata revisions for an asset
   */
  fastify.get(
    '/ai-metadata/metadata/:masterId/revisions',
    async (request: FastifyRequest<{ Params: { masterId: string } }>, reply: FastifyReply) => {
      const { masterId } = request.params;

      try {
        const revisions = metadataService.getRevisionHistory(masterId);
        return sendOk(reply, { master_id: masterId, revisions });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Failed to get revisions');
        throw toHttpError(err);
      }
    },
  );

  /**
   * POST /ai-metadata/metadata/:masterId/certify/:revisionId
   * Certify a metadata revision
   */
  fastify.post(
    '/ai-metadata/metadata/:masterId/certify/:revisionId',
    { schema: { body: certifyRevisionSchema } },
    async (
      request: FastifyRequest<{
        Params: { masterId: string; revisionId: string };
        Body: { certified_by: string };
      }>,
      reply: FastifyReply,
    ) => {
      const { masterId, revisionId } = request.params;
      const { certified_by } = request.body;

      try {
        metadataService.certifyRevision(revisionId, certified_by);

        return sendOk(reply, {
          master_id: masterId,
          revision_id: revisionId,
          status: 'certified',
        });
      } catch (err: any) {
        const message = err?.message ?? String(err);
        if (/not found/i.test(message)) {
          return sendError(reply, 404, 'REVISION_NOT_FOUND', message);
        }
        if (/already certified/i.test(message)) {
          return sendError(reply, 409, 'REVISION_ALREADY_CERTIFIED', message);
        }

        logger.error({ error: message }, 'Failed to certify revision');
        throw toHttpError(err);
      }
    },
  );

  /**
   * POST /ai-metadata/metadata/:masterId/reject/:revisionId
   * Reject a metadata revision
   */
  fastify.post(
    '/ai-metadata/metadata/:masterId/reject/:revisionId',
    { schema: { body: rejectRevisionSchema } },
    async (
      request: FastifyRequest<{
        Params: { masterId: string; revisionId: string };
        Body: { rejected_by: string; reason?: string };
      }>,
      reply: FastifyReply,
    ) => {
      const { masterId, revisionId } = request.params;
      const { rejected_by, reason } = request.body;

      try {
        const rejectionReason =
          reason && reason.trim().length > 0 ? `Rejected by ${rejected_by}: ${reason}` : `Rejected by ${rejected_by}`;
        metadataService.rejectRevision(revisionId, rejectionReason);

        return sendOk(reply, {
          master_id: masterId,
          revision_id: revisionId,
          status: 'rejected',
        });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Failed to reject revision');
        throw toHttpError(err);
      }
    },
  );

  /**
   * GET /ai-metadata/stats
   * Get AI metadata engine statistics
   */
  fastify.get('/ai-metadata/stats', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const stats = {
        derivatives: derivativeService.getDerivativeStats(),
        vision: visionService.getAnalysisStats(),
        ocr: ocrService.getOCRStats(),
        embeddings: embeddingService.getEmbeddingStats(),
      };

      return sendOk(reply, { stats });
    } catch (err: any) {
      logger.error({ error: err.message }, 'Failed to get stats');
      throw toHttpError(err);
    }
  });
}
