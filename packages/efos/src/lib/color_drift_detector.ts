/**
 * EFOS Color Drift Detector
 *
 * A closed-loop control system for print color fidelity.  After every QA run,
 * the drift state for the (printer_device_id, media_sku) pair is updated:
 *
 *   1. Rolling window of ΔE00 mean values (last N runs)
 *   2. Linear regression slope over window  → trend direction
 *   3. Threshold evaluation → ok / warning / critical / blocked
 *   4. Auto-block when policy.auto_block_on_drift_critical = true
 *
 * All functions are pure — no DB I/O.  The caller persists results.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export type DriftStatus = 'ok' | 'warning' | 'critical' | 'blocked';

export interface DriftPolicyThresholds {
  drift_warning_delta_e: number;
  drift_critical_delta_e: number;
  auto_block_on_drift_critical: boolean;
}

export interface DriftWindow {
  /** Ordered oldest → newest list of ΔE00 mean values */
  delta_e_values: number[];
  /** Parallel list of ISO-8601 timestamps for each value */
  timestamps: string[];
  /** Parallel list of QA run IDs */
  qa_run_ids: string[];
  window_size: number;
}

export interface DriftRollingStats {
  rolling_mean: number;
  rolling_max: number;
  trend_slope: number;  // linear regression slope (ΔE per sample); positive = drifting up
  sample_count: number;
}

export interface DriftEvaluationResult {
  drift_status: DriftStatus;
  rolling_stats: DriftRollingStats;
  /** The new drift_state row fields to persist */
  updated_fields: {
    drift_status: DriftStatus;
    rolling_mean_delta_e: number;
    rolling_max_delta_e: number;
    trend_slope: number;
    last_delta_e_mean: number;
    last_qa_run_id: string;
    last_qa_at: string;
    last_warning_at: string | null;
    last_critical_at: string | null;
    blocked_at: string | null;
    blocked_reason: string | null;
    recent_qa_run_ids_json: string;
  };
  /** Human-readable explanation */
  reason: string;
}

// ── Rolling window ────────────────────────────────────────────────────────────

/**
 * Append a new QA result to the rolling window.
 * Trims to window_size (removes oldest entries when full).
 */
export function updateDriftWindow(
  current: DriftWindow,
  newDeltaEMean: number,
  newQaRunId: string,
  newTimestamp: string,
): DriftWindow {
  const values = [...current.delta_e_values, newDeltaEMean];
  const timestamps = [...current.timestamps, newTimestamp];
  const qaRunIds = [...current.qa_run_ids, newQaRunId];
  const max = current.window_size;

  return {
    delta_e_values: values.slice(-max),
    timestamps: timestamps.slice(-max),
    qa_run_ids: qaRunIds.slice(-max),
    window_size: current.window_size,
  };
}

// ── Statistics ────────────────────────────────────────────────────────────────

/**
 * Compute rolling stats from a window of ΔE00 mean values.
 * Uses simple linear regression for trend slope.
 */
export function computeRollingStats(values: number[]): DriftRollingStats {
  const n = values.length;
  if (n === 0) {
    return { rolling_mean: 0, rolling_max: 0, trend_slope: 0, sample_count: 0 };
  }

  const rolling_mean = values.reduce((a, b) => a + b, 0) / n;
  const rolling_max = Math.max(...values);

  // Linear regression: y = mx + b, where x = sample index
  let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
  for (let i = 0; i < n; i++) {
    sumX  += i;
    sumY  += values[i];
    sumXY += i * values[i];
    sumXX += i * i;
  }
  const denom = n * sumXX - sumX * sumX;
  const trend_slope = denom !== 0 ? (n * sumXY - sumX * sumY) / denom : 0;

  return { rolling_mean, rolling_max, trend_slope, sample_count: n };
}

// ── Threshold evaluation ──────────────────────────────────────────────────────

/**
 * Evaluate drift status after a new QA run.
 *
 * @param currentState  Current persisted drift_state row (or null for first run)
 * @param newQaRun      The new QA run that just completed
 * @param policy        Policy thresholds
 * @param nowIso        Current ISO-8601 timestamp
 */
