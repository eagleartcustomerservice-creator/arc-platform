'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { apiFetch, ApiError } from '../../../../lib/api';
import { DecisionTimeline, JobCostPanel } from '../../../../components/efos-print';

interface AnchorJob {
  id: string;
  kind: string;
  chain_key: string;
  commitment_sha256: string;
  calldata_hex: string;
  status: 'prepared' | 'submitted' | 'confirmed' | 'failed';
  tx_hash: string | null;
  first_tx_hash: string | null;
  current_tx_hash: string | null;
  bump_count: number;
  last_fee_bump_at: string | null;
  // v2 supervisor fields
  rebroadcast_count: number;
  last_rebroadcast_at: string | null;
  replacement_error_count: number;
  last_anchor_decision_json: string | null;
  last_anchor_decision_at: string | null;
  failure_code: string | null;
  failure_detail: string | null;
  verified_commitment_sha256: string | null;
  verify_checked_at: string | null;
  created_at: string;
  submitted_at: string | null;
  confirmed_at: string | null;
}

interface TxAttempt {
  id: string;
  tx_hash: string;
  nonce: number;
  gas_limit: number;
  max_fee_per_gas_wei: string;
  max_priority_fee_per_gas_wei: string;
  from_address: string;
  to_address: string;
  created_at: string;
}

interface VerifyResult {
  ok: boolean;
  verified_commitment_sha256: string | null;
  chain_key: string;
  tx_hash: string;
  explorer_href: string | null;
  verify_checked_at: string;
  anchor_job: AnchorJob;
}

interface SubmitResult {
  ok: boolean;
  dry_run?: boolean;
  tx_env?: Record<string, unknown>;
  simulation?: Record<string, unknown>;
  anchor_job?: AnchorJob;
  tx_attempt_id?: string;
}

function statusBadge(status: string) {
  switch (status) {
    case 'confirmed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-green-100 text-green-800 border border-green-200">
          ✅ On-chain Confirmed
        </span>
      );
    case 'submitted':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-yellow-100 text-yellow-800 border border-yellow-200">
          ⏳ Pending Confirmations
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-red-100 text-red-800 border border-red-200">
          ❌ Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-blue-100 text-blue-800 border border-blue-200">
          🔷 Prepared
        </span>
      );
  }
}

