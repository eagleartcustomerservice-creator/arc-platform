'use client';

/**
 * EFOS Derivative Jobs List Dashboard
 *
 * Lists all derivative resize jobs with status, dimensions, kernel,
 * and progress. Supports filtering by status and navigation to job detail.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';

// ── Types ────────────────────────────────────────────────────────

interface DerivativeJobSummary {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  kernel: string | null;
  src_path: string | null;
  out_px_w: number | null;
  out_px_h: number | null;
  grid_w: number | null;
  grid_h: number | null;
  tiles_total: number;
  tiles_done: number;
  merkle_root_sha256: string | null;
  plan_hash: string;
  created_at: string;
  finalized_at: string | null;
}

const STATUS_OPTIONS = ['', 'queued', 'running', 'done', 'failed'] as const;
const TERMINAL_STATUSES = new Set(['done', 'failed']);

// ── Helpers ──────────────────────────────────────────────────────

function statusBadge(status: string) {
  const base = 'inline-block px-2 py-0.5 rounded text-xs font-semibold uppercase tracking-wide';
  switch (status) {
    case 'done':
      return <span className={`${base} bg-green-900/60 text-green-300 border border-green-700`}>Done</span>;
    case 'running':
      return <span className={`${base} bg-blue-900/60 text-blue-300 border border-blue-700 animate-pulse`}>Running</span>;
    case 'queued':
      return <span className={`${base} bg-yellow-900/60 text-yellow-300 border border-yellow-700`}>Queued</span>;
    case 'failed':
      return <span className={`${base} bg-red-900/60 text-red-300 border border-red-700`}>Failed</span>;
    default:
      return <span className={`${base} bg-arc-bg-2 text-arc-text-2 border border-arc-border-1`}>{status}</span>;
  }
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
}

function shortId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}…` : id;
}

function pct(done: number, total: number): string {
  if (!total) return '—';
  return `${Math.round((done / total) * 100)}%`;
}

// ── Main Component ───────────────────────────────────────────────

export default function DerivativesListDashboard() {
  const [jobs, setJobs] = useState<DerivativeJobSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? '';

  const fetchJobs = useCallback(async () => {
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}&limit=100` : '?limit=100';
      const res = await fetch(`${baseUrl}/v1/efos/derivatives/resize/jobs${qs}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      }
      const body = await res.json();
      setJobs(body.data ?? []);
      setError(null);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [baseUrl, statusFilter]);

  // Initial fetch + auto-refresh when active jobs exist
  useEffect(() => {
    setLoading(true);
    fetchJobs();
  }, [fetchJobs]);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);

    const hasActive = jobs.some((j) => !TERMINAL_STATUSES.has(j.status));
    if (!hasActive) return;

    timerRef.current = setInterval(fetchJobs, 2500);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [jobs, fetchJobs]);

  const hasActive = jobs.some((j) => !TERMINAL_STATUSES.has(j.status));

  return (
    <div className="space-y-6">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-arc-text-2 mr-1">Status:</label>
        {STATUS_OPTIONS.map((s) => (
          <button
            key={s || 'all'}
            onClick={() => setStatusFilter(s)}
            className={[
              'px-3 py-1 rounded-lg border text-sm font-medium transition-colors',
              statusFilter === s
                ? 'bg-arc-gold-dim border-arc-gold-dim text-arc-bg-1'
                : 'bg-arc-bg-2 border-arc-border-1 text-arc-text-2 hover:border-arc-gold-dim',
            ].join(' ')}
          >
            {s || 'All'}
          </button>
        ))}
        <button
          onClick={() => { setLoading(true); fetchJobs(); }}
          className="ml-auto px-3 py-1 rounded-lg border border-arc-border-1 text-sm text-arc-text-2 hover:border-arc-gold-dim transition-colors"
          disabled={loading}
        >
          {loading ? 'Loading…' : '↻ Refresh'}
        </button>
        {hasActive && (
          <span className="text-xs text-blue-400 animate-pulse">● Live — auto-refreshing</span>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-900/30 border border-red-700 rounded-xl p-4 text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Table */}
      {!loading && jobs.length === 0 && !error && (
        <div className="text-center py-16 text-arc-text-3">
          No derivative jobs found{statusFilter ? ` with status "${statusFilter}"` : ''}.
        </div>
      )}

      {jobs.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-arc-border-1">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="bg-arc-bg-2 border-b border-arc-border-1">
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-arc-text-3">Job ID</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-arc-text-3">Status</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-arc-text-3">Kernel</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-arc-text-3">Output</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-arc-text-3">Progress</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-arc-text-3">Created</th>
                <th className="text-left px-4 py-3 text-xs font-semibold uppercase tracking-wider text-arc-text-3">Finalized</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {jobs.map((job, i) => (
                <tr
                  key={job.id}
                  className={[
                    'border-b border-arc-border-1 transition-colors hover:bg-arc-bg-2/50',
                    i % 2 === 0 ? 'bg-arc-bg-1' : 'bg-arc-bg-2/30',
                  ].join(' ')}
                >
                  <td className="px-4 py-3 font-mono text-arc-text-1">
                    <span title={job.id}>{shortId(job.id)}</span>
                  </td>
                  <td className="px-4 py-3">{statusBadge(job.status)}</td>
                  <td className="px-4 py-3 font-mono text-arc-text-2">{job.kernel ?? '—'}</td>
                  <td className="px-4 py-3 font-mono text-arc-text-2">
                    {job.out_px_w && job.out_px_h
                      ? `${job.out_px_w}×${job.out_px_h}`
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-20 bg-arc-bg-1 rounded-full h-1.5 border border-arc-border-1">
                        <div
                          className="h-1.5 rounded-full bg-arc-gold-dim transition-all"
                          style={{ width: `${job.tiles_total ? Math.round((job.tiles_done / job.tiles_total) * 100) : 0}%` }}
                        />
                      </div>
                      <span className="text-xs text-arc-text-3 font-mono">
                        {pct(job.tiles_done, job.tiles_total)}
                        {' '}({job.tiles_done}/{job.tiles_total ?? '?'})
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-arc-text-3 text-xs">{fmtDate(job.created_at)}</td>
                  <td className="px-4 py-3 text-arc-text-3 text-xs">{fmtDate(job.finalized_at)}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/efos/derivatives/${job.id}`}
                      className="px-3 py-1 text-xs rounded-lg border border-arc-border-1 text-arc-text-2 hover:border-arc-gold-dim hover:text-arc-text-1 transition-colors"
                    >
                      View →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Footer stats */}
      {jobs.length > 0 && (
        <div className="text-xs text-arc-text-3 text-right">
          Showing {jobs.length} job{jobs.length !== 1 ? 's' : ''}
          {statusFilter ? ` with status "${statusFilter}"` : ''}
        </div>
      )}
    </div>
  );
}
