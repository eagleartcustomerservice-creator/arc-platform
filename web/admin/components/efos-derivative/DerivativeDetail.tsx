'use client';

/**
 * EFOS Derivative Job Detail Component
 *
 * Shows full job detail with:
 *   - KPI cards: Status, Progress, Output Dimensions, Grid, Kernel
 *   - Live tile progress bar (auto-polls every 1.5 s while active)
 *   - Verify tab: calls GET /v1/efos/derivatives/resize/jobs/:id/verify
 *   - Proof tab: tile index lookup (tx/ty → index) → GET .../proof/:tile_index
 *   - Cancel button (only shown for queued/running jobs)
 */

import { useState, useEffect, useCallback, useRef } from 'react';

// ── Types ────────────────────────────────────────────────────────

interface DerivativeJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  kernel: string | null;
  src_path: string | null;
  src_sha256: string | null;
  out_px_w: number | null;
  out_px_h: number | null;
  grid_w: number | null;
  grid_h: number | null;
  tiles_total: number;
  tiles_done: number;
  merkle_root_sha256: string | null;
  plan_hash: string;
  resize_plan_json: string | null;
  resize_spec_json: string | null;
  failure_code: string | null;
  failure_detail: string | null;
  created_at: string;
  updated_at: string;
  finalized_at: string | null;
}

interface Progress {
  id: string;
  status: string;
  tiles_done: number;
  tiles_total: number | null;
  merkle_root_sha256: string | null;
  finalized_at: string | null;
  pct: number | null;
}

interface VerifyResult {
  ok: boolean;
  message?: string;
  merkle_root: string;
  tiles_verified: number;
}

interface VerifyRun {
  id: string;
  job_id: string;
  mode: 'spot' | 'full';
  seed_sha256: string;
  started_at: string;
  completed_at: string | null;
  tiles_total: number;
  tiles_checked: number;
  tiles_failed: number;
  status: 'running' | 'passed' | 'failed' | 'error';
  error_code: string | null;
  error_detail: string | null;
}

interface VerifyFailure {
  id: string;
  verify_run_id: string;
  job_id: string;
  tx: number;
  ty: number;
  file_offset: number;
  byte_length: number;
  expected_tile_sha256: string;
  actual_tile_sha256: string;
  created_at: string;
}
interface VerifyAttestation {
  id: string;
  derivative_job_id: string;
  verify_run_id: string;
  attestation_sha256: string;
  attestation_json: string;
  signature_b64: string;
  key_id: string;
  failures_sha256: string;
  evidence_json: string;
  created_at: string;
  ops_ledger_event_id: string | null;
  tail_batch_id: string | null;
  anchor_job_id: string | null;
  tx_hash: string | null;
}

interface AnchorJob {
  id: string;
  kind: string;
  chain_key: string;
  commitment_sha256: string;
  calldata_hex: string;
  status: string;
  tx_hash: string | null;
  created_at: string;
  submitted_at: string | null;
  confirmed_at: string | null;
}

interface ProofResult {
  tile_index: number;
  leaf_hash: string;
  proof: { hash: string; position: 'left' | 'right' }[];
  root: string;
  format_version: string;
}

const TERMINAL = new Set(['done', 'failed']);

// ── Sub-components ────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  mono = false,
  accent,
  sub,
}: {
  label: string;
  value: string;
  mono?: boolean;
  accent?: string;
  sub?: string;
}) {
  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-5">
      <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-1">{label}</div>
      <div className={`text-2xl font-bold ${accent ?? 'text-arc-text-1'} ${mono ? 'font-mono' : ''}`}>
        {value}
      </div>
      {sub && <div className="text-xs text-arc-text-3 mt-1 font-mono">{sub}</div>}
    </div>
  );
}

function statusAccent(status: string): string {
  switch (status) {
    case 'done': return 'text-green-400';
    case 'running': return 'text-blue-400';
    case 'queued': return 'text-yellow-400';
    case 'failed': return 'text-red-400';
    default: return 'text-arc-text-1';
  }
}

