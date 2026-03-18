/**
 * Defect Detection Light Service
 *
 * Classifies QC failure reasons from defect codes and operator notes.
 * Builds defect patterns per printer, paper, size for predictive maintenance.
 * Phase 1: Rules-based classification from defect_codes and keyword matching.
 * Phase 2: Will integrate pretrained image classifier for visual defect detection.
 *
 * Pattern: [Event: lab.qc_failed] -> [Feature Builder] -> [Model] -> [Classification] -> [Corrective Action]
 */

import { randomUUID } from 'crypto';
import { MlModelStore } from './mlModelStore.js';

export type DefectCategory =
  | 'banding'
  | 'color_shift'
  | 'misalignment'
  | 'media_jam'
  | 'head_strike'
  | 'nozzle_clog'
  | 'substrate_defect'
  | 'handling_damage'
  | 'resolution_artifact'
  | 'ink_bleed'
  | 'other';

export type DefectSeverity = 'minor' | 'moderate' | 'severe';

export interface DefectClassificationResult {
  classification_id: string;
  qc_id: string;
  queue_id: string;
  order_id: string;
  defect_category: DefectCategory;
  severity: DefectSeverity;
  root_cause: string | null;
  corrective_action: string | null;
  confidence: number;
  model_version: string;
  processing_ms: number;
}

