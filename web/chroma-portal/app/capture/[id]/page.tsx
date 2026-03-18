'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import type { CaptureSession } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Helpers ────────────────────────────────────────────────── */

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    in_progress: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    pending_qc: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    approved: 'bg-arc-success-dim text-arc-success border-arc-success/25',
    rejected: 'bg-arc-danger-dim text-arc-danger border-arc-danger/25',
    scheduled: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
  };
  const label = status?.replace(/_/g, ' ') || 'Unknown';
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-semibold px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] border uppercase tracking-wide ${map[status] ?? 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1'}`}>
      {label}
    </span>
  );
}

function SessionTypeBadge({ sessionType }: { sessionType: string }) {
  const map: Record<string, string> = {
    museum_grade: 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border',
    standard: 'bg-arc-bg-3 text-arc-text-2 border-arc-border-1',
    quick: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
  };
  const label = sessionType?.replace(/_/g, ' ') || 'Standard';
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[sessionType] ?? map.standard}`}>
      {label}
    </span>
  );
}

function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-4 py-3 border-b border-arc-border-1 last:border-b-0">
      <dt className="w-44 shrink-0 text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider pt-0.5">
        {label}
      </dt>
      <dd className="text-sm text-arc-text-1 min-w-0">{value}</dd>
    </div>
  );
}

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center h-64">
      <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
        <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/* ── QC Actions Panel ───────────────────────────────────────── */

function QcActionsPanel({
  session,
  onApproved,
}: {
  session: CaptureSession;
  onApproved: (updated: CaptureSession) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const canQc = session.status === 'pending_qc';
  const canApprove = session.status === 'pending_qc';

  async function handleApprove() {
    setBusy(true);
    setMessage(null);
    try {
      const updated = await api.capture.approve(session.session_id);
      setMessage({ type: 'success', text: 'Session approved successfully.' });
      onApproved(updated);
    } catch (err: unknown) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to approve session.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleQcPass() {
    setBusy(true);
    setMessage(null);
    try {
      const updated = await api.capture.qc(session.session_id, { result: 'pass' });
      setMessage({ type: 'success', text: 'QC passed.' });
      onApproved(updated);
    } catch (err: unknown) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Failed to submit QC result.' });
    } finally {
      setBusy(false);
    }
  }

  if (!canQc && !canApprove) return null;

  return (
    <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
      <div className="px-5 py-4 border-b border-arc-border-1">
        <h2 className="text-sm font-semibold text-arc-text-1">Quality Control Actions</h2>
      </div>
      <div className="p-5 flex flex-col sm:flex-row gap-3 items-start">
        {canQc && (
          <button
            onClick={handleQcPass}
            disabled={busy}
            className="px-4 py-2 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm font-medium text-arc-text-1 hover:border-arc-gold-border hover:text-arc-gold-1 disabled:opacity-40 transition-colors"
          >
            {busy ? 'Processing...' : 'Pass QC'}
          </button>
        )}
        {canApprove && (
          <button
            onClick={handleApprove}
            disabled={busy}
            className="px-4 py-2 bg-arc-gold-1 text-arc-black rounded-[var(--arc-radius-button)] text-sm font-semibold hover:bg-arc-gold-2 disabled:opacity-40 transition-colors shadow-gold-glow"
          >
            {busy ? 'Approving...' : 'Approve Session'}
          </button>
        )}
        {message && (
          <p className={`text-sm mt-1 sm:mt-0 sm:self-center ${message.type === 'success' ? 'text-arc-success' : 'text-arc-danger'}`}>
            {message.text}
          </p>
        )}
      </div>
    </section>
  );
}

/* ── Page ──────────────────────────────────────────────────── */

export default function CaptureSessionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);

  const { data, isLoading, error } = useApi<CaptureSession>(
    () => api.capture.get(id),
    [id],
  );

  const [overrideSession, setOverrideSession] = useState<CaptureSession | null>(null);
  const currentSession = overrideSession ?? data ?? null;

  function handleApproved(updated: CaptureSession) {
    setOverrideSession(updated);
  }

  if (isLoading) return <LoadingSpinner />;

  if (error) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <p className="text-sm text-arc-danger mb-4">{error}</p>
        <Link href="/capture" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          ← Back to Capture Sessions
        </Link>
      </div>
    );
  }

  if (!currentSession) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <p className="text-sm text-arc-text-3 mb-4">Capture session not found.</p>
        <Link href="/capture" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          ← Back to Capture Sessions
        </Link>
      </div>
    );
  }

  const duration =
    currentSession.completed_at && currentSession.started_at
      ? Math.round(
          (new Date(currentSession.completed_at).getTime() - new Date(currentSession.started_at).getTime()) / 60000,
        )
      : null;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3">
        <Link href="/capture" className="hover:text-arc-text-1 transition-colors">Capture Sessions</Link>
        <span>/</span>
        <span className="text-arc-text-2 truncate max-w-xs">
          {currentSession.master_title || currentSession.artwork_title || currentSession.session_id}
        </span>
      </nav>

      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display truncate">
            {currentSession.master_title || currentSession.artwork_title || 'Untitled Session'}
          </h1>
          {currentSession.artist_name && (
            <p className="mt-1 text-sm text-arc-text-3">by {currentSession.artist_name}</p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Link
            href={`/studio/new?asset_id=${currentSession.master_id}`}
            className="rounded-[var(--arc-radius-button)] bg-arc-gold-1 px-3 py-1.5 text-xs font-semibold text-arc-black hover:bg-arc-gold-2 transition-colors"
          >
            Open in Studio
          </Link>
          <SessionTypeBadge sessionType={currentSession.session_type} />
          <StatusBadge status={currentSession.status} />
        </div>
      </header>

      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Files Captured</p>
          <p className="text-2xl font-bold font-display tabular-nums text-arc-text-1">
            {currentSession.file_count ?? currentSession.media_count ?? '—'}
          </p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Session Type</p>
          <p className="text-sm font-semibold text-arc-text-1 mt-1">
            {currentSession.session_type?.replace(/_/g, ' ') || '—'}
          </p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Duration</p>
          <p className="text-2xl font-bold font-display tabular-nums text-arc-text-1">
            {duration !== null ? `${duration}m` : '—'}
          </p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Status</p>
          <p className="text-sm font-semibold text-arc-text-1 mt-1">
            {currentSession.status?.replace(/_/g, ' ') || '—'}
          </p>
        </div>
      </div>

      {/* Details panel */}
      <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-arc-border-1">
          <h2 className="text-sm font-semibold text-arc-text-1">Session Details</h2>
        </div>
        <dl className="px-5 py-2">
          <DetailRow label="Session ID" value={<span className="font-mono text-xs text-arc-text-3">{currentSession.session_id}</span>} />
          <DetailRow label="Master ID" value={
            <Link href={`/masters/${currentSession.master_id}`} className="font-mono text-xs text-arc-gold-1 hover:text-arc-gold-2 transition-colors">
              {currentSession.master_id}
            </Link>
          } />
          <DetailRow label="Photographer" value={
            <span className="font-mono text-xs text-arc-text-3">{currentSession.photographer_person_id || '—'}</span>
          } />
          <DetailRow label="Lab / Facility" value={currentSession.lab_name || currentSession.facility || '—'} />
          <DetailRow label="Scheduled" value={
            currentSession.scheduled_at
              ? new Date(currentSession.scheduled_at).toLocaleString()
              : '—'
          } />
          <DetailRow label="Started" value={
            currentSession.started_at
              ? new Date(currentSession.started_at).toLocaleString()
              : '—'
          } />
          <DetailRow label="Completed" value={
            currentSession.completed_at
              ? new Date(currentSession.completed_at).toLocaleString()
              : <span className="text-arc-text-3">In progress</span>
          } />
          <DetailRow label="Created" value={
            currentSession.created_at
              ? new Date(currentSession.created_at).toLocaleString()
              : '—'
          } />
        </dl>
      </section>

      {/* QC Actions (only shown when session is in pending_qc state) */}
      <QcActionsPanel session={currentSession} onApproved={handleApproved} />
    </div>
  );
}
