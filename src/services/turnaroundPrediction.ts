/**
 * Turnaround Time Prediction Service
 *
 * Predicts fulfillment ETA for print orders using simple regression from
 * historical print queue timestamps and order characteristics.
 * Phase 1: Rules-based estimation from median durations per stage.
 * Phase 2: Will integrate linear/gradient-boosted regression model.
 *
 * Pattern: [Event: order.created] -> [Feature Builder] -> [Model] -> [ETA Prediction]
 */

import { randomUUID } from 'crypto';
import { MlModelStore } from './mlModelStore.js';
import { MlFeatureExtractor } from './mlFeatureExtractor.js';

export interface TurnaroundPredictionResult {
  prediction_id: string;
  queue_id: string;
  order_id: string;
  predicted_hours: number;
  features_used: Record<string, any>;
  model_version: string;
  processing_ms: number;
}

/** Default stage durations in hours (fallback when no historical data) */
const DEFAULT_STAGE_HOURS: Record<string, number> = {
  print_job_issued: 2,
  claimed: 1,
  printing: 4,
  printed_qc_pending: 2,
  qc_passed: 1,
  packed: 1,
  shipment_created: 1,
  shipped: 48, // Shipping typically 2 days
};

export class TurnaroundPredictionService {
  private db: any;
  private logger: any;
  private modelVersion: string;
  private trainedModel: any; // RandomForestRegression | null
  private featureExtractor: MlFeatureExtractor;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.featureExtractor = new MlFeatureExtractor(db);
    this.trainedModel = this.loadActiveModel();
    this.modelVersion = this.trainedModel ? 'ml-v1' : 'rules-v1';
  }

  /**
   * Load active RF regressor from DB weights (null = cold start, use rules-v1).
   */
  private loadActiveModel(): any {
    try {
      const store = new MlModelStore(this.db);
      const weightsJson = store.getActiveWeights('turnaround_prediction');
      if (!weightsJson) return null;
      // Lazy import to avoid startup cost when no weights exist
      const { RandomForestRegression } = require('ml-random-forest');
      const parsed = JSON.parse(weightsJson);
      return RandomForestRegression.load(parsed.model);
    } catch {
      return null; // Any error → fall back to rules-v1
    }
  }

  /**
   * Predict turnaround time for a print queue item.
   * Uses historical median stage durations + adjustments for print characteristics.
   */
  predict(queueId: string): TurnaroundPredictionResult {
    const startTime = Date.now();

    // Fetch print queue item with order details + print size dimensions
    const job: any = this.db
      .prepare(
        `
      SELECT pq.queue_id, pq.order_id, pq.state, pq.created_at as queue_created,
             po.print_size, po.paper_type, po.partner_id,
             sps.width_inches, sps.height_inches
      FROM print_queue pq
      JOIN print_orders po ON pq.order_id = po.order_id
      LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
      WHERE pq.queue_id = ?
    `,
      )
      .get(queueId);

    if (!job) throw new Error(`Queue item ${queueId} not found`);

    const features: Record<string, any> = {
      current_state: job.state,
      print_size: job.print_size,
      paper_type: job.paper_type,
      partner_id: job.partner_id,
    };

    let predictedHours = 0;
    let modelConfidence = 0.7;

    if (this.trainedModel) {
      // ── ML path: Random Forest Regressor ──
      const featureVec = this.featureExtractor.extractTurnaroundFeatures(queueId);
      let mlSuccess = false;
      try {
        const predictions: number[] = this.trainedModel.predict([featureVec]);
        predictedHours = Math.max(1, predictions[0] ?? 60);
        modelConfidence = 0.85;
        features.ml_features = featureVec;
        features.ml_model = 'random_forest_regressor';
        mlSuccess = true;
      } catch { /* fall through to rules */ }
      if (!mlSuccess) {
        predictedHours = this.predictRules(job, features);
      }
    } else {
      // ── Rules-v1 path (unchanged) ──
      predictedHours = this.predictRules(job, features);
    }

    // Round to 1 decimal
    predictedHours = Math.round(predictedHours * 10) / 10;

    const processingMs = Date.now() - startTime;

    // ── Persist prediction ──
    const predictionId = randomUUID();
    this.db
      .prepare(
        `
      INSERT INTO turnaround_predictions
        (prediction_id, queue_id, order_id, predicted_hours, features_used,
         model_version, processing_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        predictionId,
        queueId,
        job.order_id,
        predictedHours,
        JSON.stringify(features),
        this.modelVersion,
        processingMs,
      );

    // ── Write to shared ML recommendations table ──
    this.db
      .prepare(
        `
      INSERT INTO ml_recommendations
        (module, entity_type, entity_id, recommendation, confidence, model_version, processing_ms)
      VALUES ('turnaround_prediction', 'print_queue', ?, ?, ?, ?, ?)
    `,
      )
      .run(
        queueId,
        JSON.stringify({ predicted_hours: predictedHours, features }),
        modelConfidence,
        this.modelVersion,
        processingMs,
      );

    this.logger.info(
      {
        prediction_id: predictionId,
        queue_id: queueId,
        predicted_hours: predictedHours,
      },
      'Turnaround time predicted',
    );

    return {
      prediction_id: predictionId,
      queue_id: queueId,
      order_id: job.order_id,
      predicted_hours: predictedHours,
      features_used: features,
      model_version: this.modelVersion,
      processing_ms: processingMs,
    };
  }

  /**
   * Record actual completion time to refine future predictions.
   */
  recordActual(queueId: string, actualHours: number): void {
    const prediction: any = this.db
      .prepare(
        `
      SELECT prediction_id, predicted_hours
      FROM turnaround_predictions
      WHERE queue_id = ? ORDER BY created_at DESC LIMIT 1
    `,
      )
      .get(queueId);

    if (!prediction) return;

    const error = Math.abs(prediction.predicted_hours - actualHours);

    this.db
      .prepare(
        `
      UPDATE turnaround_predictions
      SET actual_hours = ?, prediction_error = ?, completed_at = datetime('now')
      WHERE prediction_id = ?
    `,
      )
      .run(actualHours, error, prediction.prediction_id);

    this.logger.info(
      {
        prediction_id: prediction.prediction_id,
        predicted: prediction.predicted_hours,
        actual: actualHours,
        error,
      },
      'Turnaround actual recorded',
    );
  }

  /**
   * Get prediction for a queue item.
   */
  getPrediction(queueId: string): TurnaroundPredictionResult | null {
    const row: any = this.db
      .prepare(
        `
      SELECT * FROM turnaround_predictions
      WHERE queue_id = ? ORDER BY created_at DESC LIMIT 1
    `,
      )
      .get(queueId);

    if (!row) return null;

    return {
      ...row,
      features_used: JSON.parse(row.features_used),
    };
  }

  /**
   * Get model accuracy stats for monitoring.
   */
  getAccuracy(): {
    total_predictions: number;
    completed: number;
    avg_error_hours: number;
    avg_pct_error: number;
    model_versions: Array<{ version: string; count: number; avg_error: number }>;
  } {
    const overall: any = this.db
      .prepare(
        `
      SELECT
        COUNT(*) as total,
        COUNT(actual_hours) as completed,
        AVG(prediction_error) as avg_error,
        AVG(CASE WHEN actual_hours > 0
          THEN ABS(prediction_error) / actual_hours * 100
          ELSE NULL END) as avg_pct_error
      FROM turnaround_predictions
    `,
      )
      .get();

    const byVersion: any[] = this.db
      .prepare(
        `
      SELECT
        model_version as version,
        COUNT(*) as count,
        AVG(prediction_error) as avg_error
      FROM turnaround_predictions
      WHERE actual_hours IS NOT NULL
      GROUP BY model_version
    `,
      )
      .all();

    return {
      total_predictions: overall.total || 0,
      completed: overall.completed || 0,
      avg_error_hours: Math.round((overall.avg_error || 0) * 10) / 10,
      avg_pct_error: Math.round((overall.avg_pct_error || 0) * 10) / 10,
      model_versions: byVersion,
    };
  }

  /**
   * Rules-v1 prediction logic (unchanged from original).
   * Used as fallback when no trained model exists.
   */
  private predictRules(job: any, features: Record<string, any>): number {
    const stageDurations = this.getHistoricalStageDurations(job.partner_id);
    features.historical_durations = stageDurations;

    const queueDepth: any = this.db
      .prepare(
        `SELECT COUNT(*) as pending FROM print_queue
         WHERE state IN ('print_job_issued', 'claimed', 'printing')
           AND created_at < ?`,
      )
      .get(job.queue_created || new Date().toISOString());

    features.queue_depth = queueDepth?.pending || 0;

    const area = (job.width_inches || 0) * (job.height_inches || 0);
    features.print_area_sqin = area;

    const stateOrder = [
      'print_job_issued', 'claimed', 'printing', 'printed_qc_pending',
      'qc_passed', 'packed', 'shipment_created', 'shipped',
    ];

    const currentIdx = stateOrder.indexOf(job.state);
    let predictedHours = 0;

    for (let i = Math.max(0, currentIdx); i < stateOrder.length; i++) {
      const stage = stateOrder[i];
      predictedHours += stageDurations[stage] || DEFAULT_STAGE_HOURS[stage] || 1;
    }

    const backlogFactor = Math.min(features.queue_depth * 0.5, 24);
    predictedHours += backlogFactor;
    features.backlog_adjustment_hours = backlogFactor;

    if (area > 600) {
      const sizeFactor = Math.min((area - 600) / 600, 2);
      predictedHours += sizeFactor;
      features.size_adjustment_hours = sizeFactor;
    }

    return predictedHours;
  }

  /**
   * Get historical median stage durations for a specific partner or overall.
   */
  private getHistoricalStageDurations(partnerId?: string): Record<string, number> {
    // Query completed jobs from the last 90 days for stage timing
    const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();

    const rows: any[] = this.db
      .prepare(
        `
      SELECT
        pse.from_status,
        pse.to_status,
        AVG(
          (julianday(pse.timestamp) - julianday(prev.timestamp)) * 24
        ) as avg_hours
      FROM print_status_events pse
      LEFT JOIN print_status_events prev ON prev.queue_id = pse.queue_id
        AND prev.to_status = pse.from_status
      JOIN print_queue pq ON pq.queue_id = pse.queue_id
      JOIN print_orders po ON po.order_id = pq.order_id
      WHERE pse.timestamp >= ?
        ${partnerId ? 'AND po.partner_id = ?' : ''}
      GROUP BY pse.from_status, pse.to_status
      HAVING avg_hours > 0
    `,
      )
      .all(...(partnerId ? [since, partnerId] : [since]));

    const durations: Record<string, number> = {};
    for (const row of rows) {
      if (row.to_status && row.avg_hours > 0) {
        durations[row.from_status] = Math.round(row.avg_hours * 10) / 10;
      }
    }

    return durations;
  }
}

export default TurnaroundPredictionService;
