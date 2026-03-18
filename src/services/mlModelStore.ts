/**
 * ML Model Store
 *
 * Utility class for reading/writing trained model weights in the DB.
 * Used by ML services (reading at startup) and the retrain pipeline (writing).
 *
 * Cold-start safety: getActiveWeights() returns null if no weights exist,
 * allowing services to fall back to rules-v1 seamlessly.
 */

export type MlModule =
  | 'defect_detection'
  | 'preflight_risk'
  | 'turnaround_prediction'
  | 'recommendation_engine';

export interface ModelVersionInfo {
  weight_id: string;
  module: MlModule;
  model_version: string;
  training_rows: number;
  accuracy_metric: number | null;
  metric_name: string | null;
  trained_at: string;
  is_active: number;
  notes: string | null;
}

export class MlModelStore {
  constructor(private db: any) {}

  /**
   * Get active weights JSON for a module.
   * Returns null if no trained model exists (cold-start fallback to rules-v1).
   */
  getActiveWeights(module: MlModule): string | null {
    const row: any = this.db
      .prepare(
        `SELECT weights_json FROM ml_model_weights
         WHERE module = ? AND is_active = 1`,
      )
      .get(module);

    return row?.weights_json ?? null;
  }

  /**
   * Save new model weights.
   * Deactivates previous active model for the module, then inserts new active row.
   * Uses a transaction to ensure atomicity.
   */
  saveWeights(
    module: MlModule,
    version: string,
    weightsJson: string,
    trainingRows: number,
    metric: number | null,
    metricName: string | null,
    notes?: string,
  ): string {
    const weightId = this.db
      .prepare(`SELECT lower(hex(randomblob(16))) as id`)
      .get().id as string;

    const save = this.db.transaction(() => {
      // Deactivate all previous active models for this module
      this.db
        .prepare(
          `UPDATE ml_model_weights SET is_active = 0
           WHERE module = ? AND is_active = 1`,
        )
        .run(module);

      // Insert new active model
      this.db
        .prepare(
          `INSERT INTO ml_model_weights
             (weight_id, module, model_version, weights_json, training_rows,
              accuracy_metric, metric_name, is_active, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(weightId, module, version, weightsJson, trainingRows, metric, metricName, notes ?? null);
    });

    save();
    return weightId;
  }

  /**
   * List all weight versions for a module (or all modules if not specified).
   * Returns newest-first.
   */
  listVersions(module?: MlModule): ModelVersionInfo[] {
    if (module) {
      return this.db
        .prepare(
          `SELECT weight_id, module, model_version, training_rows,
                  accuracy_metric, metric_name, trained_at, is_active, notes
           FROM ml_model_weights
           WHERE module = ?
           ORDER BY trained_at DESC`,
        )
        .all(module) as ModelVersionInfo[];
    }

    return this.db
      .prepare(
        `SELECT weight_id, module, model_version, training_rows,
                accuracy_metric, metric_name, trained_at, is_active, notes
         FROM ml_model_weights
         ORDER BY trained_at DESC`,
      )
      .all() as ModelVersionInfo[];
  }

  /**
   * Get summary of active model per module (for the /ml/weights endpoint).
   */
  getActiveVersions(): ModelVersionInfo[] {
    return this.db
      .prepare(
        `SELECT weight_id, module, model_version, training_rows,
                accuracy_metric, metric_name, trained_at, is_active, notes
         FROM ml_model_weights
         WHERE is_active = 1
         ORDER BY module ASC`,
      )
      .all() as ModelVersionInfo[];
  }
}

export default MlModelStore;
