/**
 * ML Feature Extractor
 *
 * Extracts normalized feature vectors from the DB for each ML module.
 * Normalization params (min/max) are stored inside weights_json so that
 * production inference uses identical normalization as training.
 *
 * All methods return safe defaults (zeros/empty arrays) if data is missing.
 */

/** Paper type one-hot vocabulary (order matters — must match training) */
const PAPER_TYPES = [
  'fine_art_matte',
  'fine_art_smooth',
  'glossy',
  'satin',
  'canvas',
  'metallic',
  'baryta',
  'other',
];

/** Print queue state index (for turnaround features) */
const QUEUE_STATES = [
  'print_job_issued',
  'claimed',
  'printing',
  'printed_qc_pending',
  'qc_passed',
  'packed',
  'shipment_created',
  'shipped',
];

/** Defect keyword vocabulary for bag-of-words (matches DEFECT_KEYWORD_MAP keys) */
const DEFECT_VOCAB = [
  'banding', 'band', 'streak', 'line',
  'color', 'shift', 'gamut',
  'align', 'offset', 'register',
  'jam', 'feed',
  'head_strike', 'strike',
  'nozzle', 'clog', 'missing',
  'substrate', 'paper',
  'handling', 'scratch', 'bend', 'crease',
  'pixelat', 'blurr', 'resolution',
  'bleed', 'spread', 'feather',
];

export interface InteractionTriple {
  personId: string;
  masterId: string;
  weight: number;
}

export class MlFeatureExtractor {
  constructor(private db: any) {}

  /**
   * Extract feature vector for preflight risk scoring.
   * Features: [file_size_kb_norm, sharpness, glare_binary, dynamic_range,
   *            print_area_norm, queue_depth_norm, partner_defect_rate]
   * Length: 7
   */
  extractPreflightFeatures(queueId: string, normParams?: Record<string, any>): number[] {
    const job: any = this.db
      .prepare(
        `SELECT pq.queue_id, pq.order_id, pq.created_at as queue_created,
                po.master_id, po.print_size, po.paper_type, po.partner_id,
                sps.width_inches, sps.height_inches
         FROM print_queue pq
         JOIN print_orders po ON pq.order_id = po.order_id
         LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
         WHERE pq.queue_id = ?`,
      )
      .get(queueId);

    if (!job) return new Array(7).fill(0);

    // Feature 1: file size in KB (normalized 0-1, clamp at 50MB)
    let fileSizeKb = 0;
    if (job.master_id) {
      const media: any = this.db
        .prepare(
          `SELECT mf.file_size_bytes
           FROM media_files mf
           JOIN master_asset_media mam ON mam.file_id = mf.file_id
           WHERE mam.master_id = ?
           ORDER BY mf.uploaded_at DESC LIMIT 1`,
        )
        .get(job.master_id);
      fileSizeKb = media ? media.file_size_bytes / 1024 : 0;
    }
    const maxFileSizeKb = normParams?.max_file_size_kb ?? 50000;
    const fileSizeNorm = Math.min(fileSizeKb / maxFileSizeKb, 1);

    // Features 2-4: vision quality signals
    let sharpness = 0.5; // default neutral
    let glareBinary = 0;
    let dynamicRange = 0.5;
    if (job.master_id) {
      const vision: any = this.db
        .prepare(
          `SELECT quality_signals FROM vision_analysis
           WHERE master_id = ? ORDER BY analyzed_at DESC LIMIT 1`,
        )
        .get(job.master_id);

      if (vision?.quality_signals) {
        try {
          const q = JSON.parse(vision.quality_signals);
          if (typeof q.sharpness === 'number') sharpness = Math.max(0, Math.min(1, q.sharpness));
          if (q.glare_detected) glareBinary = q.glare_severity === 'high' ? 1 : 0.5;
          if (typeof q.dynamic_range === 'number') dynamicRange = Math.max(0, Math.min(1, q.dynamic_range));
        } catch { /* invalid JSON */ }
      }
    }

    // Feature 5: print area normalized (0-1, clamp at 2000 sq in)
    const area = (job.width_inches ?? 0) * (job.height_inches ?? 0);
    const maxArea = normParams?.max_area_sqin ?? 2000;
    const areaNorm = Math.min(area / maxArea, 1);

    // Feature 6: queue depth (backlog) normalized (0-1, clamp at 100)
    const queueDepth: any = this.db
      .prepare(
        `SELECT COUNT(*) as pending FROM print_queue
         WHERE state IN ('print_job_issued', 'claimed', 'printing')
           AND created_at < ?`,
      )
      .get(job.queue_created || new Date().toISOString());
    const depthNorm = Math.min((queueDepth?.pending ?? 0) / 100, 1);

    // Feature 7: partner historical defect rate (0-1)
    let partnerDefectRate = 0;
    if (job.partner_id) {
      const stats: any = this.db
        .prepare(
          `SELECT COUNT(*) as total,
                  SUM(CASE WHEN pqr.passed = 0 THEN 1 ELSE 0 END) as failed
           FROM print_qc_reports pqr
           JOIN print_queue pq2 ON pqr.queue_id = pq2.queue_id
           JOIN print_orders po2 ON pq2.order_id = po2.order_id
           WHERE po2.partner_id = ?
             AND pqr.created_at > datetime('now', '-90 days')`,
        )
        .get(job.partner_id);
      if (stats && stats.total > 0) {
        partnerDefectRate = stats.failed / stats.total;
      }
    }

    return [fileSizeNorm, sharpness, glareBinary, dynamicRange, areaNorm, depthNorm, partnerDefectRate];
  }

