export type CortexMode = 'listen' | 'draft' | 'execute';

export type CortexRiskTier = 0 | 1 | 2;

export type PolicyOutcome = 'allow' | 'deny' | 'needs_confirmation';

export interface PolicyDecision {
  outcome: PolicyOutcome;
  reason: string;
  requiresVoiceConfirmation: boolean;
  requiresVisualConfirmation: boolean;
  requiredMode?: CortexMode;
}

export interface PolicyEvaluationInput {
  actionId: string;
  riskTier: CortexRiskTier;
  mode: CortexMode;
  bulkCount?: number;
  voiceConfirmed?: boolean;
  visualConfirmed?: boolean;
  uiConfirmed?: boolean;
  regimeClass?: string;
}

export const CORTEX_RISK_LABELS: Record<CortexRiskTier, 'tier0' | 'tier1' | 'tier2'> = {
  0: 'tier0',
  1: 'tier1',
  2: 'tier2',
};
