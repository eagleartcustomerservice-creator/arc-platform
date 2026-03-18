/**
 * Quality Scoring Service
 *
 * Calculates composite quality scores for master assets from vision analysis signals.
 * Enforces quality thresholds and generates alerts for quality regressions.
 *
 * Formula: quality = 0.4*sharpness + 0.3*(1-glare_severity) + 0.2*dynamic_range_normalized + 0.1*calibration_delta_e
 *
 * Quality Tiers:
 * - Museum: 0.90+ (95%+ sharpness, <5% glare, 90%+ dynamic range, <5% calibration error)
 * - Gallery: 0.80+ (85%+ sharpness, <10% glare, 80%+ dynamic range, <10% calibration error)
 * - Professional: 0.70+ (75%+ sharpness, <20% glare, 70%+ dynamic range, <20% calibration error)
 * - Standard: 0.60+ (65%+ sharpness, <30% glare, 60%+ dynamic range, <30% calibration error)
 * - Basic: 0.50+ (50%+ sharpness, <40% glare, 50%+ dynamic range, <40% calibration error)
 */

import { randomUUID } from 'crypto';

export interface QualityComponents {
  sharpness: number; // 0.0-1.0 (from vision analysis)
  glare_severity: number; // 0.0-1.0 (0=no glare, 1=severe glare)
  dynamic_range: number; // 0.0-1.0 (normalized from vision analysis)
  calibration_delta_e: number; // 0.0-1.0 (normalized from optical precision signals, 0=perfect calibration)
}

export interface QualityScore {
  score_id: string;
  master_id: string;
  quality_score: number; // 0.0-1.0 composite score
  sharpness: number;
  glare_severity: number;
  dynamic_range: number;
  calibration_delta_e: number;
  metadata_revision_id?: string;
  vision_analysis_id?: string;
  calculated_at: string;
  calculated_by: string;
}

export interface QualityThreshold {
  threshold_id: string;
  tier: 'museum' | 'gallery' | 'professional' | 'standard' | 'basic';
  min_quality_score: number;
  min_sharpness?: number;
  max_glare_severity?: number;
  min_dynamic_range?: number;
  max_calibration_delta_e?: number;
  description?: string;
}

export interface QualityAlert {
  alert_id: string;
  master_id: string;
  alert_type: 'score_below_threshold' | 'score_regression' | 'component_failure';
  severity: 'critical' | 'warning' | 'info';
  quality_score: number;
  threshold_tier: string;
  threshold_min_score: number;
  message: string;
  acknowledged: boolean;
  acknowledged_at?: string;
  acknowledged_by?: string;
  created_at: string;
}

// Weights for composite quality score
const WEIGHTS = {
  sharpness: 0.4,
  glare: 0.3,
  dynamic_range: 0.2,
  calibration: 0.1,
};

export class QualityScoringService {
  constructor(
    private db: any,
    private logger?: any,
  ) {
    this.logger = logger || console;
  }

  /**
   * Calculate composite quality score from vision analysis
   */
  calculateScore(components: QualityComponents): number {
    const { sharpness, glare_severity, dynamic_range, calibration_delta_e } = components;

    // Validate inputs
    this.validateComponent('sharpness', sharpness);
    this.validateComponent('glare_severity', glare_severity);
    this.validateComponent('dynamic_range', dynamic_range);
    this.validateComponent('calibration_delta_e', calibration_delta_e);

    // Calculate weighted composite score
    const score =
      WEIGHTS.sharpness * sharpness +
      WEIGHTS.glare * (1.0 - glare_severity) + // Invert glare (lower is better)
      WEIGHTS.dynamic_range * dynamic_range +
      WEIGHTS.calibration * (1.0 - calibration_delta_e); // Invert calibration error (lower is better)

    // Clamp to [0, 1]
    return Math.max(0.0, Math.min(1.0, score));
  }

