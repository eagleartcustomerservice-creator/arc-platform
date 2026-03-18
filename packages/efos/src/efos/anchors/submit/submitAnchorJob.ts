import crypto from 'node:crypto';
import { nowIso } from '../../../services/efosUtil.js';
import { loadSignerAdapter } from '../signer/loadSignerAdapter.js';
import { EthersEvmRpc } from '../rpc/EthersEvmRpc.js';
import { computeEip1559Fees, DEFAULT_FEE_POLICY, type FeePolicy } from '../gas/FeePolicy.js';
import { reserveNonce, peekNonce } from '../nonce/nonce.js';

export interface SubmitResult {
  ok: boolean;
  dry_run?: boolean;
  tx_env?: object;
  simulation?: object;
  anchor_job?: object;
  tx_attempt_id?: string;
}

/**
 * Full anchor-job submit pipeline.
 *
 * Steps:
 *  1. Load + validate job (must be status=prepared)
 *  2. Load chain config (rpc_url, anchor_contract_address, chain_id, fee_policy_json)
 *  3. Load active signer for chain_key
 *  4. eth_call (optional revert detection) + eth_estimateGas (simulation gate)
 *  5. Compute EIP-1559 fees (baseFee * multiplier + capped tip)
 *  6. Peek or reserve nonce (dry_run=peek, actual=atomic reserve)
 *  7. If dry_run: return envelope + simulation without signing or broadcasting
 *  8. Sign tx via SignerAdapter
 *  9. Broadcast via eth_sendRawTransaction
 * 10. Persist immutable efos_tx_attempts row
 * 11. Update anchor_job: status=submitted, tx_hash (immutable from this point)
 */
