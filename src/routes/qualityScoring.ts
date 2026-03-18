/**
 * Quality Scoring API Routes
 *
 * Endpoints for quality score retrieval, statistics, and alert management.
 */

import type { FastifyPluginAsync } from 'fastify';
import type { Database } from 'better-sqlite3';
import { QualityScoringService } from '../services/qualityScoring.js';
import { getMutationContext } from '../services/mutationGate.js';
import { sendOk, sendError } from '../utils/response.js';

const routes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db as Database;
  const qualityService = new QualityScoringService(db, fastify.log);

  /**
   * GET /ops/quality/scores/:master_id
   * Get latest quality score for a master asset
   */
  fastify.get<{
    Params: { master_id: string };
  }>('/ops/quality/scores/:master_id', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { master_id } = request.params;

    // Check master asset exists
    const master: any = db
      .prepare('SELECT master_id, title, quality_score FROM master_assets WHERE master_id = ?')
      .get(master_id);

    if (!master) {
      return sendError(reply, 404, 'MASTER_NOT_FOUND', `Master asset ${master_id} not found`);
    }

    // Get latest quality score
    const score = qualityService.getScore(master_id);

    if (!score) {
      return sendError(reply, 404, 'NO_QUALITY_SCORE', 'No quality score calculated for this asset');
    }

    // Determine tier
    const tier = qualityService.getTierForScore(score.quality_score);

    return sendOk(reply, {
      ...score,
      tier,
      master_title: master.title,
    });
  });

  /**
   * GET /ops/quality/scores/:master_id/history
   * Get quality score history for a master asset
   */
  fastify.get<{
    Params: { master_id: string };
    Querystring: { limit?: string };
  }>('/ops/quality/scores/:master_id/history', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { master_id } = request.params;
    const limit = parseInt(request.query.limit || '10', 10);

    // Check master asset exists
    const master: any = db
      .prepare('SELECT master_id FROM master_assets WHERE master_id = ?')
      .get(master_id);

    if (!master) {
      return sendError(reply, 404, 'MASTER_NOT_FOUND', `Master asset ${master_id} not found`);
    }

    const history = qualityService.getScoreHistory(master_id, limit);

    return sendOk(reply, {
      master_id,
      count: history.length,
      history: history.map((score) => ({
        ...score,
        tier: qualityService.getTierForScore(score.quality_score),
      })),
    });
  });

  /**
   * GET /ops/quality/thresholds
   * Get all quality thresholds
   */
  fastify.get('/ops/quality/thresholds', async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const thresholds = qualityService.getThresholds();

    return sendOk(reply, {
      count: thresholds.length,
      thresholds,
    });
  });

  /**
   * GET /ops/quality/stats
   * Get quality scoring statistics
   */
  fastify.get<{
    Querystring: { days?: string };
  }>('/ops/quality/stats', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const days = parseInt(request.query.days || '30', 10);

    const stats = qualityService.getStats(days);

    return sendOk(reply, {
      period_days: days,
      ...stats,
    });
  });

  /**
   * GET /ops/quality/alerts
   * Get unacknowledged quality alerts
   */
  fastify.get<{
    Querystring: { limit?: string };
  }>('/ops/quality/alerts', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const limit = parseInt(request.query.limit || '50', 10);

    const alerts = qualityService.getUnacknowledgedAlerts(limit);

    return sendOk(reply, {
      count: alerts.length,
      alerts,
    });
  });

  /**
   * POST /ops/quality/alerts/:alert_id/acknowledge
   * Acknowledge a quality alert
   */
  fastify.post<{
    Params: { alert_id: string };
  }>('/ops/quality/alerts/:alert_id/acknowledge', async (request, reply) => {
    const ctx = getMutationContext(request, reply);
    const { alert_id } = request.params;

    // Check alert exists
    const alert: any = db
      .prepare('SELECT alert_id, acknowledged FROM quality_alerts WHERE alert_id = ?')
      .get(alert_id);

    if (!alert) {
      return sendError(reply, 404, 'ALERT_NOT_FOUND', `Alert ${alert_id} not found`);
    }

    if (alert.acknowledged) {
      return sendError(reply, 400, 'ALREADY_ACKNOWLEDGED', 'Alert already acknowledged');
    }

    // Acknowledge alert
    qualityService.acknowledgeAlert(alert_id, ctx.actor.actor_person_id);

    return sendOk(reply, {
      alert_id,
      acknowledged: true,
      acknowledged_by: ctx.actor.actor_person_id,
    });
  });

  /**
   * GET /ops/quality/tier-distribution
   * Get distribution of quality tiers across all master assets
   */
  fastify.get('/ops/quality/tier-distribution', async (request, reply) => {
    const ctx = getMutationContext(request, reply);

    const distribution: any[] = db
      .prepare(
        `SELECT
          CASE
            WHEN quality_score >= 0.9 THEN 'museum'
            WHEN quality_score >= 0.8 THEN 'gallery'
            WHEN quality_score >= 0.7 THEN 'professional'
            WHEN quality_score >= 0.6 THEN 'standard'
            WHEN quality_score >= 0.5 THEN 'basic'
            ELSE 'below_basic'
          END as tier,
          COUNT(*) as count,
          ROUND(AVG(quality_score), 3) as avg_score,
          ROUND(MIN(quality_score), 3) as min_score,
          ROUND(MAX(quality_score), 3) as max_score
        FROM master_assets
        WHERE quality_score IS NOT NULL
        GROUP BY tier
        ORDER BY min_score DESC`,
      )
      .all();

    const total: any = db
      .prepare('SELECT COUNT(*) as total FROM master_assets WHERE quality_score IS NOT NULL')
      .get();

    return sendOk(reply, {
      total_assets: total.total,
      distribution,
    });
  });
};

export default routes;
