/* ── AIPO Parameter Service ────────────────────────────────────────────── */
/* Adaptive Iterative Parameter Optimization: stores and adjusts           */
/* optimization parameters per substrate using job outcome feedback.       */
/* Uses simple gradient descent with 0.01 learning rate.                   */

const LEARNING_RATE = 0.01;

/** Tunable parameter names in the AIPO parameter set. */
const PARAM_FIELDS = [
  'gamma_correction',
  'halftone_contrast',
  'diffusion_strength',
  'shadow_bias',
  'midtone_bias',
  'highlight_bias',
] as const;

/**
 * Direction each param should move to reduce delta-E.
 * Positive = increasing this param historically reduces delta-E.
 * Negative = decreasing this param historically reduces delta-E.
 * These are empirical defaults for ChromaLuxe sublimation.
 */
const PARAM_DIRECTIONS: Record<string, number> = {
  gamma_correction: -1,    // lower gamma → less overshoot → lower ΔE
  halftone_contrast: 1,    // higher contrast → better separation → lower ΔE
  diffusion_strength: -1,  // less diffusion → sharper dots → lower ΔE
  shadow_bias: 1,          // higher shadow bias → better dark reproduction
  midtone_bias: -1,        // lower midtone bias → less push → lower ΔE
  highlight_bias: 1,       // higher highlight bias → better bright reproduction
};

export class AIPOParameterService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  /**
   * Get current optimal (active) parameters for a material+device combo.
   * If deviceProfileId is null, returns the material-wide default.
   */
  getOptimalParams(materialId: string, deviceProfileId?: string | null): any {
    if (deviceProfileId) {
      // Try device-specific first
      const specific = this.db.prepare(`
        SELECT * FROM efos_aipo_parameters
        WHERE material_id = ? AND device_profile_id = ? AND status = 'active'
      `).get(materialId, deviceProfileId) as any;

      if (specific) return specific;
    }

    // Fall back to material-wide default (device_profile_id IS NULL)
    return this.db.prepare(`
      SELECT * FROM efos_aipo_parameters
      WHERE material_id = ? AND device_profile_id IS NULL AND status = 'active'
    `).get(materialId);
  }

  /**
   * Record the outcome of a job that used specific AIPO parameters.
   * Logs the param_id + delta-E for later optimization.
   */
  recordJobOutcome(
    materialId: string,
    deviceProfileId: string | null,
    paramId: string,
    deltaE: number,
    sublimationJobId: string,
  ): any {
    const now = new Date().toISOString();

    // Insert outcome record
    const outcome = this.db.prepare(`
      INSERT INTO efos_aipo_outcomes (sublimation_job_id, param_id, delta_e, created_at)
      VALUES (?, ?, ?, ?)
      RETURNING *
    `).get(sublimationJobId, paramId, deltaE, now) as any;

    // Update running stats on the parameter set
    const stats = this.db.prepare(`
      SELECT COUNT(*) as cnt, AVG(delta_e) as avg_de
      FROM efos_aipo_outcomes WHERE param_id = ?
    `).get(paramId) as any;

    this.db.prepare(`
      UPDATE efos_aipo_parameters
      SET job_count = ?, avg_delta_e = ?, updated_at = ?
      WHERE param_id = ?
    `).run(stats.cnt, stats.avg_de, now, paramId);

    this.logger.info?.({
      param_id: paramId,
      delta_e: deltaE,
      job_count: stats.cnt,
      avg_delta_e: stats.avg_de,
    }, 'AIPO outcome recorded');

    return outcome;
  }

  /**
   * Optimize parameters using simple gradient descent.
   * For each tunable param: adjust by (targetDeltaE - avgDeltaE) * learningRate * direction.
   * Target delta-E is 0 (perfect color match).
   * Creates a new version of the parameter set (deprecates old).
   */
  optimizeParams(materialId: string, deviceProfileId?: string | null): any {
    const current = this.getOptimalParams(materialId, deviceProfileId);
    if (!current) return null;

    // Need at least 3 outcomes to optimize
    const outcomes = this.db.prepare(`
      SELECT delta_e FROM efos_aipo_outcomes
      WHERE param_id = ? ORDER BY created_at DESC LIMIT 20
    `).all(current.param_id) as any[];

    if (outcomes.length < 3) {
      this.logger.info?.({ param_id: current.param_id, outcomes: outcomes.length },
        'Not enough outcomes to optimize (need >= 3)');
      return current;
    }

    const avgDeltaE = outcomes.reduce((s: number, o: any) => s + o.delta_e, 0) / outcomes.length;
    const targetDeltaE = 0;
    const error = targetDeltaE - avgDeltaE; // negative when avgDeltaE > 0

    // Compute new parameter values
    const newParams: Record<string, number> = {};
    for (const field of PARAM_FIELDS) {
      const currentVal = current[field] as number;
      const direction = PARAM_DIRECTIONS[field] || 1;
      const adjustment = error * LEARNING_RATE * direction;
      newParams[field] = parseFloat((currentVal + adjustment).toFixed(6));
    }

    const now = new Date().toISOString();

    // Deprecate current parameter set
    this.db.prepare(`
      UPDATE efos_aipo_parameters SET status = 'deprecated', updated_at = ? WHERE param_id = ?
    `).run(now, current.param_id);

    // Insert new version
    const newVersion = (current.version || 1) + 1;
    const inserted = this.db.prepare(`
      INSERT INTO efos_aipo_parameters
        (material_id, device_profile_id,
         gamma_correction, halftone_contrast, diffusion_strength,
         shadow_bias, midtone_bias, highlight_bias,
         version, avg_delta_e, job_count, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'active', ?, ?)
      RETURNING *
    `).get(
      materialId,
      deviceProfileId || null,
      newParams.gamma_correction,
      newParams.halftone_contrast,
      newParams.diffusion_strength,
      newParams.shadow_bias,
      newParams.midtone_bias,
      newParams.highlight_bias,
      newVersion,
      null,
      now,
      now,
    ) as any;

    this.logger.info?.({
      old_param_id: current.param_id,
      new_param_id: inserted.param_id,
      version: newVersion,
      avg_delta_e: avgDeltaE,
      adjustments: newParams,
    }, 'AIPO parameters optimized');

    return inserted;
  }

  /**
   * Get parameter evolution history for a material.
   */
  getParamHistory(materialId: string, limit: number = 20): any[] {
    return this.db.prepare(`
      SELECT * FROM efos_aipo_parameters
      WHERE material_id = ?
      ORDER BY version DESC
      LIMIT ?
    `).all(materialId, limit);
  }
}
