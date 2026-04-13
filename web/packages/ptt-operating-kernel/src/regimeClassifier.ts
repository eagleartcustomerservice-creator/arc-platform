import type { RegimeClass, RuntimeDiagnostics, ModeThresholds } from './types.js';
import { DEFAULT_THRESHOLDS } from './types.js';

export function classifyRegime(
  d: RuntimeDiagnostics,
  t: ModeThresholds = DEFAULT_THRESHOLDS
): RegimeClass {
  // Priority order: T_core > T > A > C > X > Q > D
  if (d.readiness >= t.thresholdCore) return 'T_core';
  if (d.readiness >= t.thresholdTrue) return 'T';
  if (d.readiness >= t.thresholdApproach) return 'A';
  if (d.mu < t.muBoundary && d.delta <= t.deltaMixed && d.bridgeLoad >= t.bridgeHigh) return 'C';
  if (d.delta <= t.deltaMixed && d.readiness < t.thresholdApproach) return 'X';
  if (d.dominantChannel === 'Q' && d.delta > t.deltaOwned && d.readiness < t.thresholdApproach) return 'Q';
  if (d.dominantChannel === 'D' && d.delta > t.deltaOwned && d.readiness < t.thresholdApproach) return 'D';
  // Conservative fallback
  return d.dominantChannel === 'Q' ? 'Q' : 'D';
}