export async function submitAnchorJob(
  db: any,
  jobId: string,
  dryRun = false
): Promise<SubmitResult> {
  // ── 1. Load anchor job ──────────────────────────────────────────────────
  const job = db
    .prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`)
    .get(jobId);

  if (!job) {
    throw Object.assign(new Error('anchor job not found'), {
      code: 'efos.anchor_job.not_found',
      status: 404,
    });
  }
  if (job.status !== 'prepared') {
    throw Object.assign(
      new Error(`anchor job status is '${job.status}'; must be 'prepared' to submit`),
      { code: 'efos.anchor_job.not_prepared', status: 400 }
    );
  }

  // ── 2. Load chain config ─────────────────────────────────────────────────
  const [chain, network] = (job.chain_key as string).split(':');
  const chainRow = db
    .prepare(
      `SELECT rpc_url, anchor_contract_address, chain_id,
              fee_policy_json, explorer_tx_url_template
       FROM efos_chain_network_registry
       WHERE chain = ? AND network = ? AND is_enabled = 1`
    )
    .get(chain, network) as
    | {
        rpc_url: string | null;
        anchor_contract_address: string | null;
        chain_id: number | null;
        fee_policy_json: string | null;
        explorer_tx_url_template: string | null;
      }
    | undefined;

  if (!chainRow?.rpc_url) {
    throw Object.assign(
      new Error(`chain '${job.chain_key}' not registered or rpc_url not configured`),
      { code: 'efos.chain.not_configured', status: 400 }
    );
  }
  if (!chainRow.anchor_contract_address) {
    throw Object.assign(
      new Error(`anchor_contract_address not set for chain '${job.chain_key}'`),
      { code: 'efos.chain.contract_not_configured', status: 400 }
    );
  }
  if (!chainRow.chain_id) {
    throw Object.assign(
      new Error(
        `chain_id not set for '${job.chain_key}'; required for EIP-155 signing — update chain registry`
      ),
      { code: 'efos.chain.chain_id_not_configured', status: 400 }
    );
  }

  // ── 3. Load signer ───────────────────────────────────────────────────────
  const signerRow = db
    .prepare(
      `SELECT * FROM efos_signers
       WHERE chain_key = ? AND status = 'active'
       LIMIT 1`
    )
    .get(job.chain_key);

  if (!signerRow) {
    throw Object.assign(
      new Error(`no active signer configured for chain '${job.chain_key}'`),
      { code: 'efos.signer.not_configured', status: 400 }
    );
  }

  const signer = loadSignerAdapter(signerRow);
  const from = await signer.getFromAddress();
  const to = chainRow.anchor_contract_address;
  const dataHex = job.calldata_hex as string;
  const valueWei = '0';

  // ── 4. Simulate + estimate gas ───────────────────────────────────────────
  const evm = new EthersEvmRpc();

  let callResult: string | null = null;
  let estimatedGas: number;

  try {
    callResult = await evm.call(chainRow.rpc_url, to, dataHex, from);
    estimatedGas = await evm.estimateGas(chainRow.rpc_url, from, to, dataHex, valueWei);
  } catch (err: any) {
    throw Object.assign(
      new Error(`simulation failed: ${err.message ?? String(err)}`),
      { code: 'efos.anchor_job.simulation_failed', status: 400 }
    );
  }

  // ── 5. Fee policy + EIP-1559 fees ────────────────────────────────────────
  const policy: FeePolicy = chainRow.fee_policy_json
    ? { ...DEFAULT_FEE_POLICY, ...JSON.parse(chainRow.fee_policy_json) }
    : DEFAULT_FEE_POLICY;

  const gasLimit = Math.min(
    Math.ceil(estimatedGas * (policy.gasHeadroom ?? 1.2)),
    policy.maxGasLimit
  );

  const { baseFeeWei, suggestedPriorityWei } = await evm.getBaseFeeAndTip(chainRow.rpc_url);
  const fees = computeEip1559Fees({ baseFeeWei, suggestedPriorityWei, policy });

  // ── 6. Nonce: peek (dry_run) or atomic reserve ───────────────────────────
  const networkNonce = await evm.getPendingNonce(chainRow.rpc_url, from);

  let nonce: number;
  if (dryRun) {
    nonce = peekNonce(db, { chain_key: job.chain_key, from_address: from, networkPendingNonce: networkNonce });
  } else {
    nonce = reserveNonce(db, { chain_key: job.chain_key, from_address: from, networkPendingNonce: networkNonce });
  }

  const txEnv = {
    chain_key: job.chain_key,
    chainId: Number(chainRow.chain_id),
    from,
    to,
    valueWei,
    dataHex,
    nonce,
    gasLimit,
    maxFeePerGasWei: fees.maxFeePerGasWei,
    maxPriorityFeePerGasWei: fees.maxPriorityFeePerGasWei,
  };

  // ── 7. Dry-run: return envelope + simulation (no sign, no broadcast) ─────
  if (dryRun) {
    return {
      ok: true,
      dry_run: true,
      tx_env: txEnv,
      simulation: {
        callResult,
        estimatedGas,
        gasLimit,
        baseFeeWei,
        suggestedPriorityWei,
        fees,
      },
    };
  }

  // ── 8. Sign ──────────────────────────────────────────────────────────────
  const signed = await signer.signTx(txEnv);

  // ── 9. Broadcast ─────────────────────────────────────────────────────────
  const txHash = await evm.sendRawTx(chainRow.rpc_url, signed.rawTxHex);

  // ── 10. Persist tx attempt (immutable audit log) ─────────────────────────
  const txaId = `txa_${crypto.randomUUID()}`;
  const simulationJson = JSON.stringify({
    callResult,
    estimatedGas,
    gasLimit,
    baseFeeWei,
    suggestedPriorityWei,
    fees,
  });

  db.prepare(
    `INSERT INTO efos_tx_attempts
     (id, anchor_job_id, chain_key, signer_id, from_address,
      nonce, to_address, value_wei, data_hex,
      gas_limit, max_fee_per_gas_wei, max_priority_fee_per_gas_wei,
      raw_tx_hex, tx_hash, simulation_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
    fees.maxFeePerGasWei,
    fees.maxPriorityFeePerGasWei,
    signed.rawTxHex,
    txHash,
    simulationJson,
    nowIso()
  );

  // ── 11. Mark anchor job submitted ─────────────────────────────────────────
  const now = nowIso();
  db.prepare(
    `UPDATE efos_anchor_jobs
     SET status           = 'submitted',
         tx_hash          = ?,
         first_tx_hash    = COALESCE(first_tx_hash, ?),
         current_tx_hash  = ?,
         submitted_at     = ?
     WHERE id = ? AND status = 'prepared'`
  ).run(txHash, txHash, txHash, now, jobId);

  // Back-fill tx_hash onto linked attestations (idempotent)
  db.prepare(
    `UPDATE efos_derivative_verify_attestations
     SET tx_hash = ?
     WHERE anchor_job_id = ? AND (tx_hash IS NULL OR tx_hash != ?)`
  ).run(txHash, jobId, txHash);

  const updatedJob = db
    .prepare(`SELECT * FROM efos_anchor_jobs WHERE id = ?`)
    .get(jobId);

  return { ok: true, anchor_job: updatedJob, tx_attempt_id: txaId };
}
