/**
 * bumpFeeForAnchorJob
 *
 * Manual fee-bump entry point (used by POST /efos/anchor-jobs/:id/bump-fee).
 *
 * Performs policy gate-checks (bumpCount, minBumpIntervalSec) then delegates
 * the signing + broadcasting to replaceWithTargetFees() using fees computed
 * by the escalation ladder.
 */

import { EthersEvmRpc } from '../rpc/EthersEvmRpc.js';
import { computeLadderFees } from '../gas/ladder.js';
import { DEFAULT_FEE_POLICY, type FeePolicy } from '../gas/FeePolicy.js';
import { replaceWithTargetFees, type ReplaceResult } from './replaceWithTargetFees.js';

export type { ReplaceResult as BumpResult };

export async function bumpFeeForAnchorJob(db: any, jobId: string): Promise<ReplaceResult> {
  // ── 1. Load job ────────────────────────────────────────────────────────────
  const job = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(jobId);
  if (!job) {
    throw Object.assign(new Error('anchor job not found'), {
      code: 'efos.anchor_job.not_found',
      status: 404,
    });
  }
  if (job.status !== 'submitted') {
    throw Object.assign(
      new Error(`anchor job status is '${job.status}'; must be 'submitted' to bump`),
      { code: 'efos.anchor_job.not_submitted', status: 400 },
    );
  }

  // ── 2. Load chain config + merge policy ───────────────────────────────────
  const [chain, network] = (job.chain_key as string).split(':');
  const chainRow = db
    .prepare(
      `SELECT rpc_url, fee_policy_json
       FROM efos_chain_network_registry
       WHERE chain = ? AND network = ? AND is_enabled = 1`,
    )
    .get(chain, network) as { rpc_url: string | null; fee_policy_json: string | null } | undefined;

  if (!chainRow?.rpc_url) {
    throw Object.assign(
      new Error(`chain '${job.chain_key}' is not enabled or has no rpc_url configured`),
      { code: 'efos.chain.not_configured', status: 400 },
    );
  }

  const policy: FeePolicy = {
    ...DEFAULT_FEE_POLICY,
    ...(chainRow.fee_policy_json ? JSON.parse(chainRow.fee_policy_json) : {}),
  };

  // ── 3. Policy gates ────────────────────────────────────────────────────────
  const bumpCount = Number(job.bump_count ?? 0);
  if (bumpCount >= policy.maxBumps) {
    throw Object.assign(
      new Error(`bump limit reached (${bumpCount}/${policy.maxBumps})`),
      { code: 'efos.anchor_job.bump_limit_reached', status: 400 },
    );
  }

  if (job.last_fee_bump_at) {
    const secSinceBump = (Date.now() - new Date(job.last_fee_bump_at as string).getTime()) / 1_000;
    if (secSinceBump < policy.minBumpIntervalSec) {
      throw Object.assign(
        new Error(
          `bumped too recently — wait ${Math.ceil(policy.minBumpIntervalSec - secSinceBump)}s`,
        ),
        { code: 'efos.anchor_job.bump_too_recent', status: 429 },
      );
    }
  }

  // ── 4. Fetch live baseFee + compute ladder fees ────────────────────────────
  const evm = new EthersEvmRpc();
  const { baseFeeWei } = await evm.getBaseFeeAndTip(chainRow.rpc_url);

  const fees = computeLadderFees({
    bumpCount,
    baseFeeWei,
    ladder:               policy.ladder,
    maxFeeCapWei:         policy.maxFeeCapWei,
    maxPriorityFeeCapWei: policy.maxPriorityFeeCapWei,
  });

  // ── 5. Delegate sign + broadcast + persist to replaceWithTargetFees ────────
  return replaceWithTargetFees(
    db,
    jobId,
    fees.maxPriorityFeePerGasWei,
    fees.maxFeePerGasWei,
  );
}