  /**
   * Extract bag-of-words feature vector for defect detection.
   * Uses the DEFECT_VOCAB vocabulary over defect_codes + notes text.
   * Length: DEFECT_VOCAB.length
   */
  extractDefectFeatures(qcId: string): number[] {
    const qcReport: any = this.db
      .prepare(
        `SELECT defect_codes, notes FROM print_qc_reports
         WHERE qc_id = ? AND passed = 0`,
      )
      .get(qcId);

    const vector = new Array(DEFECT_VOCAB.length).fill(0);

    if (!qcReport) return vector;

    // Build combined text from defect_codes JSON + notes
    const parts: string[] = [];
    if (qcReport.defect_codes) {
      try {
        const codes: string[] = JSON.parse(qcReport.defect_codes);
        parts.push(...codes.map((c: string) => c.toLowerCase()));
      } catch { /* invalid JSON */ }
    }
    if (qcReport.notes) parts.push(qcReport.notes.toLowerCase());
    const text = parts.join(' ');

    // Set 1 for each vocab term present
    for (let i = 0; i < DEFECT_VOCAB.length; i++) {
      if (text.includes(DEFECT_VOCAB[i])) vector[i] = 1;
    }

    return vector;
  }

  /**
   * Extract feature vector for turnaround time prediction.
   * Features: [queue_depth_norm, print_area_norm, state_idx_norm,
   *            ...paper_type_onehot (8)]
   * Length: 3 + PAPER_TYPES.length = 11
   */
  extractTurnaroundFeatures(queueId: string, normParams?: Record<string, any>): number[] {
    const job: any = this.db
      .prepare(
        `SELECT pq.queue_id, pq.order_id, pq.state, pq.created_at as queue_created,
                po.print_size, po.paper_type, po.partner_id,
                sps.width_inches, sps.height_inches
         FROM print_queue pq
         JOIN print_orders po ON pq.order_id = po.order_id
         LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
         WHERE pq.queue_id = ?`,
      )
      .get(queueId);

    if (!job) return new Array(3 + PAPER_TYPES.length).fill(0);

    // Feature 1: queue depth normalized
    const queueDepth: any = this.db
      .prepare(
        `SELECT COUNT(*) as pending FROM print_queue
         WHERE state IN ('print_job_issued', 'claimed', 'printing')
           AND created_at < ?`,
      )
      .get(job.queue_created || new Date().toISOString());
    const depthNorm = Math.min((queueDepth?.pending ?? 0) / 100, 1);

    // Feature 2: print area normalized
    const area = (job.width_inches ?? 0) * (job.height_inches ?? 0);
    const maxArea = normParams?.max_area_sqin ?? 2000;
    const areaNorm = Math.min(area / maxArea, 1);

    // Feature 3: current state index normalized (0-1 over 8 states)
    const stateIdx = QUEUE_STATES.indexOf(job.state);
    const stateNorm = stateIdx >= 0 ? stateIdx / (QUEUE_STATES.length - 1) : 0;

    // Features 4-11: paper type one-hot
    const paperType3 = (job.paper_type ?? '').toLowerCase().replace(/[- ]/g, '_');
    const matchedIdx = PAPER_TYPES.indexOf(paperType3);
    const effectiveIdx = matchedIdx >= 0 ? matchedIdx : PAPER_TYPES.indexOf('other');
    const paperTypeOneHot: number[] = PAPER_TYPES.map((_, i) => (i === effectiveIdx ? 1 : 0));

    return [depthNorm, areaNorm, stateNorm, ...paperTypeOneHot];
  }

