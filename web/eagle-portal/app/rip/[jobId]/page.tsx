'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import api from '@arc/shared/lib/api-client';
import type {
  EfosRipJob,
  EfosRipJobEvent,
  EfosRipArtifact,
} from '@arc/shared/lib/types';

// ── Status helpers ────────────────────────────────────────────────

const STATUS_COLORS: Record<string, { dot: string; bg: string; text: string }> = {
  queued:       { dot: 'bg-amber-400',  bg: 'bg-amber-500/10',  text: 'text-amber-400' },
  claimed:      { dot: 'bg-blue-400',   bg: 'bg-blue-500/10',   text: 'text-blue-400' },
  decoding:     { dot: 'bg-purple-400', bg: 'bg-purple-500/10', text: 'text-purple-400' },
  geometry:     { dot: 'bg-purple-400', bg: 'bg-purple-500/10', text: 'text-purple-400' },
  color:        { dot: 'bg-purple-400', bg: 'bg-purple-500/10', text: 'text-purple-400' },
  calibration:  { dot: 'bg-purple-400', bg: 'bg-purple-500/10', text: 'text-purple-400' },
  screening:    { dot: 'bg-purple-400', bg: 'bg-purple-500/10', text: 'text-purple-400' },
  packing:      { dot: 'bg-purple-400', bg: 'bg-purple-500/10', text: 'text-purple-400' },
  spooling:     { dot: 'bg-purple-400', bg: 'bg-purple-500/10', text: 'text-purple-400' },
  completed:    { dot: 'bg-green-400',  bg: 'bg-green-500/10',  text: 'text-green-400' },
  failed:       { dot: 'bg-red-400',    bg: 'bg-red-500/10',    text: 'text-red-400' },
  canceled:     { dot: 'bg-zinc-400',   bg: 'bg-zinc-500/10',   text: 'text-zinc-400' },
  started:      { dot: 'bg-blue-400',   bg: 'bg-blue-500/10',   text: 'text-blue-400' },
  skipped:      { dot: 'bg-zinc-400',   bg: 'bg-zinc-500/10',   text: 'text-zinc-400' },
};

function StatusBadge({ status }: { status: string }) {
  const c = STATUS_COLORS[status] ?? STATUS_COLORS.queued;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium ${c.bg} ${c.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      {status}
    </span>
  );
}

const TERMINAL_STATUSES: Set<string> = new Set(['completed', 'failed', 'canceled']);

function shortHash(hash: string | null): string {
  if (!hash) return '—';
  return hash.length > 16 ? `${hash.slice(0, 8)}...${hash.slice(-8)}` : hash;
}

function shortPath(p: string | null): string {
  if (!p) return '—';
  const parts = p.split('/');
  return parts.length > 3 ? `.../${parts.slice(-3).join('/')}` : p;
}

function formatMs(ms: number | null): string {
  if (ms == null) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatIso(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

const INTENT_LABELS: Record<string, string> = {
  perceptual: 'Perceptual — gamut compression, smooth gradients',
  relative_colorimetric: 'Relative Colorimetric — map white point, clip out-of-gamut',
  absolute_colorimetric: 'Absolute Colorimetric — preserve absolute colors',
};

// ── Pipeline stages ───────────────────────────────────────────────

const PIPELINE_STAGES = [
  'decode', 'normalize', 'geometry', 'pcs_transform', 'calibration',
  'ink_limit', 'screening', 'pack', 'spool', 'pdf_generate', 'transport_poll', 'complete',
] as const;

// ── Data field row ────────────────────────────────────────────────

function Field({ label, value, mono }: { label: string; value: string | number | null | undefined; mono?: boolean }) {
  const display = value == null || value === '' ? '—' : String(value);
  return (
    <div>
      <span className="text-arc-text-3 text-xs">{label}</span>
      <p className={`text-xs mt-0.5 ${mono ? 'font-mono text-arc-text-2' : 'text-arc-text-2'}`}>
        {display}
      </p>
    </div>
  );
}

// ── Copy button ───────────────────────────────────────────────────

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <button
      onClick={handleCopy}
      className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-arc-bg-3 text-arc-text-3 hover:text-arc-text-2 transition-colors"
      title="Copy full value"
    >
      {copied ? '✓' : 'Copy'}
    </button>
  );
}

// ── Main Component ────────────────────────────────────────────────

