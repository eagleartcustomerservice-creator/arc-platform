/**
 * Fee escalation ladder for EIP-1559 replacement transactions.
 *
 * Each rung specifies a target miner tip (priorityFee) and a base-fee
 * multiplier.  The supervisor selects:
 *
 *   stage = min(bump_count, ladder.length - 1)
 *
 * and applies the rung to the live network base fee.
 *
 * BaseFee shock absorber:
 *   Because maxFeeMultiplier is applied to the LIVE baseFee, a network
 *   congestion spike automatically raises the ceiling without burning an
 *   extra bump slot.  The ladder controls *how aggressive the tip is* at
 *   each stage; the maxFee ceiling self-adjusts to chain conditions.
 */

export interface LadderRung {
  /** Zero-indexed stage number (informational — array index is authoritative). */
  stage: number;
  /** Target miner tip in wei (decimal string). Capped by FeePolicy.maxPriorityFeeCapWei. */
  priorityWei: string;
  /** baseFee × this value + tip = maxFeePerGas (before applying maxFeeCapWei cap). */
  maxFeeMultiplier: number;
}

export interface IncidentPolicy {
  /** Open a 'warning' incident after this many seconds pending. Default: 900 (15 min) */
  warnAfterSec: number;
  /** Escalate to 'critical' after this many seconds. Default: 1800 (30 min) */
  criticalAfterSec: number;
  /** Escalate to 'severe' after this many seconds. Default: 3600 (1 hr) */
  pageAfterSec: number;
  /**
   * Mark the anchor job permanently failed after this many consecutive
   * replacement errors (sign/broadcast failures).  Default: 5
   */
  maxReplacementErrors: number;
}

export interface LadderDecision {
  /** Stage index selected. */
  stage: number;
  /** Miner tip in wei after capping. */
  maxPriorityFeePerGasWei: string;
  /** maxFeePerGas in wei after capping. */
  maxFeePerGasWei: string;
  /** Network base fee used in the computation. */
  baseFeeWei: string;
}

/**
 * Compute EIP-1559 replacement fees from the escalation ladder.
 *
 *   tip     = min(rung.priorityWei,              maxPriorityFeeCapWei)
 *   maxFee  = min(baseFee × rung.maxFeeMultiplier + tip, maxFeeCapWei)
 *
 * Integer arithmetic only — multipliers are scaled by 1 000 to avoid
 * floating-point imprecision.
 */
export function computeLadderFees(args: {
  bumpCount: number;
  baseFeeWei: string;
  ladder: LadderRung[];
  maxFeeCapWei: string;
  maxPriorityFeeCapWei: string;
}): LadderDecision {
  const { bumpCount, baseFeeWei, ladder, maxFeeCapWei, maxPriorityFeeCapWei } = args;

  if (ladder.length === 0) {
    throw new Error('computeLadderFees: ladder must have at least one rung');
  }

  const stage = Math.min(bumpCount, ladder.length - 1);
  const rung  = ladder[stage];

  const base      = BigInt(baseFeeWei);
  const tipTarget = BigInt(rung.priorityWei);
  const tipCap    = BigInt(maxPriorityFeeCapWei);
  const feeCap    = BigInt(maxFeeCapWei);

  const tip = tipTarget < tipCap ? tipTarget : tipCap;

  // Integer-scale the multiplier to avoid float truncation errors.
  const multiplierInt = BigInt(Math.round(rung.maxFeeMultiplier * 1_000));
  const rawMax        = (base * multiplierInt) / 1_000n + tip;
  const maxFee        = rawMax < feeCap ? rawMax : feeCap;

  // Safety invariant: maxFee must never be less than tip.
  const finalMax = maxFee < tip ? tip : maxFee;

  return {
    stage,
    maxPriorityFeePerGasWei: tip.toString(),
    maxFeePerGasWei:         finalMax.toString(),
    baseFeeWei,
  };
}
