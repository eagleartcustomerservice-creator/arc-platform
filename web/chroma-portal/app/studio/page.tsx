'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import type { CmsSession, CmsSessionStatus } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STATUS_TABS: { label: string; value: CmsSessionStatus | 'all' }[] = [
  { label: 'All', value: 'all' },
  { label: 'Draft', value: 'draft' },
  { label: 'Rendering', value: 'rendering' },
  { label: 'Ready', value: 'ready' },
  { label: 'Exported', value: 'exported' },
  { label: 'Failed', value: 'failed' },
];

function StatusBadge({ status }: { status: string }) {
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

export default function StudioSessionsPage() {
  const [activeTab, setActiveTab] = useState<CmsSessionStatus | 'all'>('all');

  const { data, isLoading } = useApi(
    () =>
      api.cms.listSessions(
        activeTab === 'all' ? { limit: 50 } : { status: activeTab, limit: 50 },
      ),
    [activeTab],
  );

  const sessions: CmsSession[] = data?.items ?? [];

  return (
    <div className="px-[var(--arc-page-x)] py-[var(--arc-section-gap)] lg:px-[var(--arc-page-x-lg)]">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">
            Studio Sessions
          </h1>
          <p className="text-sm text-arc-text-3 mt-1">
            Chroma Master Studio editing sessions
          </p>
        </div>
        <Link
          href="/capture/new"
          className="rounded-[var(--arc-radius-button)] bg-arc-gold-1 px-4 py-2 text-sm font-semibold text-arc-black hover:bg-arc-gold-2 transition-colors"
        >
          New Capture
        </Link>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 mb-4 border-b border-arc-border-1 pb-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setActiveTab(tab.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded-t transition-colors ${
              activeTab === tab.value
                ? 'text-arc-gold-1 border-b-2 border-arc-gold-1'
                : 'text-arc-text-3 hover:text-arc-text-2'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sessions table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-arc-border-2 border-t-arc-gold-1" />
        </div>
      ) : sessions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-arc-text-3">
          <p className="text-sm">No studio sessions found</p>
          <Link href="/capture/new" className="mt-2 text-xs text-arc-gold-1 hover:underline">
            Create a new capture to get started
          </Link>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-border-1 text-left">
                <th className="pb-2 pr-4 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Session</th>
                <th className="pb-2 pr-4 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Status</th>
                <th className="pb-2 pr-4 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Created</th>
                <th className="pb-2 text-[11px] font-semibold uppercase tracking-wider text-arc-text-3">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {sessions.map((s) => (
                <tr key={s.session_id} className="hover:bg-arc-bg-2 transition-colors">
                  <td className="py-3 pr-4">
                    <Link href={`/studio/${s.session_id}`} className="font-mono text-xs text-arc-gold-1 hover:underline">
                      {s.session_id.slice(0, 12)}...
                    </Link>
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="py-3 pr-4 text-xs text-arc-text-3">
                    {new Date(s.created_at).toLocaleDateString()}
                  </td>
                  <td className="py-3 text-xs text-arc-text-3">
                    {new Date(s.updated_at).toLocaleDateString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
