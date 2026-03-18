import type { PolicyDecision, PolicyEvaluationInput } from '../domain/policy.js';

function isDeleteAction(actionId: string): boolean {
  return actionId.includes('delete') || actionId.endsWith('.remove');
}

function isSendAction(actionId: string): boolean {
  return actionId === 'gmail.send_draft' || actionId === 'mail.send';
}

export class PolicyEngine {
  evaluate(input: PolicyEvaluationInput): PolicyDecision {
    if (isDeleteAction(input.actionId)) {
      return {
        outcome: 'deny',
        reason: 'DELETE_NOT_IMPLEMENTED_V0_1',
        requiresVoiceConfirmation: false,
        requiresVisualConfirmation: false,
      };
    }

    if (input.mode === 'listen' && input.riskTier > 0) {
      return {
        outcome: 'deny',
        reason: 'LISTEN_MODE_TIER0_ONLY',
        requiresVoiceConfirmation: false,
        requiresVisualConfirmation: false,
      };
    }

    if (input.bulkCount && input.bulkCount > 1) {
      return {
        outcome: 'needs_confirmation',
        reason: 'BULK_CONFIRMATION_REQUIRED',
        requiresVoiceConfirmation: true,
        requiresVisualConfirmation: false,
      };
    }

    if (input.riskTier === 2) {
      if (input.mode !== 'execute') {
        return {
          outcome: 'needs_confirmation',
          reason: 'EXECUTE_MODE_REQUIRED',
          requiredMode: 'execute',
          requiresVoiceConfirmation: false,
          requiresVisualConfirmation: false,
        };
      }

      if (isSendAction(input.actionId)) {
        const voiceConfirmed = input.voiceConfirmed === true;
        const visualConfirmed = (input.visualConfirmed === true) || (input.uiConfirmed === true);
        if (!voiceConfirmed || !visualConfirmed) {
          return {
            outcome: 'needs_confirmation',
            reason: 'DUAL_CONFIRMATION_REQUIRED',
            requiredMode: 'execute',
            requiresVoiceConfirmation: !voiceConfirmed,
            requiresVisualConfirmation: !visualConfirmed,
          };
        }
      }
    }

    if (input.mode === 'draft' && input.riskTier > 1) {
      return {
        outcome: 'needs_confirmation',
        reason: 'DRAFT_MODE_DISALLOWS_TIER2',
        requiredMode: 'execute',
        requiresVoiceConfirmation: false,
        requiresVisualConfirmation: false,
      };
    }

    return {
      outcome: 'allow',
      reason: 'POLICY_ALLOW',
      requiresVoiceConfirmation: false,
      requiresVisualConfirmation: false,
    };
  }
}
