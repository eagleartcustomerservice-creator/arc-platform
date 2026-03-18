/**
 * replaceWithTargetFees
 *
 * Core EIP-1559 replacement primitive.  Takes explicit maxPriorityFeePerGasWei
 * and maxFeePerGasWei values (typically computed by computeLadderFees) instead
 * of deriving them from a bumpMultiplier.
 *
 * Caller responsibilities:
 *   - Policy gate checks (bumpCount < maxBumps, minBumpIntervalSec, etc.)
 *   - baseFee fetch + fee computation via computeLadderFees
 *
 * This function is called by:
 *   - bumpFeeForAnchorJob  (manual /bump-fee endpoint, uses ladder)
 *   - anchorSupervisorV2   (automated stuck-tx escalation)
 *
 * Invariants:
 *   - Same nonce, to, value, data as the latest efos_tx_attempts row
 *   - calldata_hex in the latest attempt must match anchor_job.calldata_hex
 *   - A new efos_tx_attempts row is inserted (immutable audit log)
 *   - anchor_job.current_tx_hash / tx_hash / bump_count / last_fee_bump_at updated
 */

import crypto from 'node:crypto';
import { nowIso } from '../../../services/efosUtil.js';
import { loadSignerAdapter } from '../signer/loadSignerAdapter.js';
import { EthersEvmRpc } from '../rpc/EthersEvmRpc.js';
import { getLatestTxAttempt } from '../attempts/getLatestAttempt.js';

export interface ReplaceResult {
  ok: true;
  tx_attempt_id: string;
  tx_hash: string;
  anchor_job: unknown;
}

export async function replaceWithTargetFees(
  db: any,
  jobId: string,
  maxPriorityFeePerGasWei: string,
  maxFeePerGasWei: string,
): Promise<ReplaceResult> {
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
      new Error(`anchor job status is '${job.status}'; must be 'submitted' to replace`),
      { code: 'efos.anchor_job.not_submitted', status: 400 },
    );
  }

  // ── 2. Load chain config ───────────────────────────────────────────────────
  const [chain, network] = (job.chain_key as string).split(':');
  const chainRow = db
    .prepare(
      `SELECT rpc_url, anchor_contract_address, chain_id, fee_policy_json
       FROM efos_chain_network_registry
       WHERE chain = ? AND network = ? AND is_enabled = 1`,
    )
    .get(chain, network) as {
      rpc_url: string | null;
      anchor_contract_address: string | null;
      chain_id: number | null;
      fee_policy_json: string | null;
    } | undefined;

  if (!chainRow?.rpc_url) {
    throw Object.assign(
      new Error(`chain '${job.chain_key}' is not enabled or has no rpc_url configured`),
      { code: 'efos.chain.not_configured', status: 400 },
    );
  }

  // ── 3. Load signer ─────────────────────────────────────────────────────────
  const signerRow = db
    .prepare(
      `SELECT * FROM efos_signers
       WHERE chain_key = ? AND is_active = 1
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(job.chain_key);

  if (!signerRow) {
    throw Object.assign(
      new Error(`no active signer configured for chain '${job.chain_key}'`),
      { code: 'efos.signer.not_configured', status: 400 },
    );
  }

  const signer = loadSignerAdapter(signerRow);

  // ── 4. Get latest attempt (source of nonce, gasLimit, addresses) ───────────
  const last = getLatestTxAttempt(db, jobId);
  if (!last) {
    throw Object.assign(
      new Error('no tx_attempt found for this anchor job'),
      { code: 'efos.anchor_job.no_tx_attempt', status: 400 },
    );
  }

  // ── 5. Calldata immutability guard ─────────────────────────────────────────
  if ((last.data_hex as string) !== (job.calldata_hex as string)) {
    throw Object.assign(
      new Error('data_hex in latest attempt does not match anchor job calldata_hex'),
      { code: 'efos.anchor_job.calldata_immutable_breach', status: 400 },
    );
  }

  const from      = last.from_address as string;
  const to        = last.to_address as string;
  const nonce     = Number(last.nonce);
  const gasLimit  = Number(last.gas_limit);
  const dataHex   = last.data_hex as string;
  const valueWei  = String(last.value_wei ?? '0');

  // ── 6. Sign replacement tx (SAME nonce) ────────────────────────────────────
  const txEnv = {
    chain_key:              job.chain_key,
    chainId:                Number(chainRow.chain_id),
    from,
    to,
    valueWei,
    dataHex,
    nonce,                  // ← same nonce as original
    gasLimit,
    maxFeePerGasWei,
    maxPriorityFeePerGasWei,
  };

  const signed = await signer.signTx(txEnv);

  // ── 7. Broadcast ───────────────────────────────────────────────────────────
  const evm    = new EthersEvmRpc();
  const txHash = await evm.sendRawTx(chainRow.rpc_url, signed.rawTxHex);

  // ── 8. Persist tx_attempt (immutable audit row) ───────────────────────────
  const txaId          = `txa_${crypto.randomUUID()}`;
  const simulationJson = JSON.stringify({
    replace_source:    'replaceWithTargetFees',
    bumped_from_tx:    last.tx_hash,
    bumped_to: {
      maxPriorityFeePerGasWei,
      maxFeePerGasWei,
    },
    prior_fees: {
      tip: last.max_priority_fee_per_gas_wei,
      max: last.max_fee_per_gas_wei,
    },
  });

  db.prepare(
    `INSERT INTO efos_tx_attempts
     (id, anchor_job_id, chain_key, signer_id, from_address,
      nonce, to_address, value_wei, data_hex,
      gas_limit, max_fee_per_gas_wei, max_priority_fee_per_gas_wei,
      raw_tx_hex, tx_hash, simulation_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    txaId,
    jobId,
    job.chain_key,
    signerRow.id,
    from,
    nonce,
    to,
    valueWei,
    dataHex,
    gasLimit,
    maxFeePerGasWei,
    maxPriorityFeePerGasWei,
    signed.rawTxHex,
    txHash,
    simulationJson,
    nowIso(),
  );

  // ── 9. Update anchor_job ───────────────────────────────────────────────────
  db.prepare(
    `UPDATE efos_anchor_jobs
     SET current_tx_hash  = ?,
         tx_hash          = ?,
         bump_count       = bump_count + 1,
         last_fee_bump_at = ?
     WHERE id = ? AND status = 'submitted'`,
  ).run(txHash, txHash, nowIso(), jobId);

  const updatedJob = db.prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`).get(jobId);
  return { ok: true, tx_attempt_id: txaId, tx_hash: txHash, anchor_job: updatedJob };
}
