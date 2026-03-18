import type { CortexRiskTier } from './policy.js';

export interface PlanStep {
  stepId: string;
  actionId: string;
  description: string;
  riskTier: CortexRiskTier;
  input: Record<string, unknown>;
}

export interface PlanSpec {
  summary: string;
  riskTier: CortexRiskTier;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
  steps: PlanStep[];
}
