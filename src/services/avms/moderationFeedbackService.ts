export class ModerationFeedbackService {
  private db: any;
  private logger: any;

  constructor(db: any, logger?: any) {
    this.db = db;
    this.logger = logger || console;
  }

  logDecision(scanId: string, decision: string, moderatorId?: string): void {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE avms_scan_results SET decision = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE scan_id = ?',
    ).run(decision, moderatorId ?? null, now, now, scanId);
  }

  getTrainingExport(since?: string): any[] {
    const sinceClause = since ? 'AND reviewed_at >= ?' : '';
    const params: any[] = [];
    if (since) params.push(since);

    return this.db.prepare(`
      SELECT scan_id, upload_path, nsfw_score, logo_score, character_score,
             decision, decision_reason, reviewed_by
      FROM avms_scan_results
      WHERE reviewed_by IS NOT NULL ${sinceClause}
      ORDER BY reviewed_at DESC
    `).all(...params);
  }

  getFalsePositiveRate(since?: string): { total: number; falsePositives: number; rate: number } {
    const sinceClause = since ? 'AND reviewed_at >= ?' : '';
    const params: any[] = [];
    if (since) params.push(since);

    const total = this.db.prepare(`
      SELECT COUNT(*) as c FROM avms_scan_results WHERE reviewed_by IS NOT NULL ${sinceClause}
    `).get(...params) as any;

    // False positives: items that were blocked/pending_review by AI but approved by human
    const fp = this.db.prepare(`
      SELECT COUNT(*) as c FROM avms_scan_results
      WHERE reviewed_by IS NOT NULL AND decision = 'approved'
      AND (nsfw_score > 0.5 OR logo_score > 0.5 OR character_score > 0.5) ${sinceClause}
    `).get(...params) as any;

    const totalCount = total?.c ?? 0;
    const fpCount = fp?.c ?? 0;
    return {
      total: totalCount,
      falsePositives: fpCount,
      rate: totalCount > 0 ? fpCount / totalCount : 0,
    };
  }
}
