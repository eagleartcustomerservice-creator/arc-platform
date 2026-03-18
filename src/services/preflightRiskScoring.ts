/**
 * Preflight Risk Scoring Service
 *
 * Predicts print failures (banding, clipping, low-res, gamut issues) before they happen.
 * Phase 1: Rules-based scoring from image metadata + historical defect rates.
 * Phase 2: Will integrate pretrained model weights for probabilistic scoring.
 *
 * Pattern: [Event: lab.job_claimed] -> [Feature Builder] -> [Model] -> [Recommendation] -> [Policy Gate]
 * Key principle: "ML suggests; ARC policy enforces."
 */

import { randomUUID } from 'crypto';
import { MlModelStore } from './mlModelStore.js';
import { MlFeatureExtractor } from './mlFeatureExtractor.js';

export interface RiskFactor {
  code: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  weight: number;
}

export interface PreflightRiskResult {
  score_id: string;
  queue_id: string;
  order_id: string;
  master_id: string | null;
  risk_level: 'low' | 'medium' | 'high' | 'critical';
  risk_score: number;
  risk_factors: RiskFactor[];
  recommendation: 'proceed' | 'review' | 'reject' | 'upscale';
  model_version: string;
  processing_ms: number;
}

/** Risk thresholds (env-overridable) */
const RISK_THRESHOLD_HIGH = parseFloat(process.env.PREFLIGHT_RISK_HIGH || '0.7');
const RISK_THRESHOLD_MEDIUM = parseFloat(process.env.PREFLIGHT_RISK_MEDIUM || '0.4');
const RISK_THRESHOLD_CRITICAL = parseFloat(process.env.PREFLIGHT_RISK_CRITICAL || '0.85');

