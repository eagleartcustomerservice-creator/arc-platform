/**
 * Model Retraining Scheduler
 *
 * Runs weekly ML model retraining (3 AM every Sunday) for all 4 ML modules.
 * Follows the same pattern as FinancialCronJobs (node-cron based).
 *
 * Cold-start safety: if training data is insufficient, the module is skipped.
 * Non-fatal per module: errors in one module don't stop others.
 */

import cron from 'node-cron';
import { MlModelStore } from '../services/mlModelStore.js';

const MIN_ROWS = {
  defect_detection: 100,
  preflight_risk: 200,
  turnaround_prediction: 100,
  recommendation_engine: 50,
} as const;

type MlModule = keyof typeof MIN_ROWS;

export class ModelRetrainingScheduler {
  private retrainJob?: cron.ScheduledTask;
  private isRunning = false;

  constructor(
    private db: any,
    private logger: any,
  ) {}

  /**
   * Start the weekly retraining scheduler (3 AM every Sunday).
   */
  start(): void {
    if (this.retrainJob) {
      this.logger.warn('ML retraining scheduler already running — skipping double-start');
      return;
    }

    this.retrainJob = cron.schedule('0 3 * * 0', async () => {
      this.logger.info('Starting weekly ML model retraining');
      await this.runAllModules();
    });

    this.logger.info('ML retraining scheduler started (Sundays 3:00 AM)');
  }

  /**
   * Stop the scheduler.
   */
  stop(): void {
    if (this.retrainJob) {
      this.retrainJob.stop();
      this.retrainJob = undefined;
      this.logger.info('ML retraining scheduler stopped');
    }
  }

  /**
   * Run retraining for all modules. Called by scheduler or manually.
   * Non-fatal per module — errors are logged and other modules continue.
   */
  async runAllModules(): Promise<void> {
    if (this.isRunning) {
      this.logger.warn('ML retraining already in progress — skipping');
      return;
    }

    this.isRunning = true;
    const modules: MlModule[] = ['defect_detection', 'preflight_risk', 'turnaround_prediction', 'recommendation_engine'];

    for (const mod of modules) {
      try {
        await this.retrainModule(mod);
      } catch (err: any) {
        this.logger.error({ module: mod, error: err.message }, 'ML module retraining failed (non-fatal)');
      }
    }

    this.isRunning = false;
    this.logger.info('Weekly ML model retraining complete');
  }

  /**
   * Retrain a single ML module. Skips if insufficient training data.
   * Public so that routes can call it for on-demand retraining.
   */
  async retrainModule(module: MlModule): Promise<void> {
    const rowCount = this.getTrainingRowCount(module);
    const minRows = MIN_ROWS[module];

    if (rowCount < minRows) {
      this.logger.warn(
        { module, row_count: rowCount, min_rows: minRows },
        'Insufficient training data — skipping ML retraining (will use rules-v1)',
      );
      return;
    }

    this.logger.info({ module, row_count: rowCount }, 'Starting ML module retraining');
    const startTime = Date.now();

    const { accuracy, trainingRows } = await this.trainModel(module, rowCount);
    const durationMs = Date.now() - startTime;

    this.logger.info(
      { module, training_rows: trainingRows, accuracy, duration_ms: durationMs },
      'ML module retrained successfully',
    );
  }

  /**
   * Get the number of available training rows for a module.
   */
  private getTrainingRowCount(module: MlModule): number {
    try {
      switch (module) {
        case 'defect_detection':
          return (
            this.db
              .prepare(
                `SELECT COUNT(*) as c FROM defect_classifications dc
                 JOIN print_qc_reports qr ON dc.qc_id = qr.qc_id
                 WHERE dc.confidence >= 0.65`,
              )
              .get().c ?? 0
          );
        case 'preflight_risk':
          return (
            this.db
              .prepare(
                `SELECT COUNT(*) as c FROM preflight_risk_scores prs
                 JOIN print_qc_reports qr ON qr.queue_id = prs.queue_id
                 WHERE qr.qc_id IS NOT NULL`,
              )
              .get().c ?? 0
          );
        case 'turnaround_prediction':
          return (
            this.db
              .prepare(
                `SELECT COUNT(*) as c FROM turnaround_predictions
                 WHERE actual_hours IS NOT NULL AND actual_hours > 0 AND actual_hours < 500`,
              )
              .get().c ?? 0
          );
        case 'recommendation_engine':
          return (
            this.db
              .prepare(
                `SELECT COUNT(*) as c FROM (
                  SELECT person_id, master_id FROM user_interactions
                  WHERE created_at > datetime('now', '-180 days')
                  GROUP BY person_id, master_id
                )`,
              )
              .get().c ?? 0
          );
      }
    } catch {
      return 0;
    }
  }