export default function AnchorJobDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? '';

  const [job, setJob] = useState<AnchorJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // mark-submitted state
  const [txHashInput, setTxHashInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  // verify state
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [verifyErr, setVerifyErr] = useState<string | null>(null);

  // EFOS-managed submit state
  const [submitRunning, setSubmitRunning] = useState(false);
  const [submitResult, setSubmitResult] = useState<SubmitResult | null>(null);
  const [submitErr2, setSubmitErr2] = useState<string | null>(null);
  const [dryRunResult, setDryRunResult] = useState<SubmitResult | null>(null);
  const [dryRunning, setDryRunning] = useState(false);
  const [dryRunErr, setDryRunErr] = useState<string | null>(null);

  // bump-fee state
  const [bumping, setBumping] = useState(false);
  const [bumpResult, setBumpResult] = useState<{ tx_hash: string; tx_attempt_id: string } | null>(null);
  const [bumpErr, setBumpErr] = useState<string | null>(null);

  // rebroadcast state
  const [rebroadcasting, setRebroadcasting] = useState(false);
  const [rebroadcastResult, setRebroadcastResult] = useState<{ tx_hash: string } | null>(null);
  const [rebroadcastErr, setRebroadcastErr] = useState<string | null>(null);

  // tx attempts state
  const [attempts, setAttempts] = useState<TxAttempt[]>([]);
  const [attemptsLoading, setAttemptsLoading] = useState(false);

  // copy calldata
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const data = await apiFetch<{ anchor_job: AnchorJob }>(
        `/v1/efos/anchor-jobs/${id}`
      );
      setJob(data.anchor_job ?? null);
    } catch (e: any) {
      setErr(e instanceof ApiError ? `${e.message} (${e.status})` : (e.message ?? 'Failed to load'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadAttempts = useCallback(async () => {
    if (!id) return;
    setAttemptsLoading(true);
    try {
      const data = await apiFetch<{ attempts: TxAttempt[] }>(`/v1/efos/anchor-jobs/${id}/attempts`);
      setAttempts(data.attempts ?? []);
    } catch {
      // non-critical
    } finally {
      setAttemptsLoading(false);
    }
  }, [id]);

  // Initial load + auto-poll every 5s while submitted
  useEffect(() => {
    load();
    loadAttempts();
  }, [load, loadAttempts]);

  useEffect(() => {
    const shouldPoll = job?.status === 'submitted';
    if (!shouldPoll) return;
    const timer = setInterval(() => { load(); loadAttempts(); }, 5_000);
    return () => clearInterval(timer);
  }, [job?.status, load, loadAttempts]);

  const handleCopyCalldata = async () => {
    if (!job) return;
    await navigator.clipboard.writeText(job.calldata_hex);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleMarkSubmitted = async () => {
    if (!job) return;
    setSubmitErr(null);
    setSubmitting(true);
    try {
      const data = await apiFetch<{ anchor_job: AnchorJob }>(
        `/v1/efos/anchor-jobs/${id}/mark-submitted`,
        {
          method: 'POST',
          body: JSON.stringify({ tx_hash: txHashInput.trim() }),
        }
      );
      setJob(data.anchor_job);
      setTxHashInput('');
    } catch (e: any) {
      setSubmitErr(e instanceof ApiError ? `${e.message} (${e.status})` : (e.message ?? 'Failed to submit'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerify = async () => {
    if (!job) return;
    setVerifyErr(null);
    setVerifying(true);
    try {
      const data = await apiFetch<VerifyResult>(
        `/v1/efos/anchor-jobs/${id}/verify`,
        { method: 'POST' }
      );
      setVerifyResult(data);
      setJob(data.anchor_job);
    } catch (e: any) {
      setVerifyErr(e instanceof ApiError ? `${e.message} (${e.status})` : (e.message ?? 'Verification failed'));
    } finally {
      setVerifying(false);
    }
  };

  const handleDryRun = async () => {
    if (!job) return;
    setDryRunErr(null);
    setDryRunResult(null);
    setDryRunning(true);
    try {
      const data = await apiFetch<SubmitResult>(
        `/v1/efos/anchor-jobs/${id}/submit`,
        { method: 'POST', body: JSON.stringify({ dry_run: true }) }
      );
      setDryRunResult(data);
    } catch (e: any) {
      setDryRunErr(e instanceof ApiError ? `${e.message} (${e.status})` : (e.message ?? 'Dry-run failed'));
    } finally {
      setDryRunning(false);
    }
  };

  const handleEfosSubmit = async () => {
    if (!job) return;
    setSubmitErr2(null);
    setSubmitResult(null);
    setSubmitRunning(true);
    try {
      const data = await apiFetch<SubmitResult>(
        `/v1/efos/anchor-jobs/${id}/submit`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setSubmitResult(data);
      if (data.anchor_job) setJob(data.anchor_job);
      await loadAttempts();
    } catch (e: any) {
      setSubmitErr2(e instanceof ApiError ? `${e.message} (${e.status})` : (e.message ?? 'Submit failed'));
    } finally {
      setSubmitRunning(false);
    }
  };

  const handleBumpFee = async () => {
    if (!job) return;
    setBumpErr(null);
    setBumpResult(null);
    setBumping(true);
    try {
      const data = await apiFetch<{ tx_hash: string; tx_attempt_id: string; anchor_job: AnchorJob }>(
        `/v1/efos/anchor-jobs/${id}/bump-fee`,
        { method: 'POST' }
      );
      setBumpResult({ tx_hash: data.tx_hash, tx_attempt_id: data.tx_attempt_id });
      if (data.anchor_job) setJob(data.anchor_job);
      await loadAttempts();
    } catch (e: any) {
      setBumpErr(e instanceof ApiError ? `${e.message} (${e.status})` : (e.message ?? 'Bump failed'));
    } finally {
      setBumping(false);
    }
  };

  const handleRebroadcast = async () => {
    if (!job) return;
    setRebroadcastErr(null);
    setRebroadcastResult(null);
    setRebroadcasting(true);
    try {
      const data = await apiFetch<{ tx_hash: string; anchor_job: AnchorJob }>(
        `/v1/efos/anchor-jobs/${id}/rebroadcast`,
        { method: 'POST' }
      );
      setRebroadcastResult({ tx_hash: data.tx_hash });
      if (data.anchor_job) setJob(data.anchor_job);
    } catch (e: any) {
      setRebroadcastErr(e instanceof ApiError ? `${e.message} (${e.status})` : (e.message ?? 'Rebroadcast failed'));
    } finally {
      setRebroadcasting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <span className="text-gray-400">Loading anchor job…</span>
      </div>
    );
  }

  if (err || !job) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 mb-4">{err ?? 'Anchor job not found'}</p>
          <Link href="/efos/anchors" className="text-blue-600 hover:underline">
            ← Back to Anchor Jobs
          </Link>
        </div>
      </div>
    );
  }

  const isTerminal = job.status === 'confirmed' || job.status === 'failed';
  const canMarkSubmitted = !job.tx_hash && !isTerminal;
  const canVerify = !!job.tx_hash && job.status !== 'confirmed';
  const canEfosSubmit = job.status === 'prepared';
  const canBump = job.status === 'submitted';
  const STUCK_THRESHOLD_SEC = 180;
  const pendingAgeSec = job.submitted_at
    ? (Date.now() - new Date(job.submitted_at).getTime()) / 1000
    : 0;
  const isStuck = job.status === 'submitted' && pendingAgeSec > STUCK_THRESHOLD_SEC;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-gray-900 font-mono">
                ⚓ {job.id}
              </h1>
              {statusBadge(job.status)}
              {isStuck && (
                <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-orange-100 text-orange-800 border border-orange-200">
                  🔴 Stuck ({Math.round(pendingAgeSec / 60)}m pending)
                </span>
              )}
              {job.bump_count > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold bg-purple-100 text-purple-800 border border-purple-200">
                  🔄 {job.bump_count} bump{job.bump_count !== 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="text-sm text-gray-500 mt-1">
              {job.kind} · {job.chain_key}
            </p>
          </div>
          <Link href="/efos/anchors" className="text-sm text-blue-600 hover:underline">
            ← All Anchor Jobs
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-6 space-y-6">

        {/* Status Timeline */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Status Timeline</h2>
          <div className="flex flex-wrap gap-6 text-sm">
            <div>
              <span className="text-gray-500 text-xs uppercase tracking-wide">Created</span>
              <p className="font-mono text-gray-800">
                {new Date(job.created_at).toLocaleString()}
              </p>
            </div>
            {job.submitted_at && (
              <div>
                <span className="text-gray-500 text-xs uppercase tracking-wide">Submitted</span>
                <p className="font-mono text-gray-800">
                  {new Date(job.submitted_at).toLocaleString()}
                </p>
              </div>
            )}
            {job.confirmed_at && (
              <div>
                <span className="text-gray-500 text-xs uppercase tracking-wide">Confirmed</span>
                <p className="font-mono text-green-700 font-semibold">
                  {new Date(job.confirmed_at).toLocaleString()}
                </p>
              </div>
            )}
            {job.failure_code && (
              <div>
                <span className="text-gray-500 text-xs uppercase tracking-wide">Failure</span>
                <p className="font-mono text-red-700">{job.failure_code}</p>
                {job.failure_detail && (
                  <p className="text-xs text-red-500 max-w-xs truncate">{job.failure_detail}</p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Commitment & Chain */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Commitment Details</h2>
          <div className="space-y-3 text-sm">
            <div>
              <span className="text-xs text-gray-500 uppercase tracking-wide">commitment_sha256</span>
              <p className="font-mono text-gray-800 break-all mt-0.5">{job.commitment_sha256}</p>
            </div>
            {job.verified_commitment_sha256 && (
              <div>
                <span className="text-xs text-gray-500 uppercase tracking-wide">
                  verified_commitment_sha256
                </span>
                <p className="font-mono text-green-700 break-all mt-0.5">
                  {job.verified_commitment_sha256}
                </p>
              </div>
            )}
            {job.tx_hash && (
              <div>
                <span className="text-xs text-gray-500 uppercase tracking-wide">tx_hash (current)</span>
                <p className="font-mono text-gray-800 break-all mt-0.5">{job.current_tx_hash ?? job.tx_hash}</p>
              </div>
            )}
            {job.first_tx_hash && job.first_tx_hash !== (job.current_tx_hash ?? job.tx_hash) && (
              <div>
                <span className="text-xs text-gray-500 uppercase tracking-wide">first_tx_hash</span>
                <p className="font-mono text-gray-500 break-all mt-0.5">{job.first_tx_hash}</p>
              </div>
            )}
          </div>
        </div>

        {/* Calldata */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-800">Calldata (Hex)</h2>
            <button
              onClick={handleCopyCalldata}
              className="text-xs px-3 py-1.5 rounded border border-gray-300 hover:bg-gray-50 transition-colors"
            >
              {copied ? '✅ Copied!' : '📋 Copy calldata'}
            </button>
          </div>
          <textarea
            readOnly
            value={job.calldata_hex}
            className="w-full font-mono text-xs bg-gray-50 border border-gray-200 rounded p-3 resize-none text-gray-700 focus:outline-none"
            rows={3}
          />
          <p className="text-xs text-gray-400 mt-1">
            This is the sha256({job.chain_key}:commitment_sha256) value to submit on-chain.
          </p>
        </div>

        {/* Submit via EFOS Signer */}
        {canEfosSubmit && (
          <div className="bg-white rounded-lg border border-indigo-200 p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-gray-800">🤖 Submit via EFOS Signer</h2>
              <span className="text-xs text-indigo-600 bg-indigo-50 border border-indigo-200 rounded px-2 py-0.5">
                Automated pipeline
              </span>
            </div>
            <p className="text-sm text-gray-600 mb-4">
              Simulate, sign, and broadcast on-chain using the configured EFOS signer for{' '}
              <code className="font-mono bg-gray-100 px-1 rounded">{job.chain_key}</code>.
            </p>
            <div className="flex gap-3 flex-wrap">
              <button
                onClick={handleDryRun}
                disabled={dryRunning || submitRunning}
                className="px-4 py-2 border border-gray-300 text-sm rounded hover:bg-gray-50 disabled:opacity-50"
              >
                {dryRunning ? 'Simulating…' : '🔬 Dry-run'}
              </button>
              <button
                onClick={handleEfosSubmit}
                disabled={submitRunning || dryRunning}
                className="px-4 py-2 bg-indigo-600 text-white text-sm rounded hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitRunning ? 'Submitting…' : '🚀 Submit'}
              </button>
            </div>

            {dryRunErr && <p className="mt-3 text-sm text-red-600">{dryRunErr}</p>}
            {submitErr2 && <p className="mt-3 text-sm text-red-600">{submitErr2}</p>}

            {submitResult?.ok && (
              <div className="mt-4 rounded p-4 bg-green-50 border border-green-200 text-sm">
                <p className="font-semibold text-green-800 mb-1">✅ Broadcast successful</p>
                {submitResult.tx_attempt_id && (
                  <p className="font-mono text-xs text-gray-600">attempt: {submitResult.tx_attempt_id}</p>
                )}
                {(submitResult.anchor_job as AnchorJob | undefined)?.tx_hash && (
                  <p className="font-mono text-xs text-gray-800 break-all mt-1">
                    tx_hash: {(submitResult.anchor_job as AnchorJob).tx_hash}
                  </p>
                )}
              </div>
            )}

            {dryRunResult?.dry_run && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-gray-700 mb-2">Dry-run result (no tx broadcast)</p>
                <textarea
                  readOnly
                  value={JSON.stringify(dryRunResult, null, 2)}
                  className="w-full font-mono text-xs bg-gray-50 border border-gray-200 rounded p-3 resize-none"
                  rows={12}
                />
              </div>
            )}
          </div>
        )}

        {/* Fee Bump (submitted jobs only) */}
        {canBump && (
          <div className={`bg-white rounded-lg border p-5 ${
            isStuck ? 'border-orange-300 bg-orange-50/30' : 'border-gray-200'
          }`}>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-gray-800">
                🔄 EIP-1559 Fee Bump
                {isStuck && (
                  <span className="ml-2 text-orange-700 font-normal">— tx stuck</span>
                )}
              </h2>
              <span className="text-xs text-gray-500 font-mono">
                {job.bump_count} / 10 bumps used
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs text-gray-600 mb-4">
              <div>
                <span className="text-gray-400 uppercase tracking-wide block">Current tx</span>
                <span className="font-mono break-all">{(job.current_tx_hash ?? job.tx_hash ?? '—').slice(0, 24)}…</span>
              </div>
              {job.last_fee_bump_at && (
                <div>
                  <span className="text-gray-400 uppercase tracking-wide block">Last bump</span>
                  <span>{new Date(job.last_fee_bump_at).toLocaleString()}</span>
                </div>
              )}
              {job.submitted_at && (
                <div>
                  <span className="text-gray-400 uppercase tracking-wide block">Pending age</span>
                  <span className={isStuck ? 'text-orange-700 font-semibold' : ''}>
                    {Math.round(pendingAgeSec)}s
                  </span>
                </div>
              )}
            </div>

            <button
              onClick={handleBumpFee}
              disabled={bumping}
              className={`px-4 py-2 text-sm font-medium rounded disabled:opacity-50 ${
                isStuck
                  ? 'bg-orange-600 text-white hover:bg-orange-700'
                  : 'bg-gray-800 text-white hover:bg-gray-900'
              }`}
            >
              {bumping ? 'Bumping…' : '🚀 Bump fee now'}
            </button>

            <button
              onClick={handleRebroadcast}
              disabled={rebroadcasting}
              className="px-4 py-2 text-sm font-medium rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              title="Re-send the same signed bytes to the RPC node (no re-signing, no fee change)"
            >
              {rebroadcasting ? 'Rebroadcasting…' : '🔁 Rebroadcast'}
            </button>

            {bumpErr && <p className="mt-3 text-sm text-red-600">{bumpErr}</p>}
            {bumpResult && (
              <div className="mt-3 rounded p-3 bg-green-50 border border-green-200 text-xs">
                <p className="font-semibold text-green-800">✅ Replacement tx broadcast</p>
                <p className="font-mono text-gray-700 break-all mt-1">tx: {bumpResult.tx_hash}</p>
                <p className="font-mono text-gray-500 mt-0.5">attempt: {bumpResult.tx_attempt_id}</p>
              </div>
            )}
            {rebroadcastErr && <p className="mt-3 text-sm text-red-600">{rebroadcastErr}</p>}
            {rebroadcastResult && (
              <div className="mt-3 rounded p-3 bg-blue-50 border border-blue-200 text-xs">
                <p className="font-semibold text-blue-800">🔁 Rebroadcast sent</p>
                <p className="font-mono text-gray-700 break-all mt-1">tx: {rebroadcastResult.tx_hash}</p>
              </div>
            )}
          </div>
        )}

        {/* Supervisor State (submitted jobs only) */}
        {job.status === 'submitted' && (
          <div className="bg-white rounded-lg border border-gray-200 p-5">
            <h2 className="text-sm font-semibold text-gray-800 mb-3">🤖 Supervisor State</h2>
            <div className="grid grid-cols-2 gap-4 text-xs text-gray-600 mb-4 sm:grid-cols-4">
              <div>
                <span className="text-gray-400 uppercase tracking-wide block">Pending age</span>
                <span className={`font-mono ${isStuck ? 'text-orange-700 font-semibold' : ''}`}>
                  {Math.round(pendingAgeSec)}s
                </span>
              </div>
              <div>
                <span className="text-gray-400 uppercase tracking-wide block">Bumps</span>
                <span className="font-mono">{job.bump_count} / 10</span>
              </div>
              <div>
                <span className="text-gray-400 uppercase tracking-wide block">Rebroadcasts</span>
                <span className="font-mono">{job.rebroadcast_count ?? 0}</span>
              </div>
              <div>
                <span className="text-gray-400 uppercase tracking-wide block">Replace errors</span>
                <span className={`font-mono ${(job.replacement_error_count ?? 0) > 0 ? 'text-red-600 font-semibold' : ''}`}>
                  {job.replacement_error_count ?? 0}
                </span>
              </div>
              {job.last_rebroadcast_at && (
                <div>
                  <span className="text-gray-400 uppercase tracking-wide block">Last rebroadcast</span>
                  <span>{new Date(job.last_rebroadcast_at).toLocaleString()}</span>
                </div>
              )}
              {job.last_anchor_decision_at && (
                <div>
                  <span className="text-gray-400 uppercase tracking-wide block">Last decision</span>
                  <span>{new Date(job.last_anchor_decision_at).toLocaleString()}</span>
                </div>
              )}
            </div>
            {job.last_anchor_decision_json && (() => {
              try {
                const parsed = JSON.parse(job.last_anchor_decision_json);
                return (
                  <div>
                    <p className="text-xs font-semibold text-gray-500 mb-1">Last decision JSON</p>
                    <pre className="text-xs bg-gray-50 border border-gray-200 rounded p-3 overflow-x-auto whitespace-pre-wrap break-all">
                      {JSON.stringify(parsed, null, 2)}
                    </pre>
                  </div>
                );
              } catch {
                return null;
              }
            })()}
          </div>
        )}

        {/* TX Attempt History */}
        {(attempts.length > 0 || attemptsLoading) && (
          <div className="bg-white rounded-lg border border-gray-200 p-5">
            <h2 className="text-sm font-semibold text-gray-800 mb-3">
              🗂 Broadcast Attempts
              <span className="ml-2 text-xs font-normal text-gray-400">({attempts.length})</span>
            </h2>
            {attemptsLoading && attempts.length === 0 ? (
              <p className="text-xs text-gray-400">Loading…</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-gray-100 text-gray-400 uppercase tracking-wide">
                      <th className="text-left py-2 pr-4 font-medium">Tx Hash</th>
                      <th className="text-left py-2 pr-4 font-medium">Nonce</th>
                      <th className="text-left py-2 pr-4 font-medium">Gas Limit</th>
                      <th className="text-left py-2 pr-4 font-medium">Max Fee (gwei)</th>
                      <th className="text-left py-2 pr-4 font-medium">Priority (gwei)</th>
                      <th className="text-left py-2 font-medium">Broadcast At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {attempts.map((a, i) => {
                      const isCurrent = a.tx_hash === (job.current_tx_hash ?? job.tx_hash);
                      const isMined   = job.status === 'confirmed' && a.tx_hash === job.tx_hash;
                      const maxGwei = (BigInt(a.max_fee_per_gas_wei) / 1_000_000_000n).toString();
                      const tipGwei = (BigInt(a.max_priority_fee_per_gas_wei) / 1_000_000_000n).toString();
                      return (
                        <tr key={a.id} className={isMined ? 'bg-green-50' : isCurrent ? 'bg-blue-50' : ''}>
                          <td className="py-2 pr-4 font-mono">
                            {isMined  && <span className="mr-1 text-green-600" title="mined">⛏</span>}
                            {!isMined && isCurrent && <span className="mr-1 text-blue-600" title="current">●</span>}
                            {a.tx_hash.slice(0, 14)}…
                            {isMined && (
                              <span className="ml-1 text-green-700 font-semibold">(mined)</span>
                            )}
                            {!isMined && i === 0 && attempts.length > 1 && (
                              <span className="ml-1 text-purple-600 font-semibold">(latest)</span>
                            )}
                          </td>
                          <td className="py-2 pr-4 font-mono">{a.nonce}</td>
                          <td className="py-2 pr-4 font-mono">{a.gas_limit.toLocaleString()}</td>
                          <td className="py-2 pr-4 font-mono">{maxGwei}</td>
                          <td className="py-2 pr-4 font-mono">{tipGwei}</td>
                          <td className="py-2 text-gray-500">{new Date(a.created_at).toLocaleString()}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Decision Timeline */}
        <DecisionTimeline anchorJobId={id} />

        {/* Cost Breakdown */}
        <JobCostPanel anchorJobId={id} />

        {/* Mark Submitted */}
        {!isTerminal && (
          <div className="bg-white rounded-lg border border-gray-200 p-5">
            <h2 className="text-sm font-semibold text-gray-800 mb-3">
              {canMarkSubmitted ? 'Mark as Submitted' : 'Already Submitted'}
            </h2>
            {canMarkSubmitted ? (
              <div className="space-y-3">
                <p className="text-sm text-gray-600">
                  After broadcasting the calldata on-chain, record the transaction hash here.
                </p>
                <div className="flex gap-3">
                  <input
                    type="text"
                    placeholder="0x0000…0000 (32-byte hex)"
                    className="flex-1 border border-gray-300 rounded px-3 py-2 text-sm font-mono"
                    value={txHashInput}
                    onChange={(e) => setTxHashInput(e.target.value)}
                    disabled={submitting}
                  />
                  <button
                    onClick={handleMarkSubmitted}
                    disabled={submitting || !txHashInput.trim()}
                    className="px-4 py-2 bg-indigo-600 text-white text-sm rounded hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {submitting ? 'Saving…' : 'Mark Submitted'}
                  </button>
                </div>
                {submitErr && (
                  <p className="text-sm text-red-600">{submitErr}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-gray-500">
                tx_hash <code className="font-mono bg-gray-100 px-1 rounded">{job.tx_hash?.slice(0, 18)}…</code> is recorded.
                Status will be updated automatically by the confirm worker.
              </p>
            )}
          </div>
        )}

        {/* On-chain Verify */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-gray-800">On-chain Verification</h2>
            {statusBadge(job.status)}
          </div>

          {canVerify && (
            <div className="space-y-3">
              <p className="text-sm text-gray-600">
                Verify the on-chain commitment matches the stored calldata_hex.
              </p>
              <button
                onClick={handleVerify}
                disabled={verifying}
                className="px-4 py-2 bg-green-600 text-white text-sm rounded hover:bg-green-700 disabled:opacity-50"
              >
                {verifying ? 'Verifying…' : '🔍 Verify On-chain'}
              </button>
              {verifyErr && (
                <p className="text-sm text-red-600">{verifyErr}</p>
              )}
            </div>
          )}

          {verifyResult && (
            <div className={`mt-4 rounded p-4 text-sm ${verifyResult.ok ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
              <p className={`font-semibold mb-2 ${verifyResult.ok ? 'text-green-800' : 'text-red-800'}`}>
                {verifyResult.ok ? '✅ Commitment verified on-chain' : '❌ Commitment mismatch'}
              </p>
              {verifyResult.verified_commitment_sha256 && (
                <p className="font-mono text-xs text-gray-700 break-all">
                  verified: {verifyResult.verified_commitment_sha256}
                </p>
              )}
              {verifyResult.explorer_href && (
                <a
                  href={verifyResult.explorer_href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-block mt-2 text-blue-600 hover:underline text-xs"
                >
                  🔗 View on block explorer →
                </a>
              )}
            </div>
          )}

          {job.status === 'confirmed' && !verifyResult && (
            <div className="mt-3 rounded p-4 bg-green-50 border border-green-200 text-sm text-green-800">
              ✅ This anchor job has been confirmed on-chain.
              {job.verify_checked_at && (
                <span className="ml-2 text-xs text-green-600">
                  (checked {new Date(job.verify_checked_at).toLocaleString()})
                </span>
              )}
            </div>
          )}

          {job.status === 'failed' && job.failure_code && (
            <div className="mt-3 rounded p-4 bg-red-50 border border-red-200 text-sm text-red-800">
              ❌ <strong>{job.failure_code}</strong>
              {job.failure_detail && (
                <p className="text-xs text-red-600 mt-1">{job.failure_detail}</p>
              )}
            </div>
          )}
        </div>

      </main>
    </div>
  );
}
