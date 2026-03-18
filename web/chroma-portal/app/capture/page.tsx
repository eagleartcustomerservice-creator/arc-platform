'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import type { CmsSession, CmsSessionStatus } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

type ViewMode = 'capture' | 'studio';

const CAPTURE_STATUS_TABS = ['All', 'Scheduled', 'Pending QC', 'In Progress', 'Complete', 'Failed'] as const;

const STUDIO_STATUS_TABS: { label: string; value: CmsSessionStatus | 'all' }[] = [
  { label: 'All', value: 'all' },
  { label: 'Draft', value: 'draft' },
  { label: 'Rendering', value: 'rendering' },
  { label: 'Ready', value: 'ready' },
  { label: 'Exported', value: 'exported' },
  { label: 'Failed', value: 'failed' },
];

function normalizeStatus(status: string | undefined): string {
  return (status || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '_');
}

function statusMatchesFilter(status: string | undefined, filter: string): boolean {
  const normalizedStatus = normalizeStatus(status);
  const normalizedFilter = normalizeStatus(filter);

  if (normalizedFilter === 'in_progress') {
    return normalizedStatus === 'in_progress' || normalizedStatus === 'capturing';
  }

  if (normalizedFilter === 'pending_qc') {
    return normalizedStatus === 'pending_qc' || normalizedStatus === 'qc';
  }

  if (normalizedFilter === 'complete') {
    return (
      normalizedStatus === 'complete' ||
      normalizedStatus === 'completed' ||
      normalizedStatus === 'approved'
    );
  }

  return normalizedStatus === normalizedFilter;
}

function CaptureStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    scheduled: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    'in progress': 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    in_progress: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    pending_qc: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    qc: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    complete: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    completed: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    approved: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    failed: 'text-arc-danger bg-arc-danger-dim border-arc-danger/25',
    rejected: 'text-arc-danger bg-arc-danger-dim border-arc-danger/25',
    pending: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.pending}`}>
      {status || 'Pending'}
    </span>
  );
}

function StudioStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    draft: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
    rendering: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    ready: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    exporting: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    exported: 'bg-arc-success-dim text-arc-success border-arc-success/25',
    failed: 'bg-arc-danger-dim text-arc-danger border-arc-danger/25',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-semibold px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] border uppercase tracking-wide ${map[status] ?? map.draft}`}>
      {status?.replace(/_/g, ' ') || 'Unknown'}
    </span>
  );
}

