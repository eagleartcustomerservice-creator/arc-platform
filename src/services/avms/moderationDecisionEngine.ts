export interface ModerationThresholds {
  nsfwBlock: number;
  logoBlock: number;
  characterReview: number;
}

export type ModerationDecision = 'approved' | 'blocked' | 'pending_review';

const DEFAULT_THRESHOLDS: ModerationThresholds = {
  nsfwBlock: 0.70,
  logoBlock: 0.85,
  characterReview: 0.80,
};

export class ModerationDecisionEngine {
  private db: any;
  private thresholds: ModerationThresholds;

  constructor(db: any, thresholds?: Partial<ModerationThresholds>) {
    this.db = db;
    this.thresholds = { ...DEFAULT_THRESHOLDS, ...thresholds };
  }

  evaluate(scanResult: any): { decision: ModerationDecision; reason: string } {
    const nsfw = scanResult.nsfw_score ?? 0;
    const logo = scanResult.logo_score ?? 0;
    const character = scanResult.character_score ?? 0;

    if (nsfw > this.thresholds.nsfwBlock) {
      return { decision: 'blocked', reason: `NSFW score ${nsfw.toFixed(2)} exceeds threshold ${this.thresholds.nsfwBlock}` };
    }
    if (logo > this.thresholds.logoBlock) {
      return { decision: 'blocked', reason: `Logo detection ${logo.toFixed(2)} exceeds threshold ${this.thresholds.logoBlock}` };
    }
    if (character > this.thresholds.characterReview) {
      return { decision: 'pending_review', reason: `Character similarity ${character.toFixed(2)} exceeds review threshold ${this.thresholds.characterReview}` };
    }
    return { decision: 'approved', reason: 'All scores below thresholds' };
  }

  applyDecision(scanId: string, decision: ModerationDecision, reason: string): void {
    const now = new Date().toISOString();
    this.db.prepare(
      'UPDATE avms_scan_results SET decision = ?, decision_reason = ?, updated_at = ? WHERE scan_id = ?',
    ).run(decision, reason, now, scanId);
  }

  getThresholds(): ModerationThresholds { return { ...this.thresholds }; }

  updateThresholds(t: Partial<ModerationThresholds>): void {
    Object.assign(this.thresholds, t);
  }
}