export class PreflightRiskScoringService {
  private db: any;
  private logger: any;
  private modelVersion: string;
  private trainedModel: any; // RandomForestClassifier | null
  private featureExtractor: MlFeatureExtractor;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.featureExtractor = new MlFeatureExtractor(db);
    this.trainedModel = this.loadActiveModel();
    this.modelVersion = this.trainedModel ? 'ml-v1' : 'rules-v1';
  }

  /**
   * Load active RF classifier from DB weights (null = cold start, use rules-v1).
   */
  private loadActiveModel(): any {
    try {
      const store = new MlModelStore(this.db);
      const weightsJson = store.getActiveWeights('preflight_risk');
      if (!weightsJson) return null;
      const { RandomForestClassifier } = require('ml-random-forest');
      const parsed = JSON.parse(weightsJson);
      return RandomForestClassifier.load(parsed.model);
    } catch {
      return null;
    }
  }

  /**
   * Score a print job for risk before printing begins.
   * Examines image resolution, file size, vision quality signals, and historical defect rates.
   */
  scoreJob(queueId: string): PreflightRiskResult {
    const startTime = Date.now();

    // Fetch print queue item with order details + print size dimensions
    const job: any = this.db
      .prepare(
        `
      SELECT pq.queue_id, pq.order_id, pq.state,
             po.master_id, po.print_size, po.paper_type, po.partner_id,
             sps.width_inches, sps.height_inches
      FROM print_queue pq
      JOIN print_orders po ON pq.order_id = po.order_id
      LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
      WHERE pq.queue_id = ?
    `,
      )
      .get(queueId);

    if (!job) throw new Error(`Queue item ${queueId} not found`);

    const riskFactors: RiskFactor[] = [];

    // ── Feature 1: Image resolution check ──
    if (job.master_id) {
      const media: any = this.db
        .prepare(
          `
        SELECT mf.file_size_bytes, mf.mime_type
        FROM media_files mf
        JOIN master_asset_media mam ON mam.file_id = mf.file_id
        WHERE mam.master_id = ?
        ORDER BY mf.uploaded_at DESC LIMIT 1
      `,
        )
        .get(job.master_id);

      if (media) {
        // Small file size may indicate low resolution
        if (media.file_size_bytes < 500_000) {
          riskFactors.push({
            code: 'LOW_RESOLUTION',
            description: `File size ${Math.round(media.file_size_bytes / 1024)}KB may indicate insufficient resolution for print`,
            severity: 'high',
            weight: 0.3,
          });
        } else if (media.file_size_bytes < 2_000_000) {
          riskFactors.push({
            code: 'MODERATE_RESOLUTION',
            description: `File size ${Math.round(media.file_size_bytes / 1024)}KB — verify resolution meets print DPI requirements`,
            severity: 'medium',
            weight: 0.15,
          });
        }
      } else {
        riskFactors.push({
          code: 'NO_MEDIA_FOUND',
          description: 'No media file attached to master asset',
          severity: 'critical',
          weight: 0.5,
        });
      }
    }

    // ── Feature 2: Vision quality signals ──
    if (job.master_id) {
      const vision: any = this.db
        .prepare(
          `
        SELECT quality_signals FROM vision_analysis
        WHERE master_id = ? ORDER BY analyzed_at DESC LIMIT 1
      `,
        )
        .get(job.master_id);

      if (vision?.quality_signals) {
        try {
          const quality = JSON.parse(vision.quality_signals);

          if (typeof quality.sharpness === 'number' && quality.sharpness < 0.5) {
            riskFactors.push({
              code: 'LOW_SHARPNESS',
              description: `Image sharpness ${quality.sharpness.toFixed(2)} below print threshold (0.5)`,
              severity: 'high',
              weight: 0.25,
            });
          }

          if (quality.glare_detected) {
            const severity = quality.glare_severity === 'high' ? 'high' : 'medium';
            riskFactors.push({
              code: 'GLARE_DETECTED',
              description: `Glare detected (severity: ${quality.glare_severity || 'unknown'}) — may cause banding`,
              severity,
              weight: severity === 'high' ? 0.2 : 0.1,
            });
          }

          if (typeof quality.dynamic_range === 'number' && quality.dynamic_range < 0.4) {
            riskFactors.push({
              code: 'LOW_DYNAMIC_RANGE',
              description: `Dynamic range ${quality.dynamic_range.toFixed(2)} — may cause flat/muddy prints`,
              severity: 'medium',
              weight: 0.15,
            });
          }
        } catch {
          /* invalid JSON — skip */
        }
      }
    }

    // ── Feature 3: Large print size risk ──
    if (job.width_inches && job.height_inches) {
      const area = job.width_inches * job.height_inches;
      if (area > 1200) {
        // > 30x40
        riskFactors.push({
          code: 'LARGE_FORMAT',
          description: `Large format print (${job.width_inches}x${job.height_inches}in) — increased defect probability`,
          severity: 'medium',
          weight: 0.1,
        });
      }
    }

    // ── Feature 4: Historical defect rate for this partner/paper combo ──
    if (job.partner_id) {
      const defectStats: any = this.db
        .prepare(
          `
        SELECT
          COUNT(*) as total_jobs,
          SUM(CASE WHEN pqr.passed = 0 THEN 1 ELSE 0 END) as failed_jobs
        FROM print_qc_reports pqr
        JOIN print_queue pq2 ON pqr.queue_id = pq2.queue_id
        JOIN print_orders po2 ON pq2.order_id = po2.order_id
        WHERE po2.partner_id = ?
          AND pqr.created_at > datetime('now', '-90 days')
      `,
        )
        .get(job.partner_id);

      if (defectStats && defectStats.total_jobs > 5) {
        const defectRate = defectStats.failed_jobs / defectStats.total_jobs;
        if (defectRate > 0.15) {
          riskFactors.push({
            code: 'HIGH_PARTNER_DEFECT_RATE',
            description: `Partner defect rate ${(defectRate * 100).toFixed(1)}% for ${job.paper_type} in last 90 days`,
            severity: 'high',
            weight: 0.25,
          });
        } else if (defectRate > 0.05) {
          riskFactors.push({
            code: 'ELEVATED_PARTNER_DEFECT_RATE',
            description: `Partner defect rate ${(defectRate * 100).toFixed(1)}% for ${job.paper_type}`,
            severity: 'medium',
            weight: 0.1,
          });
        }
      }
    }

    // ── Compute composite risk score ──
    // If trained RF classifier is available, use it; otherwise fall back to weighted sum
    let riskScore = 0;

    if (this.trainedModel) {
      try {
        const featureVec = this.featureExtractor.extractPreflightFeatures(queueId);
        const predictions: number[] = this.trainedModel.predict([featureVec]);
        // RFC output: 0 = pass, 1 = fail — use as risk score
        riskScore = Math.min(1, Math.max(0, predictions[0] ?? 0));
        // Replace risk factors with a single ML score entry
        riskFactors.length = 0;
        riskFactors.push({
          code: 'ML_RISK_SCORE',
          description: `Random forest classifier risk probability: ${riskScore.toFixed(3)}`,
          severity: riskScore >= 0.7 ? 'high' : riskScore >= 0.4 ? 'medium' : 'low',
          weight: riskScore,
        });
      } catch {
        // ML inference failed — fall back to rules-based sum
        for (const factor of riskFactors) riskScore += factor.weight;
        riskScore = Math.min(1, riskScore);
      }
    } else {
      for (const factor of riskFactors) {
        riskScore += factor.weight;
      }
      riskScore = Math.min(1, riskScore); // Cap at 1.0
    }

    // ── Determine risk level ──
    let riskLevel: 'low' | 'medium' | 'high' | 'critical';
    if (riskScore >= RISK_THRESHOLD_CRITICAL) riskLevel = 'critical';
    else if (riskScore >= RISK_THRESHOLD_HIGH) riskLevel = 'high';
    else if (riskScore >= RISK_THRESHOLD_MEDIUM) riskLevel = 'medium';
    else riskLevel = 'low';

    // ── ML recommendation (policy gate decides) ──
    let recommendation: 'proceed' | 'review' | 'reject' | 'upscale';
    if (riskLevel === 'critical') recommendation = 'reject';
    else if (riskLevel === 'high') recommendation = 'review';
    else if (riskFactors.some((f) => f.code === 'LOW_RESOLUTION' || f.code === 'MODERATE_RESOLUTION'))
      recommendation = 'upscale';
    else recommendation = 'proceed';

    const processingMs = Date.now() - startTime;

    // ── Persist score ──
    const scoreId = randomUUID();
    this.db
      .prepare(
        `
      INSERT INTO preflight_risk_scores
        (score_id, queue_id, order_id, master_id, risk_level, risk_score,
         risk_factors, recommendation, model_version, processing_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        scoreId,
        queueId,
        job.order_id,
        job.master_id || null,
        riskLevel,
        Math.round(riskScore * 1000) / 1000,
        JSON.stringify(riskFactors),
        recommendation,
        this.modelVersion,
        processingMs,
      );

    // ── Also write to shared ML recommendations table ──
    this.db
      .prepare(
        `
      INSERT INTO ml_recommendations
        (module, entity_type, entity_id, recommendation, confidence, model_version, processing_ms)
      VALUES ('preflight_risk', 'print_queue', ?, ?, ?, ?, ?)
    `,
      )
      .run(
        queueId,
        JSON.stringify({ risk_level: riskLevel, risk_score: riskScore, action: recommendation, factors: riskFactors }),
        1 - riskScore, // confidence that print will succeed = inverse of risk
        this.modelVersion,
        processingMs,
      );

    this.logger.info(
      { score_id: scoreId, queue_id: queueId, risk_level: riskLevel, risk_score: riskScore },
      'Preflight risk scored',
    );

    return {
      score_id: scoreId,
      queue_id: queueId,
      order_id: job.order_id,
      master_id: job.master_id || null,
      risk_level: riskLevel,
      risk_score: riskScore,
      risk_factors: riskFactors,
      recommendation,
      model_version: this.modelVersion,
      processing_ms: processingMs,
    };
  }

  /**
   * Get the latest risk score for a print queue item.
   */
  getScore(queueId: string): PreflightRiskResult | null {
    const row: any = this.db
      .prepare(
        `
      SELECT * FROM preflight_risk_scores
      WHERE queue_id = ? ORDER BY created_at DESC LIMIT 1
    `,
      )
      .get(queueId);

    if (!row) return null;

    return {
      ...row,
      risk_factors: JSON.parse(row.risk_factors),
    };
  }

  /**
   * Get risk scores for an order (may have multiple queue items).
   */
  getScoresByOrder(orderId: string): PreflightRiskResult[] {
    const rows: any[] = this.db
      .prepare(
        `
      SELECT * FROM preflight_risk_scores
      WHERE order_id = ? ORDER BY created_at DESC
    `,
      )
      .all(orderId);

    return rows.map((row) => ({ ...row, risk_factors: JSON.parse(row.risk_factors) }));
  }

  /**
   * Get aggregate risk statistics for dashboards.
   */
  getStats(days: number = 30): {
    total_scored: number;
    by_level: Record<string, number>;
    by_recommendation: Record<string, number>;
    avg_risk_score: number;
    high_risk_rate: number;
  } {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const total: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as count, AVG(risk_score) as avg_score
      FROM preflight_risk_scores WHERE created_at >= ?
    `,
      )
      .get(since);

    const byLevel: any[] = this.db
      .prepare(
        `
      SELECT risk_level, COUNT(*) as count
      FROM preflight_risk_scores WHERE created_at >= ?
      GROUP BY risk_level ORDER BY count DESC
    `,
      )
      .all(since);

    const byRec: any[] = this.db
      .prepare(
        `
      SELECT recommendation, COUNT(*) as count
      FROM preflight_risk_scores WHERE created_at >= ?
      GROUP BY recommendation ORDER BY count DESC
    `,
      )
      .all(since);

    const levelMap: Record<string, number> = {};
    for (const row of byLevel) levelMap[row.risk_level] = row.count;

    const recMap: Record<string, number> = {};
    for (const row of byRec) recMap[row.recommendation] = row.count;

    const highRisk = (levelMap['high'] || 0) + (levelMap['critical'] || 0);

    return {
      total_scored: total.count || 0,
      by_level: levelMap,
      by_recommendation: recMap,
      avg_risk_score: Math.round((total.avg_score || 0) * 1000) / 1000,
      high_risk_rate: total.count > 0 ? Math.round((highRisk / total.count) * 1000) / 1000 : 0,
    };
  }
}

export default PreflightRiskScoringService;
