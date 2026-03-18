'use client';

import { useArchive } from '../../hooks/useArchive';
import type { ArchivedAsset, PrintJob } from '../../lib/archiveTypes';

export default function ArchivePage() {
  const { assets, totalAssets, printJobs, stats, isLoading, error } = useArchive();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">EFOS Archive</h1>
        <p className="text-sm text-arc-text-3 mt-1">Archived assets, print jobs, and blockchain attestations.</p>
      </div>

      {error && <div className="px-4 py-3 text-sm text-arc-danger bg-arc-danger-dim rounded-[var(--arc-radius-card)]">{error}</div>}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: 'Archived Assets', value: stats.archived_assets },
            { label: 'Print Jobs', value: stats.total_print_jobs },
            { label: 'Completed', value: stats.completed_print_jobs },
            { label: 'Manifests', value: stats.total_manifests },
            { label: 'Attestations', value: stats.blockchain_attestations },
          ].map((item) => (
            <div key={item.label} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 text-center">
              <p className="text-lg font-bold text-arc-text-1">{item.value}</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wide mt-0.5">{item.label}</p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Archived assets */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-arc-text-1">Archived Assets</h2>
            {totalAssets > 0 && (
              <span className="text-[0.625rem] text-arc-text-3">{totalAssets} total</span>
            )}
          </div>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-14 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
              ))}
            </div>
          ) : assets.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-arc-text-3">No archived assets.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {assets.map((a: ArchivedAsset) => (
                <a
                  key={a.master_id}
                  href={`/asset/${a.master_id}`}
                  className="flex items-center gap-3 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3 hover:border-arc-gold-border transition-colors"
                >
                  <div className="w-8 h-8 rounded bg-arc-bg-3 flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
                    </svg>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-arc-text-1 truncate">{a.title}</p>
                    <p className="text-[0.625rem] text-arc-text-3">
                      {a.creator_name ?? 'Unknown'} &middot; {a.state} &middot; {a.lifecycle_phase.replace(/_/g, ' ')}
                    </p>
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Print jobs */}
        <div>
          <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Recent Print Jobs</h2>
          {printJobs.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-arc-text-3">No print jobs recorded.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {printJobs.map((job: PrintJob) => (
                <div key={job.job_id} className="flex items-center justify-between rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-arc-text-1 truncate">{job.asset_title ?? `Job ${job.job_id.slice(0, 8)}`}</p>
                    <p className="text-[0.625rem] text-arc-text-3">{new Date(job.created_at).toLocaleDateString()}</p>
                  </div>
                  <span className={[
                    'inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold rounded-full',
                    job.status === 'completed' ? 'bg-arc-success-dim text-arc-success'
                    : job.status === 'failed' ? 'bg-arc-danger-dim text-arc-danger'
                    : 'bg-amber-500/10 text-amber-400',
                  ].join(' ')}>
                    {job.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
