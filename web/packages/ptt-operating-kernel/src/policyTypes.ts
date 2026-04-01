export interface ModePolicy {
  label: string;
  routing: { owner: string; routeChurn: string; bridgePriority: string; };
  checkpoint: { cadence: string; immutability: string; rollbackRequired: boolean; };
  ui: { emphasis: string[]; warningLevel: string; centerLock: boolean; animationProfile: string; };
  scheduler: { mode: string; preemption: boolean; taskBias: string[]; };
  backend: { profile: string; allowSwitching: boolean; trustedOnly: boolean; };
}

export interface ModePolicyConfig {
  version: string;
  classifier: {
    regimes: string[];
    thresholds: {
      delta_owned: number; delta_mixed: number; bridge_high: number;
      threshold_approach: number; threshold_true: number; threshold_core: number;
      mu_boundary: number;
    };
    decision_order: string[];
  };
  policies: Record<string, ModePolicy>;
}

export interface SchedulerHookResult { schedulerMode: string; preemptionEnabled: boolean; taskBias: string[]; }
export interface CheckpointHookResult { cadence: string; immutability: string; rollbackRequired: boolean; }
export interface UiHookResult { emphasis: string[]; warningLevel: string; centerLock: boolean; animationProfile: string; }
export interface BackendHookResult { profile: string; allowSwitching: boolean; trustedOnly: boolean; }

export interface FullHookResult {
  regime: import('./types.js').RegimeClass;
  policy: ModePolicy;
  scheduler: SchedulerHookResult;
  checkpoint: CheckpointHookResult;
  ui: UiHookResult;
  backend: BackendHookResult;
}
