/**
 * ML Modules Routes
 *
 * Exposes REST endpoints for the 4 ML starter-set modules:
 * 1. Preflight Risk Scoring
 * 2. Defect Detection Light
 * 3. Turnaround Time Prediction
 * 4. Recommendation Engine
 *
 * All ML outputs are recommendations — the policy/state machine decides acceptance.
 */

import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { PreflightRiskScoringService } from '../services/preflightRiskScoring.js';
import { DefectDetectionService } from '../services/defectDetection.js';
import { TurnaroundPredictionService } from '../services/turnaroundPrediction.js';
import { RecommendationEngineService } from '../services/recommendationEngine.js';
import { MlModelStore } from '../services/mlModelStore.js';

const mlModulesRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const logger = fastify.log;

  const preflight = new PreflightRiskScoringService(db, logger);
  const defect = new DefectDetectionService(db, logger);
  const turnaround = new TurnaroundPredictionService(db, logger);
  const recommendations = new RecommendationEngineService(db, logger);

  // ═══════════════════════════════════════════════════════════════
  // PREFLIGHT RISK SCORING
  // ═══════════════════════════════════════════════════════════════

  /**
   * POST /ml/preflight/:queue_id/score
   * Score a print queue item for risk before printing.
   */
  fastify.post(
    '/ml/preflight/:queue_id/score',
    async (request: FastifyRequest<{ Params: { queue_id: string } }>, reply) => {
      try {
        const result = preflight.scoreJob(request.params.queue_id);
        return reply.code(200).send(result);
      } catch (err: any) {
        logger.error({ error: err.message, queue_id: request.params.queue_id }, 'Preflight risk scoring failed');
        return reply.code(err.message.includes('not found') ? 404 : 500).send({
          error: err.message,
        });
      }
    },
  );

  /**
   * GET /ml/preflight/:queue_id
   * Get the latest risk score for a queue item.
   */
  fastify.get('/ml/preflight/:queue_id', async (request: FastifyRequest<{ Params: { queue_id: string } }>, reply) => {
    const result = preflight.getScore(request.params.queue_id);
    if (!result) return reply.code(404).send({ error: 'No risk score found' });
    return reply.code(200).send(result);
  });

  /**
   * GET /ml/preflight/order/:order_id
   * Get all risk scores for an order.
   */
  fastify.get(
    '/ml/preflight/order/:order_id',
    async (request: FastifyRequest<{ Params: { order_id: string } }>, reply) => {
      const results = preflight.getScoresByOrder(request.params.order_id);
      return reply.code(200).send({ items: results, total: results.length });
    },
  );

  /**
   * GET /ml/preflight/stats
   * Get aggregate preflight risk statistics.
   */
  fastify.get('/ml/preflight/stats', async (request: FastifyRequest<{ Querystring: { days?: string } }>, reply) => {
    const days = parseInt((request.query as any)?.days || '30');
    const stats = preflight.getStats(days);
    return reply.code(200).send(stats);
  });

  // ═══════════════════════════════════════════════════════════════
  // DEFECT DETECTION LIGHT
  // ═══════════════════════════════════════════════════════════════

  /**
   * POST /ml/defect/:qc_id/classify
   * Classify a QC failure into defect categories.
   */
  fastify.post('/ml/defect/:qc_id/classify', async (request: FastifyRequest<{ Params: { qc_id: string } }>, reply) => {
    try {
      const result = defect.classifyDefect(request.params.qc_id);
      return reply.code(200).send(result);
    } catch (err: any) {
      logger.error({ error: err.message, qc_id: request.params.qc_id }, 'Defect classification failed');
      return reply.code(err.message.includes('not found') ? 404 : 500).send({
        error: err.message,
      });
    }
  });

  /**
   * GET /ml/defect/:qc_id
   * Get defect classification for a QC report.
   */
  fastify.get('/ml/defect/:qc_id', async (request: FastifyRequest<{ Params: { qc_id: string } }>, reply) => {
    const result = defect.getClassification(request.params.qc_id);
    if (!result) return reply.code(404).send({ error: 'No classification found' });
    return reply.code(200).send(result);
  });

  /**
   * GET /ml/defect/trend
   * Get defect trends over time.
   */
  fastify.get(
    '/ml/defect/trend',
    async (request: FastifyRequest<{ Querystring: { category?: string; days?: string } }>, reply) => {
      const q = request.query as any;
      const trend = defect.getTrend(q?.category, parseInt(q?.days || '90'));
      return reply.code(200).send({ items: trend });
    },
  );

  /**
   * GET /ml/defect/stats
   * Get aggregate defect statistics.
   */
  fastify.get('/ml/defect/stats', async (request: FastifyRequest<{ Querystring: { days?: string } }>, reply) => {
    const days = parseInt((request.query as any)?.days || '30');
    const stats = defect.getStats(days);
    return reply.code(200).send(stats);
  });

  // ═══════════════════════════════════════════════════════════════
  // TURNAROUND TIME PREDICTION
  // ═══════════════════════════════════════════════════════════════

  /**
   * POST /ml/turnaround/:queue_id/predict
   * Predict turnaround time for a print queue item.
   */
  fastify.post(
    '/ml/turnaround/:queue_id/predict',
    async (request: FastifyRequest<{ Params: { queue_id: string } }>, reply) => {
      try {
        const result = turnaround.predict(request.params.queue_id);
        return reply.code(200).send(result);
      } catch (err: any) {
        logger.error({ error: err.message, queue_id: request.params.queue_id }, 'Turnaround prediction failed');
        return reply.code(err.message.includes('not found') ? 404 : 500).send({
          error: err.message,
        });
      }
    },
  );

  /**
   * POST /ml/turnaround/:queue_id/actual
   * Record actual completion time for model accuracy tracking.
   */
  fastify.post(
    '/ml/turnaround/:queue_id/actual',
    async (request: FastifyRequest<{ Params: { queue_id: string }; Body: { actual_hours: number } }>, reply) => {
      const body = request.body as any;
      if (!body?.actual_hours || typeof body.actual_hours !== 'number') {
        return reply.code(400).send({ error: 'actual_hours (number) is required' });
      }
      turnaround.recordActual(request.params.queue_id, body.actual_hours);
      return reply.code(200).send({ ok: true });
    },
  );

  /**
   * GET /ml/turnaround/:queue_id
   * Get turnaround prediction for a queue item.
   */
  fastify.get('/ml/turnaround/:queue_id', async (request: FastifyRequest<{ Params: { queue_id: string } }>, reply) => {
    const result = turnaround.getPrediction(request.params.queue_id);
    if (!result) return reply.code(404).send({ error: 'No prediction found' });
    return reply.code(200).send(result);
  });

  /**
   * GET /ml/turnaround/accuracy
   * Get model accuracy stats.
   */
  fastify.get('/ml/turnaround/accuracy', async (_request, reply) => {
    const accuracy = turnaround.getAccuracy();
    return reply.code(200).send(accuracy);
  });

  // ═══════════════════════════════════════════════════════════════
  // RECOMMENDATION ENGINE
  // ═══════════════════════════════════════════════════════════════

  /**
   * POST /ml/recommendations/interact
   * Record a user interaction for recommendation training.
   */
  fastify.post(
    '/ml/recommendations/interact',
    async (
      request: FastifyRequest<{
        Body: { person_id: string; master_id: string; interaction_type: string; session_id?: string };
      }>,
      reply,
    ) => {
      const body = request.body as any;
      if (!body?.person_id || !body?.master_id || !body?.interaction_type) {
        return reply.code(400).send({ error: 'person_id, master_id, and interaction_type are required' });
      }
      const id = recommendations.recordInteraction(
        body.person_id,
        body.master_id,
        body.interaction_type,
        body.session_id,
      );
      return reply.code(201).send({ interaction_id: id });
    },
  );

  /**
   * POST /ml/recommendations/:person_id/generate
   * Generate fresh personalized recommendations for a user.
   */
  fastify.post(
    '/ml/recommendations/:person_id/generate',
    async (request: FastifyRequest<{ Params: { person_id: string }; Querystring: { limit?: string } }>, reply) => {
      const limit = parseInt((request.query as any)?.limit || '20');
      const recs = recommendations.generateRecommendations(request.params.person_id, limit);
      return reply.code(200).send({ items: recs, total: recs.length });
    },
  );

  /**
   * GET /ml/recommendations/:person_id
   * Get cached recommendations for a user.
   */
  fastify.get(
    '/ml/recommendations/:person_id',
    async (request: FastifyRequest<{ Params: { person_id: string }; Querystring: { limit?: string } }>, reply) => {
      const limit = parseInt((request.query as any)?.limit || '20');
      const recs = recommendations.getCachedRecommendations(request.params.person_id, limit);
      return reply.code(200).send({ items: recs, total: recs.length });
    },
  );

  /**
   * GET /ml/recommendations/similar/:master_id
   * Get "People who viewed X also viewed" recommendations.
   */
  fastify.get(
    '/ml/recommendations/similar/:master_id',
    async (request: FastifyRequest<{ Params: { master_id: string }; Querystring: { limit?: string } }>, reply) => {
      const limit = parseInt((request.query as any)?.limit || '10');
      const recs = recommendations.getSimilarItems(request.params.master_id, limit);
      return reply.code(200).send({ items: recs, total: recs.length });
    },
  );

  /**
   * GET /ml/recommendations/stats
   * Get recommendation engine statistics.
   */
  fastify.get(
    '/ml/recommendations/stats',
    async (request: FastifyRequest<{ Querystring: { days?: string } }>, reply) => {
      const days = parseInt((request.query as any)?.days || '30');
      const stats = recommendations.getStats(days);
      return reply.code(200).send(stats);
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // SHARED ML RECOMMENDATIONS
  // ═══════════════════════════════════════════════════════════════

  /**
   * GET /ml/recommendations-log
   * Get the shared ML recommendations log across all modules.
   */
  fastify.get(
    '/ml/recommendations-log',
    async (
      request: FastifyRequest<{ Querystring: { module?: string; limit?: string; pending_only?: string } }>,
      reply,
    ) => {
      const q = request.query as any;
      const limit = parseInt(q?.limit || '50');
      const pendingOnly = q?.pending_only === 'true';

      let sql = `SELECT * FROM ml_recommendations`;
      const params: any[] = [];
      const conditions: string[] = [];

      if (q?.module) {
        conditions.push('module = ?');
        params.push(q.module);
      }
      if (pendingOnly) {
        conditions.push('accepted IS NULL');
      }

      if (conditions.length > 0) {
        sql += ' WHERE ' + conditions.join(' AND ');
      }
      sql += ' ORDER BY created_at DESC LIMIT ?';
      params.push(limit);

      const rows: any[] = db.prepare(sql).all(...params);
      const items = rows.map((row) => ({
        ...row,
        recommendation: JSON.parse(row.recommendation),
      }));

      return reply.code(200).send({ items, total: items.length });
    },
  );

  /**
   * POST /ml/recommendations-log/:id/accept
   * Accept or reject an ML recommendation (policy gate).
   */
  fastify.post(
    '/ml/recommendations-log/:id/accept',
    async (
      request: FastifyRequest<{
        Params: { id: string };
        Body: { accepted: boolean; accepted_by?: string };
      }>,
      reply,
    ) => {
      const body = request.body as any;
      if (typeof body?.accepted !== 'boolean') {
        return reply.code(400).send({ error: 'accepted (boolean) is required' });
      }

      const result = db
        .prepare(
          `
      UPDATE ml_recommendations
      SET accepted = ?, accepted_by = ?, accepted_at = datetime('now')
      WHERE recommendation_id = ?
    `,
        )
        .run(body.accepted ? 1 : 0, body.accepted_by || 'operator', request.params.id);

      if (result.changes === 0) {
        return reply.code(404).send({ error: 'Recommendation not found' });
      }

      return reply.code(200).send({ ok: true, accepted: body.accepted });
    },
  );

  // ═══════════════════════════════════════════════════════════════
  // ML MODEL WEIGHTS / RETRAINING
  // ═══════════════════════════════════════════════════════════════

  /**
   * GET /ml/weights?module=<optional>
   * Returns active model version info per module (or all modules if no filter).
   * Protected: cap:ml.weights.read
   */
  fastify.get(
    '/ml/weights',
    async (request: FastifyRequest<{ Querystring: { module?: string } }>, reply) => {
      try {
        const store = new MlModelStore(db);
        const q = request.query as any;

        if (q?.module) {
          // Validate module name
          const VALID_MODULES = ['defect_detection', 'preflight_risk', 'turnaround_prediction', 'recommendation_engine'];
          if (!VALID_MODULES.includes(q.module)) {
            return reply.code(400).send({ error: `Unknown module: ${q.module}. Valid: ${VALID_MODULES.join(', ')}` });
          }
          const versions = store.listVersions(q.module as any);
          const active = versions.find((v) => v.is_active === 1) || null;
          return reply.code(200).send({ module: q.module, active, history: versions });
        }

        const active = store.getActiveVersions();
        return reply.code(200).send({ items: active, total: active.length });
      } catch (err: any) {
        logger.error({ error: err.message }, 'Failed to fetch ML weights');
        return reply.code(500).send({ error: err.message });
      }
    },
  );

  /**
   * POST /ml/retrain
   * Body: { module: string }
   * Triggers a synchronous retrain for a single module and returns accuracy metric.
   * Protected: cap:ml.retrain.trigger
   */
  fastify.post(
    '/ml/retrain',
    async (request: FastifyRequest<{ Body: { module: string } }>, reply) => {
      const body = request.body as any;
      const VALID_MODULES = ['defect_detection', 'preflight_risk', 'turnaround_prediction', 'recommendation_engine'];

      if (!body?.module) {
        return reply.code(400).send({ error: 'module is required' });
      }
      if (!VALID_MODULES.includes(body.module)) {
        return reply.code(400).send({ error: `Unknown module: ${body.module}. Valid: ${VALID_MODULES.join(', ')}` });
      }

      try {
        const { ModelRetrainingScheduler } = await import('../jobs/modelRetrainingScheduler.js');
        const scheduler = new ModelRetrainingScheduler(db, logger);
        await scheduler.retrainModule(body.module as any);

        // Return the latest active weights info
        const store = new MlModelStore(db);
        const versions = store.listVersions(body.module as any);
        const active = versions.find((v) => v.is_active === 1) || null;

        return reply.code(200).send({
          ok: true,
          module: body.module,
          active,
        });
      } catch (err: any) {
        logger.error({ error: err.message, module: body.module }, 'ML retrain failed');
        return reply.code(500).send({ error: err.message });
      }
    },
  );
};

export default mlModulesRoutes;
