/**
 * EIP-1559 gas fee policy — v2.
 *
 * Per-chain defaults can be overridden by storing a JSON object in
 * efos_chain_network_registry.fee_policy_json.
 *
 * v2 additions over v1:
 *   - ladder          : escalation rungs replace the single bumpMultiplier
 *   - incident        : SLA thresholds (warn / critical / page)
 *   - maxPendingSec   : hard deadline before terminal failure
 *   - dropRebroadcast*: mempool-drop detector + rebroadcast policy
 */
import type { LadderRung, IncidentPolicy } from './ladder.js';
export type { LadderRung, IncidentPolicy };

export type FeePolicy = {
  /** Multiplier applied to baseFee when computing the INITIAL maxFeePerGas. Default: 2.0 */
  baseFeeMultiplier: number;
  /** Hard cap on miner tip (wei as string). Default: "12000000000" (12 gwei) */
  maxPriorityFeeCapWei: string;
  /** Absolute cap on maxFeePerGas (wei as string). Default: "400000000000" (400 gwei) */
  maxFeeCapWei: string;
  /** Maximum gas units allowed (simulation gate + gas limit). Default: 250_000 */
  maxGasLimit: number;
  /** Headroom multiplier applied to estimateGas before capping. Default: 1.2 */
  gasHeadroom: number;

  // ── Fee-bump / stuck-tx policy ──────────────────────────────────────────────
  /** Seconds a tx may remain pending before eligible for a fee bump. Default: 180 (3 min) */
  stuckAfterSec: number;
  /** Minimum gap (seconds) between consecutive bumps for the same job. Default: 90 */
  minBumpIntervalSec: number;
  /** Hard cap on replacement attempts per anchor job. Default: 10 */
  maxBumps: number;
  /** Hard deadline (seconds) — job marked failed if still pending. Default: 3600 (1 hr) */
  maxPendingSec: number;

  // ── Drop / rebroadcast policy ──────────────────────────────────────────────
  /** Seconds without mempool presence before rebroadcasting the same signed bytes. Default: 60 */
  dropRebroadcastAfterSec: number;
  /** Max rebroadcasts per job before escalating to a ladder bump. Default: 3 */
  dropMaxRebroadcasts: number;

  // ── Escalation ladder ──────────────────────────────────────────────────────
  /** Ordered fee-escalation rungs.  Index 0 is applied on the first bump. */
  ladder: LadderRung[];

  // ── Incident thresholds ────────────────────────────────────────────────────
  incident: IncidentPolicy;

  // ── Deprecated ─────────────────────────────────────────────────────────────
  /**
   * @deprecated Replaced by `ladder`.
   * Retained for backward-compat with stored fee_policy_json that predates v2.
   */
  bumpMultiplier?: number;
};

export const DEFAULT_FEE_POLICY: FeePolicy = {
  baseFeeMultiplier:      2.0,
  maxPriorityFeeCapWei:  '12000000000',   // 12 gwei
  maxFeeCapWei:         '400000000000',   // 400 gwei
  maxGasLimit:           250_000,
  gasHeadroom:           1.2,
  stuckAfterSec:         180,
  minBumpIntervalSec:    90,
  maxBumps:              10,
  maxPendingSec:         3_600,
  dropRebroadcastAfterSec: 60,
  dropMaxRebroadcasts:   3,
  ladder: [
    { stage: 0, priorityWei:  '2000000000', maxFeeMultiplier:  2.0 },  //  2 gwei, 2×
    { stage: 1, priorityWei:  '3000000000', maxFeeMultiplier:  2.5 },  //  3 gwei, 2.5×
    { stage: 2, priorityWei:  '5000000000', maxFeeMultiplier:  3.0 },  //  5 gwei, 3×
    { stage: 3, priorityWei:  '8000000000', maxFeeMultiplier:  4.0 },  //  8 gwei, 4×
    { stage: 4, priorityWei: '12000000000', maxFeeMultiplier:  5.0 },  // 12 gwei, 5×
    { stage: 5, priorityWei: '20000000000', maxFeeMultiplier:  6.0 },  // 20 gwei, 6×
    { stage: 6, priorityWei: '30000000000', maxFeeMultiplier:  8.0 },  // 30 gwei, 8×
    { stage: 7, priorityWei: '50000000000', maxFeeMultiplier: 10.0 },  // 50 gwei, 10×
  ],
  incident: {
    warnAfterSec:            900,   // 15 min
    criticalAfterSec:       1_800,  // 30 min
    pageAfterSec:           3_600,  // 60 min
    maxReplacementErrors:       5,
  },
};

/**
 * Compute EIP-1559 fee parameters from current chain conditions + policy constraints.
 * Used for INITIAL transaction submissions.  Fee replacements use computeLadderFees().
 *
 * Strategy:
 *   tip    = min(suggestedTip, maxPriorityFeeCapWei)
 *   maxFee = (baseFee × baseFeeMultiplier) + tip, capped at maxFeeCapWei
 */
export function computeEip1559Fees(args: {
  baseFeeWei: string;
  suggestedPriorityWei: string;
  policy: FeePolicy;
}): { maxPriorityFeePerGasWei: string; maxFeePerGasWei: string } {
  const base = BigInt(args.baseFeeWei);
  const tipSuggested = BigInt(args.suggestedPriorityWei);
  const tipCap = BigInt(args.policy.maxPriorityFeeCapWei);

  const tip = tipSuggested < tipCap ? tipSuggested : tipCap;

  // Multiply base fee: integer arithmetic — scale by 1000 to handle 0.x multipliers
  const multiplierInt = BigInt(Math.round(args.policy.baseFeeMultiplier * 1000));
  const maxFeeRaw = (base * multiplierInt) / 1000n + tip;

  const maxFeeCap = BigInt(args.policy.maxFeeCapWei);
  const maxFee = maxFeeRaw < maxFeeCap ? maxFeeRaw : maxFeeCap;

  return {
    maxPriorityFeePerGasWei: tip.toString(),
    maxFeePerGasWei: maxFee.toString(),
  };
}