/** Keyword-to-category mapping for rules-based classification */
const DEFECT_KEYWORD_MAP: Record<string, { category: DefectCategory; root_cause: string; corrective_action: string }> =
  {
    banding: { category: 'banding', root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
    band: { category: 'banding', root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
    streak: { category: 'banding', root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
    line: { category: 'banding', root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
    color: { category: 'color_shift', root_cause: 'icc_profile', corrective_action: 'recalibrate' },
    shift: { category: 'color_shift', root_cause: 'icc_profile', corrective_action: 'recalibrate' },
    gamut: { category: 'color_shift', root_cause: 'icc_profile', corrective_action: 'recalibrate' },
    align: { category: 'misalignment', root_cause: 'mechanical', corrective_action: 'realign_heads' },
    offset: { category: 'misalignment', root_cause: 'mechanical', corrective_action: 'realign_heads' },
    register: { category: 'misalignment', root_cause: 'mechanical', corrective_action: 'realign_heads' },
    jam: { category: 'media_jam', root_cause: 'media_mismatch', corrective_action: 'replace_media' },
    feed: { category: 'media_jam', root_cause: 'media_mismatch', corrective_action: 'replace_media' },
    head_strike: { category: 'head_strike', root_cause: 'mechanical', corrective_action: 'service_printer' },
    strike: { category: 'head_strike', root_cause: 'mechanical', corrective_action: 'service_printer' },
    nozzle: { category: 'nozzle_clog', root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
    clog: { category: 'nozzle_clog', root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
    missing: { category: 'nozzle_clog', root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
    substrate: { category: 'substrate_defect', root_cause: 'media_quality', corrective_action: 'replace_media' },
    paper: { category: 'substrate_defect', root_cause: 'media_quality', corrective_action: 'replace_media' },
    handling: { category: 'handling_damage', root_cause: 'operator_error', corrective_action: 'reprint' },
    scratch: { category: 'handling_damage', root_cause: 'operator_error', corrective_action: 'reprint' },
    bend: { category: 'handling_damage', root_cause: 'operator_error', corrective_action: 'reprint' },
    crease: { category: 'handling_damage', root_cause: 'operator_error', corrective_action: 'reprint' },
    pixelat: { category: 'resolution_artifact', root_cause: 'file_quality', corrective_action: 'upscale_source' },
    blurr: { category: 'resolution_artifact', root_cause: 'file_quality', corrective_action: 'upscale_source' },
    resolution: { category: 'resolution_artifact', root_cause: 'file_quality', corrective_action: 'upscale_source' },
    bleed: { category: 'ink_bleed', root_cause: 'media_mismatch', corrective_action: 'adjust_ink_density' },
    spread: { category: 'ink_bleed', root_cause: 'media_mismatch', corrective_action: 'adjust_ink_density' },
    feather: { category: 'ink_bleed', root_cause: 'media_mismatch', corrective_action: 'adjust_ink_density' },
  };

/** Defect code to category direct mapping */
const DEFECT_CODE_MAP: Record<string, DefectCategory> = {
  BAND: 'banding',
  COLOR: 'color_shift',
  ALIGN: 'misalignment',
  JAM: 'media_jam',
  STRIKE: 'head_strike',
  NOZZLE: 'nozzle_clog',
  MEDIA: 'substrate_defect',
  HANDLING: 'handling_damage',
  RES: 'resolution_artifact',
  BLEED: 'ink_bleed',
};

export class DefectDetectionService {
  private db: any;
  private logger: any;
  private modelVersion: string;
  private trainedClassifier: any; // BayesClassifier | null

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
    this.trainedClassifier = this.loadActiveModel();
    this.modelVersion = this.trainedClassifier ? 'ml-v1' : 'rules-v1';
  }

  /**
   * Load active Naive Bayes classifier from DB weights (null = cold start, use rules-v1).
   */
  private loadActiveModel(): any {
    try {
      const store = new MlModelStore(this.db);
      const weightsJson = store.getActiveWeights('defect_detection');
      if (!weightsJson) return null;
      const { BayesClassifier } = require('natural');
      const parsed = JSON.parse(weightsJson);
      return BayesClassifier.restore(parsed.classifier);
    } catch {
      return null;
    }
  }

  /**
   * Classify a QC failure. Called after lab.qc_failed event.
   */
  classifyDefect(qcId: string): DefectClassificationResult {
    const startTime = Date.now();

    // Fetch QC report
    const qcReport: any = this.db
      .prepare(
        `
      SELECT qc_id, queue_id, order_id, defect_codes, notes
      FROM print_qc_reports
      WHERE qc_id = ? AND passed = 0
    `,
      )
      .get(qcId);

    if (!qcReport) throw new Error(`QC report ${qcId} not found or not a failure`);

    let defectCategory: DefectCategory = 'other';
    let rootCause: string | null = null;
    let correctiveAction: string | null = null;
    let confidence = 0.5;

    // ── ML path: Naive Bayes text classifier ──
    if (this.trainedClassifier) {
      try {
        // Build text from defect_codes + notes
        const parts: string[] = [];
        if (qcReport.defect_codes) {
          try {
            const codes: string[] = JSON.parse(qcReport.defect_codes);
            parts.push(...codes.map((c: string) => c.toLowerCase()));
          } catch { /* ignore */ }
        }
        if (qcReport.notes) parts.push(qcReport.notes.toLowerCase());
        const text = parts.join(' ');

        if (text.trim()) {
          const classified = this.trainedClassifier.classify(text);
          if (classified && classified in Object.fromEntries(
            ['banding','color_shift','misalignment','media_jam','head_strike',
             'nozzle_clog','substrate_defect','handling_damage','resolution_artifact',
             'ink_bleed','other'].map((k) => [k, true]),
          )) {
            defectCategory = classified as DefectCategory;
            confidence = 0.80; // ML classifier confidence
          }
        }
      } catch { /* fall through to rules */ }
    }

    // ── Strategy 1: Parse defect_codes JSON array (runs if ML not used or returned 'other') ──
    if (defectCategory === 'other' && qcReport.defect_codes) {
      try {
        const codes: string[] = JSON.parse(qcReport.defect_codes);
        for (const code of codes) {
          const upper = code.toUpperCase().trim();
          if (DEFECT_CODE_MAP[upper]) {
            defectCategory = DEFECT_CODE_MAP[upper];
            confidence = 0.85; // High confidence from structured codes
            break;
          }
        }
      } catch {
        /* invalid JSON — fall through to notes analysis */
      }
    }

    // ── Strategy 2: Keyword analysis of notes ──
    if (defectCategory === 'other' && qcReport.notes) {
      const notesLower = qcReport.notes.toLowerCase();
      let bestMatch: { category: DefectCategory; root_cause: string; corrective_action: string } | null = null;
      let bestWeight = 0;

      for (const [keyword, mapping] of Object.entries(DEFECT_KEYWORD_MAP)) {
        if (notesLower.includes(keyword)) {
          const weight = keyword.length; // Longer keywords = more specific
          if (weight > bestWeight) {
            bestMatch = mapping;
            bestWeight = weight;
          }
        }
      }

      if (bestMatch) {
        defectCategory = bestMatch.category;
        rootCause = bestMatch.root_cause;
        correctiveAction = bestMatch.corrective_action;
        confidence = 0.65; // Moderate confidence from keyword matching
      }
    }

    // ── Determine severity from defect category ──
    const severityMap: Record<DefectCategory, DefectSeverity> = {
      banding: 'moderate',
      color_shift: 'moderate',
      misalignment: 'moderate',
      media_jam: 'severe',
      head_strike: 'severe',
      nozzle_clog: 'moderate',
      substrate_defect: 'minor',
      handling_damage: 'minor',
      resolution_artifact: 'moderate',
      ink_bleed: 'minor',
      other: 'moderate',
    };

    const severity = severityMap[defectCategory];

    // ── Lookup root cause / corrective action from keyword map if not set ──
    if (!rootCause || !correctiveAction) {
      const defaultActions: Record<DefectCategory, { root_cause: string; corrective_action: string }> = {
        banding: { root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
        color_shift: { root_cause: 'icc_profile', corrective_action: 'recalibrate' },
        misalignment: { root_cause: 'mechanical', corrective_action: 'realign_heads' },
        media_jam: { root_cause: 'media_mismatch', corrective_action: 'replace_media' },
        head_strike: { root_cause: 'mechanical', corrective_action: 'service_printer' },
        nozzle_clog: { root_cause: 'printer_maintenance', corrective_action: 'clean_heads' },
        substrate_defect: { root_cause: 'media_quality', corrective_action: 'replace_media' },
        handling_damage: { root_cause: 'operator_error', corrective_action: 'reprint' },
        resolution_artifact: { root_cause: 'file_quality', corrective_action: 'upscale_source' },
        ink_bleed: { root_cause: 'media_mismatch', corrective_action: 'adjust_ink_density' },
        other: { root_cause: 'unknown', corrective_action: 'escalate' },
      };

      const defaults = defaultActions[defectCategory];
      rootCause = rootCause || defaults.root_cause;
      correctiveAction = correctiveAction || defaults.corrective_action;
    }

    const processingMs = Date.now() - startTime;

    // ── Persist classification ──
    const classificationId = randomUUID();
    this.db
      .prepare(
        `
      INSERT INTO defect_classifications
        (classification_id, qc_id, queue_id, order_id, defect_category,
         severity, root_cause, corrective_action, confidence, model_version, processing_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        classificationId,
        qcId,
        qcReport.queue_id,
        qcReport.order_id,
        defectCategory,
        severity,
        rootCause,
        correctiveAction,
        confidence,
        this.modelVersion,
        processingMs,
      );

    // ── Write to shared ML recommendations table ──
    this.db
      .prepare(
        `
      INSERT INTO ml_recommendations
        (module, entity_type, entity_id, recommendation, confidence, model_version, processing_ms)
      VALUES ('defect_detection', 'print_queue', ?, ?, ?, ?, ?)
    `,
      )
      .run(
        qcReport.queue_id,
        JSON.stringify({
          defect_category: defectCategory,
          severity,
          root_cause: rootCause,
          corrective_action: correctiveAction,
        }),
        confidence,
        this.modelVersion,
        processingMs,
      );

    this.logger.info(
      {
        classification_id: classificationId,
        qc_id: qcId,
        defect_category: defectCategory,
        severity,
        confidence,
      },
      'Defect classified',
    );

    return {
      classification_id: classificationId,
      qc_id: qcId,
      queue_id: qcReport.queue_id,
      order_id: qcReport.order_id,
      defect_category: defectCategory,
      severity,
      root_cause: rootCause,
      corrective_action: correctiveAction,
      confidence,
      model_version: this.modelVersion,
      processing_ms: processingMs,
    };
  }

  /**
   * Get classification for a QC report.
   */
  getClassification(qcId: string): DefectClassificationResult | null {
    const row: any = this.db
      .prepare(
        `
      SELECT * FROM defect_classifications WHERE qc_id = ?
      ORDER BY created_at DESC LIMIT 1
    `,
      )
      .get(qcId);

    return row || null;
  }

  /**
   * Get defect trend for a specific category over time.
   */
  getTrend(category?: string, days: number = 90): Array<{ date: string; count: number; category: string }> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    if (category) {
      return this.db
        .prepare(
          `
        SELECT DATE(created_at) as date, defect_category as category, COUNT(*) as count
        FROM defect_classifications
        WHERE defect_category = ? AND created_at >= ?
        GROUP BY DATE(created_at), defect_category
        ORDER BY date ASC
      `,
        )
        .all(category, since);
    }

    return this.db
      .prepare(
        `
      SELECT DATE(created_at) as date, defect_category as category, COUNT(*) as count
      FROM defect_classifications
      WHERE created_at >= ?
      GROUP BY DATE(created_at), defect_category
      ORDER BY date ASC
    `,
      )
      .all(since);
  }

  /**
   * Get aggregate defect statistics.
   */
  getStats(days: number = 30): {
    total_defects: number;
    by_category: Record<string, number>;
    by_severity: Record<string, number>;
    by_root_cause: Record<string, number>;
    top_corrective_actions: Array<{ action: string; count: number }>;
    avg_confidence: number;
  } {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const total: any = this.db
      .prepare(
        `
      SELECT COUNT(*) as count, AVG(confidence) as avg_conf
      FROM defect_classifications WHERE created_at >= ?
    `,
      )
      .get(since);

    const byCat: any[] = this.db
      .prepare(
        `
      SELECT defect_category, COUNT(*) as count
      FROM defect_classifications WHERE created_at >= ?
      GROUP BY defect_category ORDER BY count DESC
    `,
      )
      .all(since);

    const bySev: any[] = this.db
      .prepare(
        `
      SELECT severity, COUNT(*) as count
      FROM defect_classifications WHERE created_at >= ?
      GROUP BY severity ORDER BY count DESC
    `,
      )
      .all(since);

    const byCause: any[] = this.db
      .prepare(
        `
      SELECT root_cause, COUNT(*) as count
      FROM defect_classifications WHERE created_at >= ? AND root_cause IS NOT NULL
      GROUP BY root_cause ORDER BY count DESC
    `,
      )
      .all(since);

    const topActions: any[] = this.db
      .prepare(
        `
      SELECT corrective_action as action, COUNT(*) as count
      FROM defect_classifications WHERE created_at >= ? AND corrective_action IS NOT NULL
      GROUP BY corrective_action ORDER BY count DESC LIMIT 10
    `,
      )
      .all(since);

    const catMap: Record<string, number> = {};
    for (const row of byCat) catMap[row.defect_category] = row.count;

    const sevMap: Record<string, number> = {};
    for (const row of bySev) sevMap[row.severity] = row.count;

    const causeMap: Record<string, number> = {};
    for (const row of byCause) causeMap[row.root_cause] = row.count;

    return {
      total_defects: total.count || 0,
      by_category: catMap,
      by_severity: sevMap,
      by_root_cause: causeMap,
      top_corrective_actions: topActions,
      avg_confidence: Math.round((total.avg_conf || 0) * 1000) / 1000,
    };
  }
}

export default DefectDetectionService;
