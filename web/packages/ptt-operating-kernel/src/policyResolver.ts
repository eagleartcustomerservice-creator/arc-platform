import type { RegimeClass, RuntimeDiagnostics, ModeThresholds } from './types.js';
import { classifyRegime } from './regimeClassifier.js';
import type { ModePolicyConfig, ModePolicy, FullHookResult } from './policyTypes.js';

export function getModePolicy(regime: RegimeClass, config: ModePolicyConfig): ModePolicy {
  const policy = config.policies[regime];
  if (!policy) throw new Error(`Missing policy for regime: ${regime}`);
  return policy;
}

export function resolveRuntimeMode(
  diagnostics: RuntimeDiagnostics,
  config: ModePolicyConfig,
  thresholds?: ModeThresholds,
): { regime: RegimeClass; policy: ModePolicy } {
  const t = thresholds ?? {
    deltaOwned: config.classifier.thresholds.delta_owned,
    deltaMixed: config.classifier.thresholds.delta_mixed,
    bridgeHigh: config.classifier.thresholds.bridge_high,
    thresholdApproach: config.classifier.thresholds.threshold_approach,
    thresholdTrue: config.classifier.thresholds.threshold_true,
    thresholdCore: config.classifier.thresholds.threshold_core,
    muBoundary: config.classifier.thresholds.mu_boundary,
  };
  const regime = classifyRegime(diagnostics, t);
  return { regime, policy: getModePolicy(regime, config) };
}

export function applyAllModeHooks(
  diagnostics: RuntimeDiagnostics,
  config: ModePolicyConfig,
): FullHookResult {
  const { regime, policy } = resolveRuntimeMode(diagnostics, config);
  return {
    regime,
    policy,
    scheduler: { schedulerMode: policy.scheduler.mode, preemptionEnabled: policy.scheduler.preemption, taskBias: policy.scheduler.taskBias },
    checkpoint: { cadence: policy.checkpoint.cadence, immutability: policy.checkpoint.immutability, rollbackRequired: policy.checkpoint.rollbackRequired },
    ui: { emphasis: policy.ui.emphasis, warningLevel: policy.ui.warningLevel, centerLock: policy.ui.centerLock, animationProfile: policy.ui.animationProfile },
    backend: { profile: policy.backend.profile, allowSwitching: policy.backend.allowSwitching, trustedOnly: policy.backend.trustedOnly },
  };
}
