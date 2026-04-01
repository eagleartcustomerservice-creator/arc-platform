export type RegimeClass = 'D' | 'Q' | 'X' | 'C' | 'A' | 'T' | 'T_core';

export interface RuntimeDiagnostics {
  mu: number;           // smallest eigenvalue of Ω (control stability)
  delta: number;        // dominance gap f_(1) - f_(2)
  bridgeLoad: number;   // f_QD + f_ED
  entropy: number;      // regime entropy S_reg
  readiness: number;    // R_Θ^(metric) full readiness functional
  dominantChannel: 'Q' | 'EM' | 'D' | 'QD' | 'ED';
}

export interface ModeThresholds {
  deltaOwned: number;       // 0.5 - threshold for "owned" stable regime
  deltaMixed: number;       // 0.15 - threshold for "mixed/competitive" regime
  bridgeHigh: number;       // 0.15 - high bridge load threshold
  thresholdApproach: number; // 0.1 - readiness threshold for approach regime
  thresholdTrue: number;     // 0.5 - readiness threshold for true threshold regime
  thresholdCore: number;     // 0.8 - readiness threshold for core threshold
  muBoundary: number;        // 0.0 - mu sign boundary
}

export const DEFAULT_THRESHOLDS: ModeThresholds = {
  deltaOwned: 0.5,
  deltaMixed: 0.15,
  bridgeHigh: 0.15,
  thresholdApproach: 0.1,
  thresholdTrue: 0.5,
  thresholdCore: 0.8,
  muBoundary: 0.0,
};