export default function RipJobDetailPage() {
  const params = useParams();
  const jobId = params.jobId as string;

  const [job, setJob] = useState<EfosRipJob | null>(null);
  const [events, setEvents] = useState<EfosRipJobEvent[]>([]);
  const [artifacts, setArtifacts] = useState<EfosRipArtifact[]>([]);
  const [loading, setLoading] = useState(true);
  const [attestation, setAttestation] = useState<Record<string, unknown> | null>(null);
  const [verifyResult, setVerifyResult] = useState<{ valid: boolean; errors: string[] } | null>(null);
  const [expandedMeta, setExpandedMeta] = useState<Set<string>>(new Set());

  const fetchData = useCallback(async () => {
    try {
      const [jobRes, eventsRes, artifactsRes, attestRes] = await Promise.all([
        api.efosRip.getJob(jobId),
        api.efosRip.getJobEvents(jobId),
        api.efosRip.getJobArtifacts(jobId),
        api.efosRip.getAttestation(jobId),
      ]);
      setJob(jobRes.job);
      setEvents(eventsRes.events ?? []);
      setArtifacts(artifactsRes.artifacts ?? []);
      setAttestation(attestRes.attestation);
    } catch {
      // silently handle
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Action handlers ─────────────────────────────────────────────

  const handleClaim = async () => {
    await api.efosRip.claimJob(jobId);
    fetchData();
  };

  const handleProcess = async () => {
    await api.efosRip.processJob(jobId);
    fetchData();
  };

  const handleCancel = async () => {
    await api.efosRip.cancelJob(jobId);
    fetchData();
  };

  const handleVerifyAttestation = async () => {
    const res = await api.efosRip.verifyAttestation(jobId);
    setVerifyResult(res);
  };

  const toggleMeta = (eventId: string) => {
    setExpandedMeta((prev) => {
      const next = new Set(prev);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  };

  // ── Build stage status map from events ──────────────────────────

  const stageMap = new Map<string, { status: string; duration_ms: number | null }>();
  for (const e of events) {
    const existing = stageMap.get(e.stage);
    // Use the latest event status for each stage
    if (!existing || e.status === 'completed' || e.status === 'failed') {
      stageMap.set(e.stage, { status: e.status, duration_ms: e.duration_ms });
    }
  }

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-64 rounded-lg bg-arc-bg-2" />
        <div className="h-48 rounded-xl bg-arc-bg-2" />
        <div className="h-48 rounded-xl bg-arc-bg-2" />
      </div>
    );
  }

  if (!job) {
    return (
      <div className="space-y-4">
        <Link href="/rip" className="text-xs text-arc-text-3 hover:text-[var(--arc-gold-1)] transition-colors">
          &larr; Back to RIP Console
        </Link>
        <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-8 text-center">
          <p className="text-sm text-arc-text-3">RIP job not found</p>
          <p className="font-mono text-xs text-arc-text-3 mt-1">{jobId}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── Header ─────────────────────────────────────────────── */}
      <div>
        <Link href="/rip" className="text-xs text-arc-text-3 hover:text-[var(--arc-gold-1)] transition-colors">
          &larr; Back to RIP Console
        </Link>
        <div className="flex items-center justify-between mt-2">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold tracking-tight text-arc-text-1 font-mono">
              {job.job_id}
            </h1>
            <StatusBadge status={job.status} />
            {job.retry_count > 0 && (
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-400">
                Retry #{job.retry_count}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {job.status === 'queued' && (
              <button
                onClick={handleClaim}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 transition-colors"
              >
                Claim
              </button>
            )}
            {job.status === 'claimed' && (
              <button
                onClick={handleProcess}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--arc-gold-1)]/10 text-[var(--arc-gold-1)] hover:bg-[var(--arc-gold-1)]/20 transition-colors"
              >
                Process
              </button>
            )}
            {!TERMINAL_STATUSES.has(job.status) && (
              <button
                onClick={handleCancel}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Error Banner ───────────────────────────────────────── */}
      {job.error_message && (
        <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
          <p className="text-xs font-semibold text-red-400 mb-1">
            Error{job.error_code ? ` (${job.error_code})` : ''}
          </p>
          <p className="text-sm text-red-300">{job.error_message}</p>
        </div>
      )}

      {/* ── Job Identity ───────────────────────────────────────── */}
      <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
          Job Identity
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Field label="Source File" value={shortPath(job.source_file_path)} />
          <Field label="DPI" value={`${job.dpi_x} × ${job.dpi_y}`} />
          <Field label="Dimensions (px)" value={`${job.width_px} × ${job.height_px}`} />
          <Field label="Dimensions (in)" value={job.width_in && job.height_in ? `${job.width_in.toFixed(2)} × ${job.height_in.toFixed(2)}` : '—'} />
          <Field label="Tile Size" value={`${job.tile_size}px`} />
          <Field label="Fit Mode" value={job.fit_mode} />
          <Field label="Engine Build" value={job.engine_build_id} mono />
          <Field label="Transport Profile" value={job.transport_profile_id ? shortHash(job.transport_profile_id) : null} mono />
          <Field label="Created" value={formatIso(job.created_at)} />
          <Field label="Updated" value={formatIso(job.updated_at)} />
          <Field label="Finished" value={formatIso(job.finished_at)} />
          <Field label="Screening" value={job.screening_version} />
        </div>
      </div>

      {/* ── Color Pipeline ─────────────────────────────────────── */}
      <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
          Color Pipeline
        </h2>

        {/* 3-layer visual */}
        <div className="flex items-center gap-2 mb-5 overflow-x-auto pb-2">
          <div className="flex-shrink-0 rounded-lg border border-[var(--arc-border-1)] bg-arc-bg-3 px-3 py-2 text-center">
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Source</p>
            <p className="text-xs font-medium text-arc-text-2 mt-0.5">Input ICC</p>
          </div>
          <div className="flex-shrink-0 text-arc-text-3 text-xs">&rarr;</div>
          <div className="flex-shrink-0 rounded-lg border border-purple-500/20 bg-purple-500/5 px-3 py-2 text-center">
            <p className="text-[10px] text-purple-400 uppercase tracking-wider">Layer 2</p>
            <p className="text-xs font-medium text-purple-300 mt-0.5">
              {job.normalization_intent?.replace(/_/g, ' ') ?? 'relative colorimetric'}
            </p>
          </div>
          <div className="flex-shrink-0 text-arc-text-3 text-xs">&rarr;</div>
          <div className="flex-shrink-0 rounded-lg border border-[var(--arc-gold-1)]/20 bg-[var(--arc-gold-1)]/5 px-3 py-2 text-center">
            <p className="text-[10px] text-[var(--arc-gold-1)] uppercase tracking-wider">Working Space</p>
            <p className="text-xs font-medium text-arc-text-1 mt-0.5">AdobeRGB</p>
          </div>
          <div className="flex-shrink-0 text-arc-text-3 text-xs">&rarr;</div>
          <div className="flex-shrink-0 rounded-lg border border-green-500/20 bg-green-500/5 px-3 py-2 text-center">
            <p className="text-[10px] text-green-400 uppercase tracking-wider">Layer 3</p>
            <p className="text-xs font-medium text-green-300 mt-0.5">
              {job.output_intent?.replace(/_/g, ' ') ?? 'relative colorimetric'}
            </p>
          </div>
          <div className="flex-shrink-0 text-arc-text-3 text-xs">&rarr;</div>
          <div className="flex-shrink-0 rounded-lg border border-[var(--arc-border-1)] bg-arc-bg-3 px-3 py-2 text-center">
            <p className="text-[10px] text-arc-text-3 uppercase tracking-wider">Device</p>
            <p className="text-xs font-medium text-arc-text-2 mt-0.5">Media ICC</p>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <Field label="Working Space Profile" value={job.working_space_profile_id ? shortHash(job.working_space_profile_id) : null} mono />
          <Field label="Media ICC Profile" value={job.media_icc_profile_id ? shortHash(job.media_icc_profile_id) : null} mono />
          <div>
            <span className="text-arc-text-3 text-xs">Normalization Intent (Layer 2)</span>
            <p className="text-xs text-arc-text-2 mt-0.5">
              {INTENT_LABELS[job.normalization_intent ?? ''] ?? job.normalization_intent ?? '—'}
            </p>
          </div>
          <div>
            <span className="text-arc-text-3 text-xs">Output Intent (Layer 3)</span>
            <p className="text-xs text-arc-text-2 mt-0.5">
              {INTENT_LABELS[job.output_intent ?? ''] ?? job.output_intent ?? '—'}
            </p>
          </div>
          <Field label="Color Lane" value={(job as unknown as Record<string, unknown>).color_lane as string} />
          <Field label="Calibration LUT" value={(job as unknown as Record<string, unknown>).calibration_lut_version as string} />
        </div>
      </div>

      {/* ── Integrity & Attestation ────────────────────────────── */}
      <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
          Integrity &amp; Attestation
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <div>
            <span className="text-arc-text-3 text-xs">Input SHA-256</span>
            <p className="font-mono text-xs text-arc-text-2 mt-0.5">
              {shortHash(job.input_sha256)}
              {job.input_sha256 && <CopyButton text={job.input_sha256} />}
            </p>
          </div>
          <div>
            <span className="text-arc-text-3 text-xs">Job Spec Hash</span>
            <p className="font-mono text-xs text-arc-text-2 mt-0.5">
              {shortHash(job.job_spec_hash)}
              {job.job_spec_hash && <CopyButton text={job.job_spec_hash} />}
            </p>
          </div>
          <div>
            <span className="text-arc-text-3 text-xs">Merkle Root</span>
            <p className="font-mono text-xs text-arc-text-2 mt-0.5">
              {shortHash(job.merkle_root_sha256)}
              {job.merkle_root_sha256 && <CopyButton text={job.merkle_root_sha256} />}
            </p>
          </div>
          <div>
            <span className="text-arc-text-3 text-xs">PDF SHA-256</span>
            <p className="font-mono text-xs text-arc-text-2 mt-0.5">
              {shortHash(job.pdf_sha256)}
              {job.pdf_sha256 && <CopyButton text={job.pdf_sha256} />}
            </p>
          </div>
          <Field label="Manifest ID" value={job.manifest_id ? shortHash(job.manifest_id) : null} mono />
          <Field label="Attestation ID" value={job.attestation_id ? shortHash(job.attestation_id) : null} mono />
          <div>
            <span className="text-arc-text-3 text-xs">Anchor Status</span>
            <p className="mt-0.5">
              {job.attestation_id ? (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-green-500/10 text-green-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-green-400" />
                  Anchored
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/10 text-amber-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  Unanchored
                </span>
              )}
            </p>
          </div>
          <Field label="PDF Path" value={shortPath(job.pdf_path)} mono />
        </div>

        {/* Verify button + results */}
        {job.attestation_id && (
          <div className="mt-4 pt-4 border-t border-[var(--arc-border-1)]">
            <button
              onClick={handleVerifyAttestation}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--arc-gold-1)]/10 text-[var(--arc-gold-1)] hover:bg-[var(--arc-gold-1)]/20 transition-colors"
            >
              Verify Attestation
            </button>
            {verifyResult && (
              <div className={`mt-3 rounded-lg p-3 text-xs ${verifyResult.valid ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'}`}>
                <p className="font-medium">{verifyResult.valid ? '✓ Attestation valid' : '✗ Attestation invalid'}</p>
                {verifyResult.errors.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {verifyResult.errors.map((e, i) => <li key={i}>• {e}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Transport ──────────────────────────────────────────── */}
      <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
          Transport
        </h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <span className="text-arc-text-3 text-xs">Transport Profile</span>
            <p className="font-mono text-xs text-arc-text-2 mt-0.5">
              {job.transport_profile_id ? (
                <Link
                  href="/rip/transport"
                  className="text-[var(--arc-gold-1)] hover:underline"
                >
                  {shortHash(job.transport_profile_id)}
                </Link>
              ) : '—'}
            </p>
          </div>
          <Field label="CUPS Job ID" value={job.transport_job_id} mono />
          <Field label="Transport Plan Hash" value={(job as unknown as Record<string, unknown>).transport_plan_hash as string} mono />
          <div>
            <span className="text-arc-text-3 text-xs">LP Args</span>
            <p className="font-mono text-xs text-arc-text-2 mt-0.5 max-w-[200px] truncate">
              {(job as unknown as Record<string, unknown>).lp_args_json as string ?? '—'}
            </p>
          </div>
        </div>
      </div>

      {/* ── Pipeline Stage Progress ────────────────────────────── */}
      <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] p-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
          Pipeline Stages
        </h2>
        <div className="flex flex-wrap gap-2">
          {PIPELINE_STAGES.map((stage) => {
            const info = stageMap.get(stage);
            const icon = !info ? '—' : info.status === 'completed' ? '✓' : info.status === 'started' ? '●' : info.status === 'failed' ? '✗' : '○';
            const color = !info
              ? 'border-[var(--arc-border-1)] bg-arc-bg-3 text-arc-text-3'
              : info.status === 'completed'
              ? 'border-green-500/20 bg-green-500/10 text-green-400'
              : info.status === 'started'
              ? 'border-blue-500/20 bg-blue-500/10 text-blue-400'
              : info.status === 'failed'
              ? 'border-red-500/20 bg-red-500/10 text-red-400'
              : 'border-[var(--arc-border-1)] bg-arc-bg-3 text-arc-text-3';

            return (
              <div
                key={stage}
                className={`rounded-lg border px-3 py-2 text-center min-w-[90px] ${color}`}
              >
                <p className="text-sm font-medium">{icon}</p>
                <p className="text-[10px] mt-0.5">{stage.replace(/_/g, ' ')}</p>
                {info?.duration_ms != null && (
                  <p className="text-[9px] opacity-70 mt-0.5">{formatMs(info.duration_ms)}</p>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Events Table ───────────────────────────────────────── */}
      <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--arc-border-1)]">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
            Events ({events.length})
          </h2>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--arc-border-1)] bg-arc-bg-3/50">
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Stage</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Status</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Message</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Duration</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">SHA Before/After</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Time</th>
            </tr>
          </thead>
          <tbody>
            {events.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-xs text-arc-text-3">
                  No events recorded
                </td>
              </tr>
            ) : (
              events.map((e) => (
                <>
                  <tr
                    key={e.job_event_id}
                    className="border-b border-[var(--arc-border-1)] hover:bg-arc-bg-3/30 transition-colors cursor-pointer"
                    onClick={() => e.metadata_json && toggleMeta(e.job_event_id)}
                  >
                    <td className="px-4 py-2 text-xs text-arc-text-2">{e.stage}</td>
                    <td className="px-4 py-2"><StatusBadge status={e.status} /></td>
                    <td className="px-4 py-2 text-xs text-arc-text-2 max-w-[200px] truncate">{e.message ?? '—'}</td>
                    <td className="px-4 py-2 text-xs text-arc-text-2 tabular-nums">{formatMs(e.duration_ms)}</td>
                    <td className="px-4 py-2 font-mono text-[10px] text-arc-text-3">
                      {shortHash(e.sha256_before)} &rarr; {shortHash(e.sha256_after)}
                    </td>
                    <td className="px-4 py-2 text-xs text-arc-text-3">{formatIso(e.created_at)}</td>
                  </tr>
                  {e.metadata_json && expandedMeta.has(e.job_event_id) && (
                    <tr key={`${e.job_event_id}-meta`} className="border-b border-[var(--arc-border-1)]">
                      <td colSpan={6} className="px-4 py-3 bg-arc-bg-3/50">
                        <pre className="text-[10px] font-mono text-arc-text-2 whitespace-pre-wrap overflow-x-auto max-h-48">
                          {(() => {
                            try { return JSON.stringify(JSON.parse(e.metadata_json), null, 2); }
                            catch { return e.metadata_json; }
                          })()}
                        </pre>
                      </td>
                    </tr>
                  )}
                </>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* ── Artifacts Table ─────────────────────────────────────── */}
      <div className="rounded-xl border border-[var(--arc-border-1)] bg-[var(--arc-bg-2)] overflow-hidden">
        <div className="px-5 py-3 border-b border-[var(--arc-border-1)]">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">
            Artifacts ({artifacts.length})
          </h2>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[var(--arc-border-1)] bg-arc-bg-3/50">
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Type</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">File Path</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">SHA-256</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Size</th>
              <th className="text-left px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Created</th>
            </tr>
          </thead>
          <tbody>
            {artifacts.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-xs text-arc-text-3">
                  No artifacts recorded
                </td>
              </tr>
            ) : (
              artifacts.map((a) => (
                <tr
                  key={a.artifact_id}
                  className="border-b border-[var(--arc-border-1)] hover:bg-arc-bg-3/30 transition-colors"
                >
                  <td className="px-4 py-2">
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--arc-gold-1)]/10 text-[var(--arc-gold-1)]">
                      {a.artifact_type}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-arc-text-2 max-w-[250px] truncate">
                    {shortPath(a.file_path)}
                  </td>
                  <td className="px-4 py-2 font-mono text-[10px] text-arc-text-3">
                    {shortHash(a.sha256)}
                  </td>
                  <td className="px-4 py-2 text-xs text-arc-text-2 tabular-nums">
                    {a.size_bytes != null ? `${(a.size_bytes / 1024).toFixed(1)} KB` : '—'}
                  </td>
                  <td className="px-4 py-2 text-xs text-arc-text-3">{formatIso(a.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