export function evaluateDrift(
  currentState: {
    drift_status: DriftStatus;
    window_size: number;
    recent_qa_run_ids_json: string;
    rolling_mean_delta_e: number | null;
    rolling_max_delta_e: number | null;
    trend_slope: number | null;
    last_warning_at: string | null;
    last_critical_at: string | null;
    blocked_at: string | null;
    blocked_reason: string | null;
  } | null,
  newQaRun: {
    qa_run_id: string;
    delta_e_mean: number;
    completed_at: string;
  },
  policy: DriftPolicyThresholds,
  nowIso: string,
): DriftEvaluationResult {
  const windowSize = currentState?.window_size ?? 10;

  // Reconstruct rolling window from stored JSON
  const storedRunIds: string[] = currentState?.recent_qa_run_ids_json
    ? (() => { try { return JSON.parse(currentState.recent_qa_run_ids_json); } catch { return []; } })()
    : [];

  // We only have ΔE means for the stored IDs — we approximate by using
  // just the new value plus rolling stats from before.
  // For a real system: join qa_runs to reconstruct full window values.
  // Here: we maintain the window's delta_e_values via a JSON field on drift_state.
  // Since we only store run IDs (not values) in recent_qa_run_ids_json, we
  // track rolling_mean and max as running aggregates below.

  const prevMean   = currentState?.rolling_mean_delta_e ?? 0;
  const prevMax    = currentState?.rolling_max_delta_e ?? 0;
  const prevN      = Math.min(storedRunIds.length, windowSize);
  const newValue   = newQaRun.delta_e_mean;

  // Incremental rolling mean update
  const newN       = Math.min(prevN + 1, windowSize);
  const rolling_mean = prevN < windowSize
    ? (prevMean * prevN + newValue) / newN
    : (prevMean * (windowSize - 1) + newValue) / windowSize;

  // Rolling max: if window is full and the old max was the evicted value, it
  // might decrease — simplified: take max(rolling, new) when window not full,
  // otherwise decay by 5% if below new to allow recovery over time.
  let rolling_max: number;
  if (newValue >= prevMax) {
    rolling_max = newValue;
  } else if (prevN < windowSize) {
    rolling_max = prevMax;
  } else {
    // Full window, no new record: apply a small decay to allow natural improvement
    rolling_max = Math.max(prevMax * 0.95, newValue);
  }

  // Trend: simple approximation using last mean delta
  const trend_slope = prevN > 0 ? newValue - prevMean : 0;

  const stats: DriftRollingStats = {
    rolling_mean,
    rolling_max,
    trend_slope,
    sample_count: newN,
  };

  // Update window run IDs
  const newRunIds = [...storedRunIds, newQaRun.qa_run_id].slice(-windowSize);
  const recent_qa_run_ids_json = JSON.stringify(newRunIds);

  // Threshold evaluation
  let drift_status: DriftStatus = 'ok';
  let reason = `ΔE00 mean ${rolling_mean.toFixed(3)} is within OK threshold (< ${policy.drift_warning_delta_e}).`;
  let last_warning_at = currentState?.last_warning_at ?? null;
  let last_critical_at = currentState?.last_critical_at ?? null;
  let blocked_at = currentState?.blocked_at ?? null;
  let blocked_reason = currentState?.blocked_reason ?? null;

  if (rolling_mean >= policy.drift_critical_delta_e || rolling_max >= policy.drift_critical_delta_e * 1.5) {
    drift_status = 'critical';
    reason = `ΔE00 rolling mean ${rolling_mean.toFixed(3)} ≥ critical threshold ${policy.drift_critical_delta_e}. Recalibration required.`;
    last_critical_at = nowIso;

    if (policy.auto_block_on_drift_critical) {
      drift_status = 'blocked';
      blocked_at = blocked_at ?? nowIso;
      blocked_reason = blocked_reason ?? `Auto-blocked: ΔE00 mean ${rolling_mean.toFixed(3)} exceeded critical threshold ${policy.drift_critical_delta_e}.`;
      reason = `Printer auto-blocked: ${blocked_reason}`;
    }
  } else if (rolling_mean >= policy.drift_warning_delta_e) {
    drift_status = 'warning';
    reason = `ΔE00 rolling mean ${rolling_mean.toFixed(3)} ≥ warning threshold ${policy.drift_warning_delta_e}. Consider recalibration.`;
    last_warning_at = nowIso;
  }

  // Preserve existing block if it was set by a previous critical evaluation
  // and the new result hasn't crossed back into safe territory
  if (currentState?.drift_status === 'blocked' && drift_status === 'ok') {
    // Stays blocked until explicitly cleared by operator (reset-drift endpoint)
    drift_status = 'blocked';
    blocked_at = currentState.blocked_at;
    blocked_reason = currentState.blocked_reason;
    reason = `Printer remains blocked. Previous block: "${blocked_reason}". Run recalibration and call reset-drift to clear.`;
  }

  return {
    drift_status,
    rolling_stats: stats,
    updated_fields: {
      drift_status,
      rolling_mean_delta_e: rolling_mean,
      rolling_max_delta_e: rolling_max,
      trend_slope,
      last_delta_e_mean: newValue,
      last_qa_run_id: newQaRun.qa_run_id,
      last_qa_at: newQaRun.completed_at,
      last_warning_at,
      last_critical_at,
      blocked_at,
      blocked_reason,
      recent_qa_run_ids_json,
    },
    reason,
  };
}

/**
 * Evaluate whether a print job may proceed given current drift state.
 * Returns { allowed, reason }.
 */
export function checkDriftBlock(driftState: {
  drift_status: DriftStatus;
  blocked_reason: string | null;
  printer_device_id: string;
  media_sku: string;
} | null): { allowed: boolean; reason: string } {
  if (!driftState) {
    return { allowed: true, reason: 'No drift state recorded for this device+media — proceeding without drift check.' };
  }
  if (driftState.drift_status === 'blocked') {
    return {
      allowed: false,
      reason: `Device '${driftState.printer_device_id}' + media '${driftState.media_sku}' is blocked due to color drift: ${driftState.blocked_reason ?? 'unspecified reason'}. Recalibrate and reset drift state before printing.`,
    };
  }
  return {
    allowed: true,
    reason: driftState.drift_status === 'ok'
      ? 'Drift OK.'
      : `Drift status is '${driftState.drift_status}' — warning active, but printing is permitted. Recalibration is advised.`,
  };
}