  /**
   * Calculate and persist quality score for a master asset from vision analysis
   */
  scoreFromVisionAnalysis(
    masterId: string,
    visionAnalysisId: string,
    metadataRevisionId: string | null,
    calculatedBy: string,
  ): QualityScore {
    // Fetch vision analysis
    const analysis: any = this.db
      .prepare(`SELECT * FROM vision_analysis WHERE analysis_id = ?`)
      .get(visionAnalysisId);

    if (!analysis) {
      throw new Error(`Vision analysis ${visionAnalysisId} not found`);
    }

    // Parse quality signals
    const qualitySignals = JSON.parse(analysis.quality_signals);

    // Extract components
    const sharpness = this.normalizeSharpness(qualitySignals.sharpness);
    const glare_severity = this.normalizeGlareSeverity(qualitySignals.glare_detected, qualitySignals.glare_severity);
    const dynamic_range = this.normalizeDynamicRange(qualitySignals.dynamic_range);
    const calibration_delta_e = this.normalizeCalibrationDeltaE(masterId);

    // Calculate score
    const quality_score = this.calculateScore({
      sharpness,
      glare_severity,
      dynamic_range,
      calibration_delta_e,
    });

    // Persist to database
    const scoreId = randomUUID();
    this.db
      .prepare(
        `INSERT INTO quality_score_history
        (score_id, master_id, quality_score, sharpness, glare_severity, dynamic_range, calibration_delta_e,
         metadata_revision_id, vision_analysis_id, calculated_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        scoreId,
        masterId,
        quality_score,
        sharpness,
        glare_severity,
        dynamic_range,
        calibration_delta_e,
        metadataRevisionId,
        visionAnalysisId,
        calculatedBy,
      );

    // Update master_assets with latest score
    this.db.prepare(`UPDATE master_assets SET quality_score = ? WHERE master_id = ?`).run(quality_score, masterId);

    this.logger.info(
      {
        score_id: scoreId,
        master_id: masterId,
        quality_score: quality_score.toFixed(3),
        sharpness: sharpness.toFixed(3),
        glare_severity: glare_severity.toFixed(3),
        dynamic_range: dynamic_range.toFixed(3),
        calibration_delta_e: calibration_delta_e.toFixed(3),
      },
      'Quality score calculated',
    );

    // Check thresholds and generate alerts
    this.checkThresholds(masterId, quality_score, {
      sharpness,
      glare_severity,
      dynamic_range,
      calibration_delta_e,
    });

    return {
      score_id: scoreId,
      master_id: masterId,
      quality_score,
      sharpness,
      glare_severity,
      dynamic_range,
      calibration_delta_e,
      metadata_revision_id: metadataRevisionId || undefined,
      vision_analysis_id: visionAnalysisId,
      calculated_at: new Date().toISOString(),
      calculated_by: calculatedBy,
    };
  }

  /**
   * Get latest quality score for a master asset
   */
  getScore(masterId: string): QualityScore | null {
    const row: any = this.db
      .prepare(
        `SELECT * FROM quality_score_history
        WHERE master_id = ?
        ORDER BY calculated_at DESC
        LIMIT 1`,
      )
      .get(masterId);

    return row || null;
  }

  /**
   * Get quality score history for a master asset
   */
  getScoreHistory(masterId: string, limit: number = 10): QualityScore[] {
    return this.db
      .prepare(
        `SELECT * FROM quality_score_history
        WHERE master_id = ?
        ORDER BY calculated_at DESC
        LIMIT ?`,
      )
      .all(masterId, limit);
  }

  /**
   * Get quality tier for a score
   */
  getTierForScore(score: number): string {
    if (score >= 0.9) return 'museum';
    if (score >= 0.8) return 'gallery';
    if (score >= 0.7) return 'professional';
    if (score >= 0.6) return 'standard';
    return 'basic';
  }

  /**
   * Get all quality thresholds
   */
  getThresholds(): QualityThreshold[] {
    return this.db.prepare(`SELECT * FROM quality_thresholds ORDER BY min_quality_score DESC`).all();
  }

  /**
   * Check if score meets thresholds and generate alerts
   */
  private checkThresholds(masterId: string, score: number, components: QualityComponents): void {
    const thresholds = this.getThresholds();

    for (const threshold of thresholds) {
      // Check if score falls below this tier
      if (score < threshold.min_quality_score) {
        // Check if individual components also fail
        const componentFailures: string[] = [];

        if (threshold.min_sharpness && components.sharpness < threshold.min_sharpness) {
          componentFailures.push(`sharpness ${(components.sharpness * 100).toFixed(1)}% < ${(threshold.min_sharpness * 100).toFixed(1)}%`);
        }

        if (threshold.max_glare_severity && components.glare_severity > threshold.max_glare_severity) {
          componentFailures.push(`glare ${(components.glare_severity * 100).toFixed(1)}% > ${(threshold.max_glare_severity * 100).toFixed(1)}%`);
        }

        if (threshold.min_dynamic_range && components.dynamic_range < threshold.min_dynamic_range) {
          componentFailures.push(`dynamic_range ${(components.dynamic_range * 100).toFixed(1)}% < ${(threshold.min_dynamic_range * 100).toFixed(1)}%`);
        }

        if (threshold.max_calibration_delta_e && components.calibration_delta_e > threshold.max_calibration_delta_e) {
          componentFailures.push(`calibration ${(components.calibration_delta_e * 100).toFixed(1)}% > ${(threshold.max_calibration_delta_e * 100).toFixed(1)}%`);
        }

        // Generate alert
        const severity = this.determineSeverity(threshold.tier, componentFailures.length);
        const message = `Quality score ${(score * 100).toFixed(1)}% below ${threshold.tier} threshold (${(threshold.min_quality_score * 100).toFixed(1)}%)${componentFailures.length > 0 ? `. Failed components: ${componentFailures.join(', ')}` : ''}`;

        this.createAlert(masterId, 'score_below_threshold', severity, score, threshold.tier, threshold.min_quality_score, message);
        break; // Only alert for the highest tier failure
      }
    }

    // Check for regression (if previous score exists)
    const previousScore = this.getPreviousScore(masterId);
    if (previousScore && previousScore.quality_score - score > 0.1) {
      // Drop of 10%+ is concerning
      const message = `Quality regression detected: ${(previousScore.quality_score * 100).toFixed(1)}% → ${(score * 100).toFixed(1)}% (${((previousScore.quality_score - score) * 100).toFixed(1)}% drop)`;
      this.createAlert(masterId, 'score_regression', 'warning', score, 'regression', previousScore.quality_score, message);
    }
  }

  /**
   * Get previous quality score (2nd most recent)
   */
  private getPreviousScore(masterId: string): QualityScore | null {
    const row: any = this.db
      .prepare(
        `SELECT * FROM quality_score_history
        WHERE master_id = ?
        ORDER BY calculated_at DESC
        LIMIT 1 OFFSET 1`,
      )
      .get(masterId);

    return row || null;
  }

  /**
   * Create quality alert
   */
  private createAlert(
    masterId: string,
    alertType: string,
    severity: string,
    qualityScore: number,
    thresholdTier: string,
    thresholdMinScore: number,
    message: string,
  ): void {
    const alertId = randomUUID();
    this.db
      .prepare(
        `INSERT INTO quality_alerts
        (alert_id, master_id, alert_type, severity, quality_score, threshold_tier, threshold_min_score, message)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(alertId, masterId, alertType, severity, qualityScore, thresholdTier, thresholdMinScore, message);

    this.logger.warn(
      {
        alert_id: alertId,
        master_id: masterId,
        alert_type: alertType,
        severity,
        quality_score: qualityScore.toFixed(3),
        message,
      },
      'Quality alert created',
    );
  }

  /**
   * Determine alert severity based on tier and component failures
   */
  private determineSeverity(tier: string, componentFailureCount: number): 'critical' | 'warning' | 'info' {
    if (tier === 'museum' || tier === 'gallery') {
      return componentFailureCount >= 2 ? 'critical' : 'warning';
    }
    if (tier === 'professional') {
      return componentFailureCount >= 3 ? 'warning' : 'info';
    }
    return 'info';
  }

  /**
   * Get unacknowledged alerts
   */
  getUnacknowledgedAlerts(limit: number = 50): QualityAlert[] {
    return this.db
      .prepare(
        `SELECT * FROM quality_alerts
        WHERE acknowledged = 0
        ORDER BY
          CASE severity
            WHEN 'critical' THEN 1
            WHEN 'warning' THEN 2
            WHEN 'info' THEN 3
          END,
          created_at DESC
        LIMIT ?`,
      )
      .all(limit);
  }

  /**
   * Acknowledge alert
   */
  acknowledgeAlert(alertId: string, acknowledgedBy: string): void {
    this.db
      .prepare(
        `UPDATE quality_alerts
        SET acknowledged = 1, acknowledged_at = datetime('now'), acknowledged_by = ?
        WHERE alert_id = ?`,
      )
      .run(acknowledgedBy, alertId);
  }

  // ============================================================================
  // Normalization Helpers
  // ============================================================================

  /**
   * Normalize sharpness from vision analysis (0.0-1.0)
   */
  private normalizeSharpness(sharpness: number): number {
    // Vision analysis already returns 0.0-1.0
    return Math.max(0.0, Math.min(1.0, sharpness));
  }

  /**
   * Normalize glare severity from vision analysis
   */
  private normalizeGlareSeverity(glareDetected: boolean, glareSeverity?: string): number {
    if (!glareDetected) return 0.0;

    // Map glare severity string to 0.0-1.0
    const severityMap: Record<string, number> = {
      none: 0.0,
      minimal: 0.2,
      low: 0.3,
      moderate: 0.5,
      high: 0.7,
      severe: 0.9,
      extreme: 1.0,
    };

    return severityMap[glareSeverity?.toLowerCase() || 'moderate'] ?? 0.5;
  }

  /**
   * Normalize dynamic range from vision analysis (0.0-1.0)
   */
  private normalizeDynamicRange(dynamicRange: number): number {
    // Vision analysis returns dynamic range as 0.0-1.0
    return Math.max(0.0, Math.min(1.0, dynamicRange));
  }

  /**
   * Normalize calibration delta-E from optical precision signals
   * Returns 0.0 (perfect) to 1.0 (worst)
   */
  private normalizeCalibrationDeltaE(masterId: string): number {
    // Try to get calibration delta-E from optical_precision_signals table
    const signal: any = this.db
      .prepare(
        `SELECT calibration_delta_e FROM optical_precision_signals
        WHERE master_id = ?
        ORDER BY captured_at DESC
        LIMIT 1`,
      )
      .get(masterId);

    if (!signal || signal.calibration_delta_e === null) {
      // No calibration data available, assume perfect calibration
      return 0.0;
    }

    // Delta-E < 1.0 is perfect, Delta-E > 10.0 is unacceptable
    // Normalize to 0.0-1.0 scale
    const deltaE = signal.calibration_delta_e;
    if (deltaE <= 1.0) return 0.0;
    if (deltaE >= 10.0) return 1.0;

    // Linear scale between 1.0 and 10.0
    return (deltaE - 1.0) / 9.0;
  }

  /**
   * Validate component value is in valid range
   */
  private validateComponent(name: string, value: number): void {
    if (typeof value !== 'number' || isNaN(value)) {
      throw new Error(`Invalid ${name}: must be a number`);
    }
    if (value < 0.0 || value > 1.0) {
      throw new Error(`Invalid ${name}: must be between 0.0 and 1.0 (got ${value})`);
    }
  }

  /**
   * Get quality statistics
   */
  getStats(days: number = 30): {
    total_scores: number;
    avg_quality_score: number;
    by_tier: Record<string, number>;
    avg_sharpness: number;
    avg_glare_severity: number;
    avg_dynamic_range: number;
    avg_calibration_delta_e: number;
  } {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const stats: any = this.db
      .prepare(
        `SELECT
          COUNT(*) as total,
          AVG(quality_score) as avg_score,
          AVG(sharpness) as avg_sharpness,
          AVG(glare_severity) as avg_glare,
          AVG(dynamic_range) as avg_dynamic_range,
          AVG(calibration_delta_e) as avg_calibration
        FROM quality_score_history
        WHERE calculated_at >= ?`,
      )
      .get(since);

    const byTier: any[] = this.db
      .prepare(
        `SELECT
          CASE
            WHEN quality_score >= 0.9 THEN 'museum'
            WHEN quality_score >= 0.8 THEN 'gallery'
            WHEN quality_score >= 0.7 THEN 'professional'
            WHEN quality_score >= 0.6 THEN 'standard'
            ELSE 'basic'
          END as tier,
          COUNT(*) as count
        FROM quality_score_history
        WHERE calculated_at >= ?
        GROUP BY tier`,
      )
      .all(since);

    const tierMap: Record<string, number> = {};
    for (const row of byTier) {
      tierMap[row.tier] = row.count;
    }

    return {
      total_scores: stats.total || 0,
      avg_quality_score: Math.round((stats.avg_score || 0) * 1000) / 1000,
      by_tier: tierMap,
      avg_sharpness: Math.round((stats.avg_sharpness || 0) * 1000) / 1000,
      avg_glare_severity: Math.round((stats.avg_glare || 0) * 1000) / 1000,
      avg_dynamic_range: Math.round((stats.avg_dynamic_range || 0) * 1000) / 1000,
      avg_calibration_delta_e: Math.round((stats.avg_calibration || 0) * 1000) / 1000,
    };
  }
}

export default QualityScoringService;
