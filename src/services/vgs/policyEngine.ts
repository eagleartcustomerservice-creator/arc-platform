export type GovernanceDecision = 'approve' | 'review' | 'quarantine' | 'reject';

export interface PolicyThresholds {
  approveBelow: number;
  reviewBelow: number;
  quarantineBelow: number;
  // above quarantineBelow = reject
}

const DEFAULT_THRESHOLDS: PolicyThresholds = {
  approveBelow: 0.30,
  reviewBelow: 0.65,
  quarantineBelow: 0.85,
};

export class PolicyEngine {
  private thresholds: PolicyThresholds;

  constructor(thresholds?: Partial<PolicyThresholds>) {
    this.thresholds = { ...DEFAULT_THRESHOLDS, ...thresholds };
  }

  evaluate(riskScore: number): { decision: GovernanceDecision; reason: string } {
    if (riskScore < this.thresholds.approveBelow) {
      return { decision: 'approve', reason: `Risk ${riskScore.toFixed(3)} below approve threshold ${this.thresholds.approveBelow}` };
    }
    if (riskScore < this.thresholds.reviewBelow) {
      return { decision: 'review', reason: `Risk ${riskScore.toFixed(3)} requires moderator review` };
    }
    if (riskScore < this.thresholds.quarantineBelow) {
      return { decision: 'quarantine', reason: `Risk ${riskScore.toFixed(3)} — content quarantined pending investigation` };
    }
    return { decision: 'reject', reason: `Risk ${riskScore.toFixed(3)} exceeds reject threshold` };
  }

  getThresholds(): PolicyThresholds { return { ...this.thresholds }; }
  updateThresholds(t: Partial<PolicyThresholds>): void { Object.assign(this.thresholds, t); }
}