export default function CapturePage() {
  const [view, setView] = useState<ViewMode>('capture');
  const [captureStatusFilter, setCaptureStatusFilter] = useState('All');
  const [studioStatusFilter, setStudioStatusFilter] = useState<CmsSessionStatus | 'all'>('all');

  const { data: captureData, isLoading: captureLoading, error: captureError } = useApi(
    () => api.capture.list(),
    [],
  );

  const { data: studioData, isLoading: studioLoading } = useApi(
    () =>
      api.cms.listSessions(
        studioStatusFilter === 'all' ? { limit: 50 } : { status: studioStatusFilter, limit: 50 },
      ),
    [studioStatusFilter],
  );

  const captureSessions = captureData ?? [];
  const studioSessions: CmsSession[] = studioData?.items ?? [];

  const filteredCapture = captureStatusFilter === 'All'
    ? captureSessions
    : captureSessions.filter((s) => statusMatchesFilter(s.status, captureStatusFilter));

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">Sessions</h1>
          <p className="mt-1 text-sm text-arc-text-3">
            {view === 'capture'
              ? 'High-resolution artwork scanning and digital capture records'
              : 'Chroma Master Studio editing sessions'}
          </p>
        </div>
        <Link
          href="/capture/new"
          className="inline-flex items-center gap-2 px-4 py-2 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 shadow-gold-glow transition-all arc-glint"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          New Session
        </Link>
      </header>

      {/* View Toggle */}
      <div className="flex gap-1 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] p-1 w-fit">
        <button
          onClick={() => setView('capture')}
          className={`px-4 py-1.5 text-sm font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] ${
            view === 'capture'
              ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
              : 'text-arc-text-3 hover:text-arc-text-2 border border-transparent'
          }`}
        >
          Capture
        </button>
        <button
          onClick={() => setView('studio')}
          className={`px-4 py-1.5 text-sm font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] ${
            view === 'studio'
              ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
              : 'text-arc-text-3 hover:text-arc-text-2 border border-transparent'
          }`}
        >
          Studio
        </button>
      </div>

      {/* ========== CAPTURE VIEW ========== */}
      {view === 'capture' && (
        <>
          {/* KPI row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: 'Total Sessions', value: captureSessions.length, color: 'text-arc-text-1' },
              { label: 'Scheduled', value: captureSessions.filter((s) => (s.status || '').toLowerCase() === 'scheduled').length, color: 'text-arc-info' },
              { label: 'In Progress', value: captureSessions.filter((s) => statusMatchesFilter(s.status, 'in_progress')).length, color: 'text-arc-warning' },
              { label: 'Complete', value: captureSessions.filter((s) => statusMatchesFilter(s.status, 'complete')).length, color: 'text-arc-success' },
            ].map((stat) => (
              <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
                <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
                <p className={`text-xl font-display font-bold tabular-nums ${stat.color}`}>{stat.value}</p>
              </div>
            ))}
          </div>

          {/* Status Tabs */}
          <div className="flex gap-1 overflow-x-auto pb-1">
            {CAPTURE_STATUS_TABS.map((tab) => (
              <button
                key={tab}
                onClick={() => setCaptureStatusFilter(tab)}
                className={`px-3 py-2 text-xs font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] whitespace-nowrap ${
                  captureStatusFilter === tab
                    ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                    : 'text-arc-text-2 hover:bg-arc-bg-3 border border-transparent'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {/* Loading */}
          {captureLoading && (
            <div className="flex items-center justify-center h-48">
              <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
                <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </div>
          )}

          {captureError && (
            <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">{captureError}</div>
          )}

          {/* Capture Sessions Table */}
          {!captureLoading && !captureError && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-arc-border-1 bg-arc-bg-1">
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Artwork</span>
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Artist</span>
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Status</span>
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Lab</span>
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Scheduled</span>
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Files</span>
              </div>

              {filteredCapture.length > 0 ? (
                <div className="divide-y divide-arc-border-1">
                  {filteredCapture.map((session) => (
                    <Link key={session.session_id} href={`/capture/${session.session_id}`} className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-2 sm:gap-4 px-5 py-3 hover:bg-arc-bg-3/40 transition-colors cursor-pointer">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-[var(--arc-radius-small)] bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center shrink-0">
                          <svg className="w-4 h-4 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6.827 6.175A2.31 2.31 0 015.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 00-1.134-.175 2.31 2.31 0 01-1.64-1.055l-.822-1.316a2.192 2.192 0 00-1.736-1.039 48.774 48.774 0 00-5.232 0 2.192 2.192 0 00-1.736 1.039l-.821 1.316z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16.5 12.75a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zM18.75 10.5h.008v.008h-.008V10.5z" />
                          </svg>
                        </div>
                        <span className="text-sm font-medium text-arc-text-1 truncate">{session.master_title || session.artwork_title || 'Untitled'}</span>
                      </div>
                      <span className="text-sm text-arc-text-2 truncate">{session.artist_name || '—'}</span>
                      <div><CaptureStatusBadge status={session.status} /></div>
                      <span className="text-sm text-arc-text-2 truncate">{session.lab_name || session.facility || '—'}</span>
                      <span className="text-xs text-arc-text-3">{session.scheduled_at || session.created_at ? new Date(session.scheduled_at || session.created_at).toLocaleDateString() : '—'}</span>
                      <span className="text-sm text-arc-text-2 font-mono tabular-nums">{session.file_count ?? session.media_count ?? '—'}</span>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="px-5 py-16 text-center">
                  <p className="text-sm text-arc-text-3">No capture sessions found.</p>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ========== STUDIO VIEW ========== */}
      {view === 'studio' && (
        <>
          {/* Status tabs */}
          <div className="flex gap-1 overflow-x-auto pb-1">
            {STUDIO_STATUS_TABS.map((tab) => (
              <button
                key={tab.value}
                onClick={() => setStudioStatusFilter(tab.value)}
                className={`px-3 py-2 text-xs font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] whitespace-nowrap ${
                  studioStatusFilter === tab.value
                    ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                    : 'text-arc-text-2 hover:bg-arc-bg-3 border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Studio Sessions Table */}
          {studioLoading ? (
            <div className="flex items-center justify-center h-48">
              <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
                <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </div>
          ) : studioSessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-arc-text-3">
              <p className="text-sm">No studio sessions found</p>
              <Link href="/capture/new" className="mt-2 text-xs text-arc-gold-1 hover:underline">
                Create a new capture to get started
              </Link>
            </div>
          ) : (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
              <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr] gap-4 px-5 py-3 border-b border-arc-border-1 bg-arc-bg-1">
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Session</span>
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Status</span>
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Created</span>
                <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Updated</span>
              </div>
              <div className="divide-y divide-arc-border-1">
                {studioSessions.map((s) => (
                  <Link key={s.session_id} href={`/studio/${s.session_id}`} className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr] gap-2 sm:gap-4 px-5 py-3 hover:bg-arc-bg-3/40 transition-colors cursor-pointer">
                    <span className="font-mono text-xs text-arc-gold-1">
                      {s.session_id.slice(0, 12)}...
                    </span>
                    <div><StudioStatusBadge status={s.status} /></div>
                    <span className="text-xs text-arc-text-3">
                      {new Date(s.created_at).toLocaleDateString()}
                    </span>
                    <span className="text-xs text-arc-text-3">
                      {new Date(s.updated_at).toLocaleDateString()}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