  /**
   * Extract interaction matrix triples for recommendation engine.
   * Returns all (person_id, master_id, sum(weight)) from user_interactions.
   */
  extractInteractionMatrix(daysBack: number = 180): InteractionTriple[] {
    const since = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString();

    const rows: any[] = this.db
      .prepare(
        `SELECT person_id, master_id, SUM(weight) AS total_weight
         FROM user_interactions
         WHERE created_at > ?
         GROUP BY person_id, master_id`,
      )
      .all(since);

    return rows.map((row) => ({
      personId: row.person_id,
      masterId: row.master_id,
      weight: row.total_weight,
    }));
  }

  /**
   * Extract batch training data for preflight risk (for retraining script).
   * Returns rows with features + label (0=pass, 1=fail).
   */
  extractPreflightTrainingData(): Array<{ features: number[]; label: number }> {
    const rows: any[] = this.db
      .prepare(
        `SELECT prs.queue_id, prs.risk_score,
                mf.file_size_bytes,
                va.quality_signals,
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

    return rows.map((row) => {
      const fileSizeKb = (row.file_size_bytes ?? 0) / 1024;
      const fileSizeNorm = Math.min(fileSizeKb / 50000, 1);
      let sharpness = 0.5;
      let glareBinary = 0;
      let dynamicRange = 0.5;
      if (row.quality_signals) {
        try {
          const q = JSON.parse(row.quality_signals);
          if (typeof q.sharpness === 'number') sharpness = Math.max(0, Math.min(1, q.sharpness));
          if (q.glare_detected) glareBinary = q.glare_severity === 'high' ? 1 : 0.5;
          if (typeof q.dynamic_range === 'number') dynamicRange = Math.max(0, Math.min(1, q.dynamic_range));
        } catch { /* ignore */ }
      }
      const areaNorm = Math.min((row.print_area ?? 0) / 2000, 1);
      return {
        features: [fileSizeNorm, sharpness, glareBinary, dynamicRange, areaNorm, 0, 0],
        label: row.actual_failure ?? 0,
      };
    });
  }

  /**
   * Extract batch training data for turnaround prediction.
   * Returns rows with features + actual_hours label.
   */
  extractTurnaroundTrainingData(): Array<{ features: number[]; label: number }> {
    const rows: any[] = this.db
      .prepare(
        `SELECT tp.queue_id, po.paper_type, po.print_size,
                sps.width_inches * sps.height_inches AS print_area,
                tp.actual_hours
         FROM turnaround_predictions tp
         JOIN print_orders po ON tp.order_id = po.order_id
         LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
         WHERE tp.actual_hours IS NOT NULL
           AND tp.actual_hours > 0
           AND tp.actual_hours < 500`,
      )
      .all();

    return rows.map((row) => {
      const areaNorm = Math.min((row.print_area ?? 0) / 2000, 1);
      const paperTypeTrain = (row.paper_type ?? '').toLowerCase().replace(/[- ]/g, '_');
      const matchedIdxTrain = PAPER_TYPES.indexOf(paperTypeTrain);
      const effectiveIdxTrain = matchedIdxTrain >= 0 ? matchedIdxTrain : PAPER_TYPES.indexOf('other');
      const paperOneHot: number[] = PAPER_TYPES.map((_, i) => (i === effectiveIdxTrain ? 1 : 0));
      return {
        features: [0, areaNorm, 0, ...paperOneHot],
        label: row.actual_hours,
      };
    });
  }

  /**
   * Extract batch training data for defect detection.
   * Returns rows with text (defect_codes + notes) + label (defect_category).
   */
  extractDefectTrainingData(): Array<{ text: string; label: string }> {
    const rows: any[] = this.db
      .prepare(
        `SELECT dc.defect_category AS label, qr.defect_codes, qr.notes
         FROM defect_classifications dc
         JOIN print_qc_reports qr ON dc.qc_id = qr.qc_id
         WHERE dc.confidence >= 0.65`,
      )
      .all();

    return rows.map((row) => {
      const parts: string[] = [];
      if (row.defect_codes) {
        try {
          const codes: string[] = JSON.parse(row.defect_codes);
          parts.push(...codes.map((c: string) => c.toLowerCase()));
        } catch { /* ignore */ }
      }
      if (row.notes) parts.push(row.notes.toLowerCase());
      return {
        text: parts.join(' '),
        label: row.label,
      };
    });
  }

  /** Expose DEFECT_VOCAB for training script */
  static get DEFECT_VOCAB(): string[] {
    return [...DEFECT_VOCAB];
  }

  /** Expose PAPER_TYPES for training script */
  static get PAPER_TYPES(): string[] {
    return [...PAPER_TYPES];
  }

  /** Expose QUEUE_STATES for training script */
  static get QUEUE_STATES(): string[] {
    return [...QUEUE_STATES];
  }
}

export default MlFeatureExtractor;