  /**
   * Run the actual training for a module.
   * Uses dynamic imports to avoid loading ML libraries unless needed.
   */
  private async trainModel(module: MlModule, rowCount: number): Promise<{ accuracy: number; trainingRows: number }> {
    const store = new MlModelStore(this.db);

    switch (module) {
      case 'defect_detection': {
        const { BayesClassifier } = require('natural');
        const rows: any[] = this.db
          .prepare(
            `SELECT dc.defect_category AS label, qr.defect_codes, qr.notes
             FROM defect_classifications dc
             JOIN print_qc_reports qr ON dc.qc_id = qr.qc_id
             WHERE dc.confidence >= 0.65`,
          )
          .all();

        const classifier = new BayesClassifier();
        const splitAt = Math.floor(rows.length * 0.8);

        for (const row of rows.slice(0, splitAt)) {
          const parts: string[] = [];
          if (row.defect_codes) {
            try { parts.push(...JSON.parse(row.defect_codes).map((c: string) => c.toLowerCase())); } catch { /* ignore */ }
          }
          if (row.notes) parts.push(row.notes.toLowerCase());
          if (parts.length > 0) classifier.addDocument(parts.join(' '), row.label);
        }
        classifier.train();

        // Evaluate
        let correct = 0;
        for (const row of rows.slice(splitAt)) {
          const parts: string[] = [];
          if (row.defect_codes) {
            try { parts.push(...JSON.parse(row.defect_codes).map((c: string) => c.toLowerCase())); } catch { /* ignore */ }
          }
          if (row.notes) parts.push(row.notes.toLowerCase());
          if (parts.length > 0 && classifier.classify(parts.join(' ')) === row.label) correct++;
        }

        const testRows = rows.length - splitAt;
        const accuracy = testRows > 0 ? correct / testRows : 0;

        store.saveWeights('defect_detection', 'ml-v1', JSON.stringify({ classifier: classifier.toJSON() }), splitAt, accuracy, 'f1_score');
        return { accuracy, trainingRows: splitAt };
      }

      case 'preflight_risk': {
        const { RandomForestClassifier } = require('ml-random-forest');
        const rows: any[] = this.db
          .prepare(
            `SELECT mf.file_size_bytes, va.quality_signals,
                    sps.width_inches * sps.height_inches AS print_area,
                    CASE WHEN qr.passed = 1 THEN 0 ELSE 1 END AS actual_failure
             FROM preflight_risk_scores prs
             JOIN print_orders po ON prs.order_id = po.order_id
             JOIN print_queue pq ON prs.queue_id = pq.queue_id
             LEFT JOIN print_qc_reports qr ON qr.queue_id = prs.queue_id
             LEFT JOIN master_asset_media mam ON mam.master_id = prs.master_id
             LEFT JOIN media_files mf ON mf.file_id = mam.file_id
             LEFT JOIN vision_analysis va ON va.master_id = prs.master_id
             LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
             WHERE qr.qc_id IS NOT NULL`,
          )
          .all();

        const buildFeatures = (row: any) => {
          const fileSizeNorm = Math.min((row.file_size_bytes ?? 0) / 1024 / 50000, 1);
          let sharpness = 0.5, glareBinary = 0, dynamicRange = 0.5;
          if (row.quality_signals) {
            try {
              const q = JSON.parse(row.quality_signals);
              if (typeof q.sharpness === 'number') sharpness = Math.max(0, Math.min(1, q.sharpness));
              if (q.glare_detected) glareBinary = q.glare_severity === 'high' ? 1 : 0.5;
              if (typeof q.dynamic_range === 'number') dynamicRange = Math.max(0, Math.min(1, q.dynamic_range));
            } catch { /* ignore */ }
          }
          return [fileSizeNorm, sharpness, glareBinary, dynamicRange, Math.min((row.print_area ?? 0) / 2000, 1), 0, 0];
        };

        const splitAt = Math.floor(rows.length * 0.8);
        const trainX = rows.slice(0, splitAt).map(buildFeatures);
        const trainY = rows.slice(0, splitAt).map((r: any) => r.actual_failure ?? 0);
        const clf = new RandomForestClassifier({ nEstimators: 50, maxDepth: 6, seed: 42 });
        clf.train(trainX, trainY);

        const testX = rows.slice(splitAt).map(buildFeatures);
        const testY = rows.slice(splitAt).map((r: any) => r.actual_failure ?? 0);
        const preds = clf.predict(testX);
        const correct = preds.filter((p: number, i: number) => p === testY[i]).length;
        const accuracy = testX.length > 0 ? correct / testX.length : 0;

        store.saveWeights('preflight_risk', 'ml-v1', JSON.stringify({ model: clf.toJSON() }), splitAt, accuracy, 'accuracy');
        return { accuracy, trainingRows: splitAt };
      }

      case 'turnaround_prediction': {
        const PAPER_TYPES = ['fine_art_matte','fine_art_smooth','glossy','satin','canvas','metallic','baryta','other'];
        const { RandomForestRegression } = require('ml-random-forest');
        const rows: any[] = this.db
          .prepare(
            `SELECT po.paper_type, sps.width_inches * sps.height_inches AS print_area, tp.actual_hours
             FROM turnaround_predictions tp
             JOIN print_orders po ON tp.order_id = po.order_id
             LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
             WHERE tp.actual_hours IS NOT NULL AND tp.actual_hours > 0 AND tp.actual_hours < 500`,
          )
          .all();

        const buildFeatures = (row: any) => {
          const areaNorm = Math.min((row.print_area ?? 0) / 2000, 1);
          const pt = (row.paper_type ?? '').toLowerCase().replace(/[- ]/g, '_');
          const idx = PAPER_TYPES.indexOf(pt);
          const eIdx = idx >= 0 ? idx : PAPER_TYPES.indexOf('other');
          const oneHot: number[] = PAPER_TYPES.map((_, i) => (i === eIdx ? 1 : 0));
          return [0, areaNorm, 0, ...oneHot];
        };

        const splitAt = Math.floor(rows.length * 0.8);
        const trainX = rows.slice(0, splitAt).map(buildFeatures);
        const trainY = rows.slice(0, splitAt).map((r: any) => r.actual_hours);
        const rfr = new RandomForestRegression({ nEstimators: 50, maxDepth: 8, seed: 42 });
        rfr.train(trainX, trainY);

        const testX = rows.slice(splitAt).map(buildFeatures);
        const testY = rows.slice(splitAt).map((r: any) => r.actual_hours);
        const preds: number[] = rfr.predict(testX);
        const mae = testX.length > 0
          ? preds.reduce((sum: number, p: number, i: number) => sum + Math.abs(p - testY[i]), 0) / testX.length
          : 0;

        store.saveWeights('turnaround_prediction', 'ml-v1', JSON.stringify({ model: rfr.toJSON() }), splitAt, mae, 'mae_hours');
        return { accuracy: mae, trainingRows: splitAt };
      }

      case 'recommendation_engine': {
        const rows: any[] = this.db
          .prepare(
            `SELECT person_id, master_id, SUM(weight) AS total_weight
             FROM user_interactions WHERE created_at > datetime('now', '-180 days')
             GROUP BY person_id, master_id`,
          )
          .all();

        const userItems: Record<string, Record<string, number>> = {};
        const allItems = new Set<string>();

        for (const row of rows) {
          if (!userItems[row.person_id]) userItems[row.person_id] = {};
          userItems[row.person_id][row.master_id] = row.total_weight;
          allItems.add(row.master_id);
        }

        const itemList = [...allItems];
        const similarity: Record<string, Record<string, number>> = {};

        for (let i = 0; i < itemList.length; i++) {
          const itemA = itemList[i];
          similarity[itemA] = {};
          for (let j = 0; j < itemList.length; j++) {
            if (i === j) continue;
            const itemB = itemList[j];
            let dot = 0, normA = 0, normB = 0;
            for (const user of Object.keys(userItems)) {
              const wA = userItems[user][itemA] ?? 0;
              const wB = userItems[user][itemB] ?? 0;
              dot += wA * wB;
              normA += wA * wA;
              normB += wB * wB;
            }
            const sim = normA > 0 && normB > 0 ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
            if (sim > 0.01) similarity[itemA][itemB] = Math.round(sim * 10000) / 10000;
          }
        }

        const hitRate = itemList.length > 0
          ? Object.values(similarity).filter((s) => Object.keys(s).length > 0).length / itemList.length
          : 0;

        store.saveWeights('recommendation_engine', 'ml-v1', JSON.stringify({ item_similarity: similarity }), rows.length, hitRate, 'hit_rate');
        return { accuracy: hitRate, trainingRows: rows.length };
      }
    }
  }
}

export default ModelRetrainingScheduler;