function HashChip({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  const short = `${value.slice(0, 12)}…${value.slice(-8)}`;
  return (
    <div className="flex items-start gap-2 py-2 border-b border-arc-border-1 last:border-0">
      <span className="text-xs text-arc-text-3 w-28 flex-shrink-0 pt-0.5">{label}</span>
      <span className="text-xs font-mono text-arc-text-2 break-all" title={value}>{short}</span>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────

export default function DerivativeDetail({ id }: { id: string }) {
  const [job, setJob] = useState<DerivativeJob | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [loadingJob, setLoadingJob] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'details' | 'verify' | 'proof' | 'forensic'>('details');

  // Verify state
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<VerifyResult | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Proof state
  const [proofTx, setProofTx] = useState('');
  const [proofTy, setProofTy] = useState('');
  const [fetchingProof, setFetchingProof] = useState(false);
  const [proofResult, setProofResult] = useState<ProofResult | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  // Cancel state
  const [canceling, setCanceling] = useState(false);

  // Forensic verify state
  const [forensicMode, setForensicMode] = useState<'spot' | 'full'>('spot');
  const [forensicRunning, setForensicRunning] = useState(false);
  const [forensicLatestRun, setForensicLatestRun] = useState<VerifyRun | null>(null);
  const [forensicRuns, setForensicRuns] = useState<VerifyRun[]>([]);
  const [forensicFailures, setForensicFailures] = useState<VerifyFailure[]>([]);
  const [forensicError, setForensicError] = useState<string | null>(null);
  // Attestation + chain state
  const [attestation, setAttestation] = useState<VerifyAttestation | null>(null);
  const [attestLoading, setAttestLoading] = useState(false);
  const [attestError, setAttestError] = useState<string | null>(null);
  const [anchorJob, setAnchorJob] = useState<AnchorJob | null>(null);
  const [anchorLoading, setAnchorLoading] = useState(false);
  const [txHashInput, setTxHashInput] = useState('');
  const [txHashSaving, setTxHashSaving] = useState(false);
  const [txHashError, setTxHashError] = useState<string | null>(null);
  const [onchainVerifying, setOnchainVerifying] = useState(false);
  const [onchainResult, setOnchainResult] = useState<Record<string, unknown> | null>(null);
  const [onchainError, setOnchainError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? '';

  // ── Fetch helpers ──────────────────────────────────────────────

  const fetchJob = useCallback(async () => {
    try {
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/resize/jobs/${id}`);
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        throw new Error(b?.error?.message ?? `HTTP ${res.status}`);
      }
      const body = await res.json();
      setJob(body.data);
      setError(null);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoadingJob(false);
    }
  }, [baseUrl, id]);

  const fetchProgress = useCallback(async () => {
    try {
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/resize/jobs/${id}/progress`);
      if (!res.ok) return;
      const body = await res.json();
      setProgress(body.data);
    } catch {
      // non-fatal
    }
  }, [baseUrl, id]);

  // ── Initial load ───────────────────────────────────────────────

  useEffect(() => {
    fetchJob();
    fetchProgress();
  }, [fetchJob, fetchProgress]);

  // ── Auto-refresh progress while active ────────────────────────

  useEffect(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (!progress || TERMINAL.has(progress.status)) return;

    timerRef.current = setInterval(async () => {
      await fetchProgress();
      // Also refresh job on status change detection
      if (progress && !TERMINAL.has(progress.status)) fetchJob();
    }, 1500);

    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [progress?.status, fetchProgress, fetchJob]);

  // ── Actions ────────────────────────────────────────────────────

  const handleVerify = async () => {
    setVerifying(true);
    setVerifyResult(null);
    setVerifyError(null);
    try {
      // Existing verify endpoint from efosDerivativeResizeRoutes
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/resize/jobs/${id}/verify`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      setVerifyResult(body.data);
    } catch (err: unknown) {
      setVerifyError((err as Error).message);
    } finally {
      setVerifying(false);
    }
  };

  const handleProof = async () => {
    setFetchingProof(true);
    setProofResult(null);
    setProofError(null);
    try {
      const tx = parseInt(proofTx, 10);
      const ty = parseInt(proofTy, 10);
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) throw new Error('tx and ty must be integers');
      const gridW = job?.grid_w ?? progress?.tiles_total ? null : null;
      const gw = job?.grid_w;
      if (!gw) throw new Error('Grid width not available — job may still be queued');
      const tileIndex = ty * gw + tx;

      // Existing proof endpoint from efosDerivativeResizeRoutes
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/resize/jobs/${id}/proof/${tileIndex}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      setProofResult(body.data);
    } catch (err: unknown) {
      setProofError((err as Error).message);
    } finally {
      setFetchingProof(false);
    }
  };

  const handleCancel = async () => {
    if (!confirm(`Cancel job ${id}? This cannot be undone.`)) return;
    setCanceling(true);
    try {
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/resize/jobs/${id}/cancel`, {
        method: 'POST',
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      await fetchJob();
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setCanceling(false);
    }
  };

  const handleForensicVerify = async () => {
    setForensicRunning(true);
    setForensicError(null);
    setForensicFailures([]);
    try {
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/${id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: forensicMode, spot_count: 32 }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? body?.error ?? `HTTP ${res.status}`);
      const run = body.data ?? body;
      setForensicLatestRun(run);
      // Fetch run history
      const runsRes = await fetch(`${baseUrl}/v1/efos/derivatives/${id}/verify/runs`);
      const runsBody = await runsRes.json();
      setForensicRuns((runsBody.data ?? runsBody)?.runs ?? []);
      // Fetch failures if mismatch
      if (run.status === 'failed' && run.verify_run_id) {
        const fRes = await fetch(`${baseUrl}/v1/efos/derivatives/${id}/verify/runs/${run.verify_run_id}/failures`);
        const fBody = await fRes.json();
        setForensicFailures((fBody.data ?? fBody)?.failures ?? []);
      }
    } catch (err: unknown) {
      setForensicError((err as Error).message);
    } finally {
      setForensicRunning(false);
    }
  };

  const loadForensicRuns = useCallback(async () => {
    try {
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/${id}/verify/runs`);
      const body = await res.json();
      const runs: VerifyRun[] = (body.data ?? body)?.runs ?? [];
      setForensicRuns(runs);
      if (runs.length > 0) setForensicLatestRun(runs[0]);
    } catch { /* non-fatal */ }
  }, [baseUrl, id]);
  const handleAttest = async (runId: string) => {
    setAttestLoading(true);
    setAttestError(null);
    try {
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/${id}/verify/runs/${runId}/attest`, {
        method: 'POST',
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      const att = body.data ?? body;
      setAttestation(att);
      if (att.anchor_job_id) {
        const ajRes = await fetch(`${baseUrl}/v1/efos/anchor-jobs/${att.anchor_job_id}`);
        const ajBody = await ajRes.json();
        if (ajRes.ok) setAnchorJob(ajBody.data ?? ajBody);
      }
    } catch (err: unknown) {
      setAttestError((err as Error).message);
    } finally {
      setAttestLoading(false);
    }
  };

  const handleLoadAttestation = async (runId: string) => {
    try {
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/${id}/verify/runs/${runId}/attestation`);
      if (!res.ok) return;
      const body = await res.json();
      const att = body.data ?? body;
      setAttestation(att);
      if (att.anchor_job_id) {
        const ajRes = await fetch(`${baseUrl}/v1/efos/anchor-jobs/${att.anchor_job_id}`);
        const ajBody = await ajRes.json();
        if (ajRes.ok) setAnchorJob(ajBody.data ?? ajBody);
      }
    } catch { /* non-fatal */ }
  };

  const handleBuildBatch = async () => {
    setAnchorLoading(true);
    setAttestError(null);
    try {
      const res = await fetch(`${baseUrl}/v1/efos/ops-ledger/tail/batches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain_key: 'ethereum:mainnet', max_events: 200 }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      const result = body.data ?? body;
      if (result.anchor_job_id) {
        const ajRes = await fetch(`${baseUrl}/v1/efos/anchor-jobs/${result.anchor_job_id}`);
        const ajBody = await ajRes.json();
        if (ajRes.ok) setAnchorJob(ajBody.data ?? ajBody);
      }
      // Refresh attestation to pick up new anchor_job_id + tail_batch_id
      if (attestation?.verify_run_id) {
        await handleLoadAttestation(attestation.verify_run_id);
      }
    } catch (err: unknown) {
      setAttestError((err as Error).message);
    } finally {
      setAnchorLoading(false);
    }
  };

  const handleSubmitTxHash = async () => {
    if (!anchorJob) return;
    setTxHashSaving(true);
    setTxHashError(null);
    try {
      const res = await fetch(`${baseUrl}/v1/efos/anchor-jobs/${anchorJob.id}/submit`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tx_hash: txHashInput }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      setAnchorJob(body.data ?? body);
      setTxHashInput('');
    } catch (err: unknown) {
      setTxHashError((err as Error).message);
    } finally {
      setTxHashSaving(false);
    }
  };

  const handleVerifyOnchain = async (runId: string) => {
    setOnchainVerifying(true);
    setOnchainResult(null);
    setOnchainError(null);
    try {
      const res = await fetch(
        `${baseUrl}/v1/efos/derivatives/${id}/verify/runs/${runId}/verify-onchain`,
        { method: 'POST' },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      setOnchainResult(body.data ?? body);
    } catch (err: unknown) {
      setOnchainError((err as Error).message);
    } finally {
      setOnchainVerifying(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────

  if (loadingJob) {
    return (
      <div className="flex items-center justify-center py-24 text-arc-text-3">
        Loading job…
      </div>
    );
  }

  if (error && !job) {
    return (
      <div className="bg-red-900/30 border border-red-700 rounded-xl p-6 text-red-300">
        {error}
      </div>
    );
  }

  const status = progress?.status ?? job?.status ?? '';
  const tilesDone = progress?.tiles_done ?? job?.tiles_done ?? 0;
  const tilesTotal = progress?.tiles_total ?? job?.tiles_total ?? null;
  const pctVal = tilesTotal ? Math.round((tilesDone / tilesTotal) * 100) : null;
  const isActive = !TERMINAL.has(status);
  const isCancelable = status === 'queued' || status === 'running';

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard
          label="Status"
          value={status.charAt(0).toUpperCase() + status.slice(1)}
          accent={statusAccent(status)}
          sub={isActive ? 'auto-refreshing' : undefined}
        />
        <KpiCard
          label="Progress"
          value={pctVal !== null ? `${pctVal}%` : '—'}
          sub={tilesTotal ? `${tilesDone} / ${tilesTotal} tiles` : undefined}
        />
        <KpiCard
          label="Output"
          value={job?.out_px_w && job?.out_px_h ? `${job.out_px_w}×${job.out_px_h}` : '—'}
          mono
          sub={job?.grid_w && job?.grid_h ? `${job.grid_w}×${job.grid_h} grid` : undefined}
        />
        <KpiCard
          label="Kernel"
          value={job?.kernel ?? '—'}
          mono
        />
      </div>

      {/* Progress bar */}
      {tilesTotal !== null && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-4 space-y-2">
          <div className="flex justify-between text-xs text-arc-text-3 font-mono">
            <span>Tiles rendered</span>
            <span>{tilesDone} / {tilesTotal} ({pctVal ?? 0}%)</span>
          </div>
          <div className="w-full bg-arc-bg-1 rounded-full h-2 border border-arc-border-1">
            <div
              className={`h-2 rounded-full transition-all ${status === 'done' ? 'bg-green-500' : status === 'failed' ? 'bg-red-500' : 'bg-arc-gold-dim'}`}
              style={{ width: `${pctVal ?? 0}%` }}
            />
          </div>
        </div>
      )}

      {/* Download actions (only when finalized) */}
      {(progress?.finalized_at || job?.finalized_at) && (
        <div className="flex flex-wrap gap-3">
          <a
            href={`${baseUrl}/v1/efos/derivatives/${id}/output`}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl border border-arc-border-1 text-sm font-medium text-arc-text-1 hover:border-arc-gold-dim hover:bg-arc-bg-3 transition-colors"
            download
          >
            <svg className="w-4 h-4 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            Download TIFF
          </a>
          <a
            href={`${baseUrl}/v1/efos/derivatives/${id}/manifest`}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl border border-arc-border-1 text-sm font-medium text-arc-text-1 hover:border-arc-gold-dim hover:bg-arc-bg-3 transition-colors"
            download
          >
            <svg className="w-4 h-4 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            Download Manifest
          </a>
        </div>
      )}

      {/* Failure info */}
      {status === 'failed' && job?.failure_code && (
        <div className="bg-red-900/30 border border-red-700 rounded-xl p-4">
          <div className="text-xs uppercase tracking-wide text-red-400 font-semibold mb-1">{job.failure_code}</div>
          <div className="text-sm text-red-200">{job.failure_detail ?? 'No details recorded'}</div>
        </div>
      )}

      {/* Tabs */}
      <div>
        <div className="flex border-b border-arc-border-1 mb-4 gap-1">
          {(['details', 'verify', 'proof', 'forensic'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={[
                'px-4 py-2 text-sm font-medium border-b-2 transition-colors capitalize',
                activeTab === tab
                  ? 'border-arc-gold-dim text-arc-text-1'
                  : 'border-transparent text-arc-text-3 hover:text-arc-text-2',
              ].join(' ')}
            >
              {tab}
            </button>
          ))}
        </div>

        {/* Details Tab */}
        {activeTab === 'details' && (
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-6 space-y-0">
            <HashChip label="Job ID" value={job?.id ?? null} />
            <HashChip label="Plan Hash" value={job?.plan_hash ?? null} />
            <HashChip label="Merkle Root" value={job?.merkle_root_sha256 ?? progress?.merkle_root_sha256 ?? null} />
            <HashChip label="Src SHA-256" value={job?.src_sha256 ?? null} />
            <div className="flex items-start gap-2 py-2 border-b border-arc-border-1">
              <span className="text-xs text-arc-text-3 w-28 flex-shrink-0 pt-0.5">Source Path</span>
              <span className="text-xs font-mono text-arc-text-2 break-all">{job?.src_path ?? '—'}</span>
            </div>
            <div className="flex items-start gap-2 py-2 border-b border-arc-border-1">
              <span className="text-xs text-arc-text-3 w-28 flex-shrink-0 pt-0.5">Created</span>
              <span className="text-xs font-mono text-arc-text-2">{job?.created_at ?? '—'}</span>
            </div>
            <div className="flex items-start gap-2 py-2 border-b border-arc-border-1">
              <span className="text-xs text-arc-text-3 w-28 flex-shrink-0 pt-0.5">Updated</span>
              <span className="text-xs font-mono text-arc-text-2">{job?.updated_at ?? '—'}</span>
            </div>
            <div className="flex items-start gap-2 py-2">
              <span className="text-xs text-arc-text-3 w-28 flex-shrink-0 pt-0.5">Finalized</span>
              <span className="text-xs font-mono text-arc-text-2">{job?.finalized_at ?? progress?.finalized_at ?? '—'}</span>
            </div>
          </div>
        )}

        {/* Verify Tab */}
        {activeTab === 'verify' && (
          <div className="space-y-4">
            <p className="text-sm text-arc-text-2">
              Recompute the Merkle root from tile hashes in the database and compare against the
              stored root. This confirms full tile-set integrity for the job.
            </p>
            <button
              onClick={handleVerify}
              disabled={verifying || status !== 'done'}
              className="px-5 py-2 rounded-xl border border-arc-border-1 text-sm font-medium text-arc-text-1 hover:border-arc-gold-dim disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {verifying ? 'Verifying…' : 'Run Verification'}
            </button>
            {status !== 'done' && (
              <p className="text-xs text-arc-text-3">Verification is only available for completed jobs.</p>
            )}
            {verifyError && (
              <div className="bg-red-900/30 border border-red-700 rounded-xl p-4 text-red-300 text-sm">{verifyError}</div>
            )}
            {verifyResult && (
              <div className={`rounded-xl border p-4 space-y-2 ${verifyResult.ok ? 'bg-green-900/20 border-green-700' : 'bg-red-900/20 border-red-700'}`}>
                <div className={`text-sm font-semibold ${verifyResult.ok ? 'text-green-400' : 'text-red-400'}`}>
                  {verifyResult.ok ? '✓ Merkle root verified' : '✗ Verification failed'}
                </div>
                {verifyResult.message && (
                  <div className="text-sm text-arc-text-2">{verifyResult.message}</div>
                )}
                <div className="text-xs font-mono text-arc-text-3 break-all">
                  Root: {verifyResult.merkle_root}
                </div>
                <div className="text-xs text-arc-text-3">
                  {verifyResult.tiles_verified} tile{verifyResult.tiles_verified !== 1 ? 's' : ''} verified
                </div>
              </div>
            )}
          </div>
        )}

        {/* Proof Tab */}
        {activeTab === 'proof' && (
          <div className="space-y-4">
            <p className="text-sm text-arc-text-2">
              Retrieve a Merkle inclusion proof for a specific tile. Enter the tile&apos;s
              column (tx) and row (ty) coordinates in the grid.
            </p>
            {job?.grid_w && job?.grid_h && (
              <p className="text-xs text-arc-text-3 font-mono">
                Grid: {job.grid_w} cols × {job.grid_h} rows
                — tx ∈ [0, {job.grid_w - 1}], ty ∈ [0, {job.grid_h - 1}]
              </p>
            )}
            <div className="flex flex-wrap gap-3 items-end">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-arc-text-3">tx (column)</label>
                <input
                  type="number"
                  min={0}
                  value={proofTx}
                  onChange={(e) => setProofTx(e.target.value)}
                  className="w-24 px-3 py-1.5 rounded-lg border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 text-sm font-mono focus:outline-none focus:border-arc-gold-dim"
                  placeholder="0"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-arc-text-3">ty (row)</label>
                <input
                  type="number"
                  min={0}
                  value={proofTy}
                  onChange={(e) => setProofTy(e.target.value)}
                  className="w-24 px-3 py-1.5 rounded-lg border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 text-sm font-mono focus:outline-none focus:border-arc-gold-dim"
                  placeholder="0"
                />
              </div>
              <button
                onClick={handleProof}
                disabled={fetchingProof || !proofTx || !proofTy === undefined || status !== 'done'}
                className="px-5 py-2 rounded-xl border border-arc-border-1 text-sm font-medium text-arc-text-1 hover:border-arc-gold-dim disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                {fetchingProof ? 'Fetching…' : 'Get Proof'}
              </button>
            </div>
            {status !== 'done' && (
              <p className="text-xs text-arc-text-3">Proof lookup is only available for completed jobs.</p>
            )}
            {proofError && (
              <div className="bg-red-900/30 border border-red-700 rounded-xl p-4 text-red-300 text-sm">{proofError}</div>
            )}
            {proofResult && (
              <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-4 space-y-3">
                <div className="text-sm font-semibold text-arc-text-1">
                  Proof for tile #{proofResult.tile_index}
                </div>
                <div className="text-xs font-mono text-arc-text-3 break-all">
                  Leaf: {proofResult.leaf_hash}
                </div>
                <div className="text-xs font-mono text-arc-text-3 break-all">
                  Root: {proofResult.root}
                </div>
                <div className="text-xs text-arc-text-3">
                  Format: {proofResult.format_version} — {proofResult.proof.length} proof step{proofResult.proof.length !== 1 ? 's' : ''}
                </div>
                <div className="space-y-1">
                  {proofResult.proof.map((step, i) => (
                    <div key={i} className="flex gap-2 text-xs font-mono">
                      <span className="text-arc-text-3 w-6">{i}</span>
                      <span className={step.position === 'left' ? 'text-blue-400' : 'text-yellow-400'}>[{step.position}]</span>
                      <span className="text-arc-text-2 break-all">{step.hash.slice(0, 16)}…</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Forensic Tab */}
      {activeTab === 'forensic' && (
        <div className="space-y-4">
          <p className="text-sm text-arc-text-2">
            Forensic readback verification: reads tile bytes directly from the output BigTIFF
            at the stored file offset and recomputes SHA-256, comparing against committed tile hashes.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex rounded-lg border border-arc-border-1 overflow-hidden">
              {(['spot', 'full'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setForensicMode(m)}
                  className={[
                    'px-3 py-1.5 text-xs font-medium transition-colors capitalize',
                    forensicMode === m ? 'bg-arc-bg-3 text-arc-text-1' : 'text-arc-text-3 hover:text-arc-text-2',
                  ].join(' ')}
                >
                  {m === 'spot' ? 'Spot (32 tiles)' : 'Full (all tiles)'}
                </button>
              ))}
            </div>
            <button
              onClick={handleForensicVerify}
              disabled={forensicRunning || status !== 'done'}
              className="px-5 py-2 rounded-xl border border-arc-border-1 text-sm font-medium text-arc-text-1 hover:border-arc-gold-dim disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              {forensicRunning ? 'Running…' : 'Run Forensic Verify'}
            </button>
            <button
              onClick={loadForensicRuns}
              className="px-3 py-1.5 rounded-xl border border-arc-border-1 text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors"
            >
              Refresh History
            </button>
          </div>

          {status !== 'done' && (
            <p className="text-xs text-arc-text-3">Forensic verify is only available for completed jobs.</p>
          )}

          {forensicError && (
            <div className="bg-red-900/30 border border-red-700 rounded-xl p-4 text-red-300 text-sm">{forensicError}</div>
          )}

          {forensicLatestRun && (
            <div className={`rounded-xl border p-4 space-y-3 ${
              forensicLatestRun.status === 'passed' ? 'bg-green-900/20 border-green-700'
              : forensicLatestRun.status === 'failed' ? 'bg-red-900/20 border-red-700'
              : 'bg-arc-bg-2 border-arc-border-1'
            }`}>
              <div className="flex items-center justify-between">
                <span className={`text-sm font-semibold ${
                  forensicLatestRun.status === 'passed' ? 'text-green-400'
                  : forensicLatestRun.status === 'failed' ? 'text-red-400'
                  : 'text-arc-text-2'
                }`}>
                  {forensicLatestRun.status === 'passed' ? '✓ VERIFIED'
                    : forensicLatestRun.status === 'failed' ? '✗ MISMATCH'
                    : forensicLatestRun.status.toUpperCase()}
                </span>
                <span className="text-xs text-arc-text-3 font-mono uppercase">{forensicLatestRun.mode}</span>
              </div>
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div><div className="text-arc-text-3 mb-0.5">Checked</div><div className="font-mono text-arc-text-1">{forensicLatestRun.tiles_checked}</div></div>
                <div><div className="text-arc-text-3 mb-0.5">Failed</div><div className={`font-mono ${forensicLatestRun.tiles_failed > 0 ? 'text-red-400' : 'text-green-400'}`}>{forensicLatestRun.tiles_failed}</div></div>
                <div><div className="text-arc-text-3 mb-0.5">Total</div><div className="font-mono text-arc-text-1">{forensicLatestRun.tiles_total}</div></div>
              </div>
              <div className="text-xs font-mono text-arc-text-3 break-all">Seed: {forensicLatestRun.seed_sha256.slice(0, 24)}…</div>
              {forensicLatestRun.error_detail && (
                <div className="text-xs text-red-300 font-mono">{forensicLatestRun.error_detail}</div>
              )}
            </div>
          )}

          {forensicFailures.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-red-400 uppercase tracking-wide">
                Failure Evidence ({forensicFailures.length} tile{forensicFailures.length !== 1 ? 's' : ''})
              </div>
              <div className="overflow-x-auto rounded-xl border border-red-700/40">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-red-700/30">
                      {['tx', 'ty', 'offset', 'len', 'expected (12 chars)', 'actual (12 chars)'].map((h) => (
                        <th key={h} className="px-3 py-2 text-left font-medium text-arc-text-3">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {forensicFailures.map((f) => (
                      <tr key={f.id} className="border-b border-arc-border-1 last:border-0 hover:bg-red-900/10">
                        <td className="px-3 py-2 font-mono text-arc-text-2">{f.tx}</td>
                        <td className="px-3 py-2 font-mono text-arc-text-2">{f.ty}</td>
                        <td className="px-3 py-2 font-mono text-arc-text-3">{f.file_offset}</td>
                        <td className="px-3 py-2 font-mono text-arc-text-3">{f.byte_length}</td>
                        <td className="px-3 py-2 font-mono text-green-400" title={f.expected_tile_sha256}>{f.expected_tile_sha256.slice(0, 12)}…</td>
                        <td className="px-3 py-2 font-mono text-red-400" title={f.actual_tile_sha256}>{f.actual_tile_sha256.slice(0, 12)}…</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {forensicRuns.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-arc-text-3 uppercase tracking-wide">Run History</div>
              <div className="space-y-1">
                {forensicRuns.map((r) => (
                  <div key={r.id} className="flex items-center gap-3 px-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-xs">
                    <span className={`w-16 font-medium ${
                      r.status === 'passed' ? 'text-green-400'
                      : r.status === 'failed' ? 'text-red-400'
                      : 'text-arc-text-3'
                    }`}>{r.status.toUpperCase()}</span>
                    <span className="text-arc-text-3 capitalize">{r.mode}</span>
                    <span className="font-mono text-arc-text-3">{r.tiles_checked}/{r.tiles_total}</span>
                    {r.tiles_failed > 0 && (
                      <span className="text-red-400">{r.tiles_failed} failed</span>
                    )}
                    <span className="ml-auto font-mono text-arc-text-3 text-[10px]">{r.started_at.slice(0, 19)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Chain Attestation ─────────────────────────────── */}
          {forensicLatestRun && forensicLatestRun.status !== 'running' && (
            <div className="border-t border-arc-border-1 pt-4 mt-2 space-y-4">
              {/* Header row: section label + status badges */}
              <div className="flex items-center justify-between">
                <div className="text-xs font-semibold text-arc-text-3 uppercase tracking-wide">
                  Chain Attestation
                </div>
                <div className="flex items-center gap-2">
                  {attestation && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-green-900/30 border border-green-700/50 text-green-400">
                      ✓ Attested
                    </span>
                  )}
                  {onchainResult && (onchainResult as any).ok && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-900/30 border border-blue-700/50 text-blue-400">
                      ✓ On-chain
                    </span>
                  )}
                </div>
              </div>

              {/* Action buttons */}
              <div className="flex flex-wrap gap-2 items-center">
                {!attestation && (
                  <button
                    onClick={() => handleAttest(forensicLatestRun.id)}
                    disabled={attestLoading}
                    className="px-3 py-1.5 rounded-xl border border-arc-border-1 text-xs font-medium text-arc-text-1 hover:border-arc-gold-dim disabled:opacity-40 transition-colors"
                  >
                    {attestLoading ? 'Creating…' : 'Create Attestation'}
                  </button>
                )}
                {attestation && !anchorJob && (
                  <button
                    onClick={handleBuildBatch}
                    disabled={anchorLoading}
                    className="px-3 py-1.5 rounded-xl border border-arc-border-1 text-xs font-medium text-arc-text-1 hover:border-arc-gold-dim disabled:opacity-40 transition-colors"
                  >
                    {anchorLoading ? 'Building…' : 'Build Tail Batch'}
                  </button>
                )}
                {anchorJob && (
                  <button
                    onClick={() => navigator.clipboard.writeText(anchorJob.calldata_hex)}
                    className="px-3 py-1.5 rounded-xl border border-arc-border-1 text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors"
                  >
                    Copy Calldata
                  </button>
                )}
                {anchorJob && !anchorJob.tx_hash && (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="0x… tx hash"
                      value={txHashInput}
                      onChange={(e) => setTxHashInput(e.target.value)}
                      className="px-2 py-1 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-lg text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-dim w-52"
                    />
                    <button
                      onClick={handleSubmitTxHash}
                      disabled={txHashSaving || !txHashInput.trim()}
                      className="px-3 py-1.5 rounded-xl border border-arc-border-1 text-xs font-medium text-arc-text-1 hover:border-arc-gold-dim disabled:opacity-40 transition-colors"
                    >
                      {txHashSaving ? 'Saving…' : 'Mark Submitted'}
                    </button>
                  </div>
                )}
                {anchorJob?.tx_hash && !onchainResult && (
                  <button
                    onClick={() => handleVerifyOnchain(forensicLatestRun.id)}
                    disabled={onchainVerifying}
                    className="px-3 py-1.5 rounded-xl border border-arc-border-1 text-xs font-medium text-arc-text-1 hover:border-arc-gold-dim disabled:opacity-40 transition-colors"
                  >
                    {onchainVerifying ? 'Verifying…' : 'Verify On-chain'}
                  </button>
                )}
                {attestation && (
                  <button
                    onClick={() => handleLoadAttestation(forensicLatestRun.id)}
                    className="px-3 py-1.5 rounded-xl border border-arc-border-1 text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors"
                  >
                    Refresh
                  </button>
                )}
              </div>

              {/* Errors */}
              {(attestError ?? txHashError ?? onchainError) && (
                <div className="text-xs text-red-400 font-mono">
                  {attestError ?? txHashError ?? onchainError}
                </div>
              )}

              {/* Attestation card */}
              {attestation && (
                <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-arc-text-3 font-medium">Attestation</span>
                    <span className="font-mono text-arc-text-3 text-[10px]">{attestation.id}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="text-arc-text-3 w-24 flex-shrink-0">SHA-256</span>
                    <span
                      className="font-mono text-arc-text-2 break-all"
                      title={attestation.attestation_sha256}
                    >
                      {attestation.attestation_sha256.slice(0, 24)}…
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <span className="text-arc-text-3 w-24 flex-shrink-0">Key ID</span>
                    <span className="font-mono text-arc-text-2">{attestation.key_id}</span>
                  </div>
                  {attestation.ops_ledger_event_id && (
                    <div className="flex gap-2">
                      <span className="text-arc-text-3 w-24 flex-shrink-0">Ledger Event</span>
                      <span className="font-mono text-arc-text-3 text-[10px]">
                        {attestation.ops_ledger_event_id}
                      </span>
                    </div>
                  )}
                  {attestation.tail_batch_id && (
                    <div className="flex gap-2">
                      <span className="text-arc-text-3 w-24 flex-shrink-0">Tail Batch</span>
                      <span className="font-mono text-arc-text-3 text-[10px]">
                        {attestation.tail_batch_id}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Anchor job card */}
              {anchorJob && (
                <div className="bg-arc-bg-2 border border-arc-border-1 rounded-xl p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-arc-text-3 font-medium">Anchor Job</span>
                    <span className={`px-2 py-0.5 rounded font-medium ${
                      anchorJob.status === 'confirmed'
                        ? 'text-green-400 bg-green-900/30'
                        : anchorJob.status === 'submitted'
                          ? 'text-blue-400 bg-blue-900/30'
                          : 'text-arc-text-3 bg-arc-bg-3'
                    }`}>
                      {anchorJob.status.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <span className="text-arc-text-3 w-24 flex-shrink-0">Chain</span>
                    <span className="font-mono text-arc-text-2">{anchorJob.chain_key}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="text-arc-text-3 w-24 flex-shrink-0">Batch Root</span>
                    <span
                      className="font-mono text-arc-text-2 break-all"
                      title={anchorJob.commitment_sha256}
                    >
                      {anchorJob.commitment_sha256.slice(0, 24)}…
                    </span>
                  </div>
                  {anchorJob.tx_hash && (
                    <div className="flex gap-2">
                      <span className="text-arc-text-3 w-24 flex-shrink-0">Tx Hash</span>
                      <span className="font-mono text-arc-text-2 break-all">
                        {anchorJob.tx_hash}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* On-chain result */}
              {onchainResult && (
                <div className={`rounded-xl border p-3 space-y-2 text-xs ${
                  (onchainResult as any).ok
                    ? 'bg-blue-900/20 border-blue-700'
                    : 'bg-red-900/20 border-red-700'
                }`}>
                  <div className={`font-semibold ${(onchainResult as any).ok ? 'text-blue-400' : 'text-red-400'}`}>
                    {(onchainResult as any).ok ? '✓ On-chain Verified' : '✗ On-chain Failed'}
                  </div>
                  {(onchainResult as any).explorer_href ? (
                    <a
                      href={String((onchainResult as any).explorer_href)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-400 hover:underline font-mono text-[10px] break-all"
                    >
                      View on explorer ↗
                    </a>
                  ) : (onchainResult as any).tx_hash ? (
                    <span className="font-mono text-arc-text-2 break-all">
                      {String((onchainResult as any).tx_hash)}
                    </span>
                  ) : null}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Cancel action */}
      {isCancelable && (
        <div className="pt-4 border-t border-arc-border-1">
          <button
            onClick={handleCancel}
            disabled={canceling}
            className="px-5 py-2 rounded-xl border border-red-700 text-sm font-medium text-red-400 hover:bg-red-900/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {canceling ? 'Canceling…' : 'Cancel Job'}
          </button>
          <p className="text-xs text-arc-text-3 mt-2">
            Canceling will set the job to failed status. In-progress tile renders will not be persisted.
          </p>
        </div>
      )}
    </div>
  );
}
