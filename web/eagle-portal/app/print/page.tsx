'use client';

import { useState, useCallback, useMemo } from 'react';
import { configureApi } from '@arc/shared/lib/api-client';
import { PipelineView } from '../../components/production/PipelineView';
import { JobDrawer } from '../../components/production/JobDrawer';
import { useProductionJobs } from '../../hooks/useProductionJobs';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

// ── Technology filter pills ──────────────────────────────────────
const TECH_OPTIONS = ['aqueous', 'solvent', 'sublimation'] as const;

const TECH_PILL_ACTIVE: Record<string, string> = {
  aqueous: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
  solvent: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  sublimation: 'bg-[#f77f00]/10 text-[#f77f00] border-[#f77f00]/30',
};

// ── Page ─────────────────────────────────────────────────────────
export default function PrintPage() {
  const {
    jobs,
    summary,
    isLoading,
    lastUpdated,
    refresh,
    transitions,
    technologyFilter,
    setTechnologyFilter,
    searchQuery,
    setSearchQuery,
  } = useProductionJobs();

  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);

  // ── Technology filter toggle ──────────────────────────────────
  const toggleTech = useCallback(
    (tech: string) => {
      if (tech === 'all') {
        setTechnologyFilter([]);
        return;
      }
      const next = technologyFilter.includes(tech)
        ? technologyFilter.filter((t) => t !== tech)
        : [...technologyFilter, tech];
      setTechnologyFilter(next);
    },
    [technologyFilter, setTechnologyFilter],
  );

  // ── Status summary line ───────────────────────────────────────
  const statusLine = useMemo(() => {
    const parts: string[] = [];
    if (summary.queued) parts.push(`${summary.queued} queued`);

    const printingCount =
      (summary.printing ?? 0) +
      (summary.transfer_printing ?? 0) +
      (summary.claimed ?? 0) +
      (summary.decoding ?? 0) +
      (summary.geometry ?? 0) +
      (summary.color ?? 0) +
      (summary.rasterizing ?? 0) +
      (summary.spooling ?? 0);
    if (printingCount) parts.push(`${printingCount} printing`);

    if (summary.heat_press) parts.push(`${summary.heat_press} pressing`);

    const completeCount = (summary.completed ?? 0) + (summary.CLOSED ?? 0);
    if (completeCount) parts.push(`${completeCount} complete today`);

    return parts.join(' \u00b7 ');
  }, [summary]);

  // ── "Updated Xs ago" ──────────────────────────────────────────
  const updatedLabel = useMemo(() => {
    if (!lastUpdated) return '';
    const sec = Math.max(0, Math.round((Date.now() - lastUpdated.getTime()) / 1000));
    return `Updated ${sec}s ago`;
  }, [lastUpdated]);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* ── Header ──────────────────────────────────── */}
      <div className="px-6 pt-6 pb-4 space-y-4 shrink-0">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1">Production Monitor</h1>
          <p className="text-xs text-arc-text-3 mt-0.5">
            Unified pipeline view — aqueous, solvent &amp; sublimation
          </p>
        </div>

        {/* ── Top bar ───────────────────────────────── */}
        <div className="flex items-center gap-3 flex-wrap">
          {/* Tech filter pills */}
          <button
            type="button"
            onClick={() => toggleTech('all')}
            className={[
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              technologyFilter.length === 0
                ? 'bg-[#f77f00]/10 text-[#f77f00] border-[#f77f00]/30'
                : 'bg-arc-bg-2 text-arc-text-3 border-arc-border-1 hover:border-arc-gold-border',
            ].join(' ')}
          >
            All
          </button>
          {TECH_OPTIONS.map((tech) => {
            const active = technologyFilter.includes(tech);
            return (
              <button
                key={tech}
                type="button"
                onClick={() => toggleTech(tech)}
                className={[
                  'rounded-full border px-3 py-1 text-xs font-medium capitalize transition-colors',
                  active
                    ? TECH_PILL_ACTIVE[tech]
                    : 'bg-arc-bg-2 text-arc-text-3 border-arc-border-1 hover:border-arc-gold-border',
                ].join(' ')}
              >
                {tech}
              </button>
            );
          })}

          {/* Divider */}
          <div className="w-px h-5 bg-arc-border-1 mx-1" />

          {/* Status summary */}
          {statusLine && (
            <span className="text-xs text-arc-text-3">{statusLine}</span>
          )}

          {/* Spacer */}
          <div className="flex-1" />

          {/* Search */}
          <input
            type="text"
            placeholder="Search jobs..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="rounded-lg border border-arc-border-1 bg-arc-bg-2 px-3 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 w-48 focus:outline-none focus:border-arc-gold-border"
          />

          {/* Updated label + refresh */}
          <span className="text-[10px] text-arc-text-3 whitespace-nowrap">{updatedLabel}</span>
          <button
            type="button"
            onClick={refresh}
            disabled={isLoading}
            className="rounded-lg border border-arc-border-1 bg-arc-bg-2 px-2.5 py-1.5 text-xs text-arc-text-2 hover:border-arc-gold-border transition-colors disabled:opacity-40"
          >
            {isLoading ? (
              <span className="inline-block w-3 h-3 border border-arc-border-1 border-t-[#f77f00] rounded-full animate-spin" />
            ) : (
              '\u21BB'
            )}
          </button>
        </div>
      </div>

      {/* ── Pipeline view ───────────────────────────── */}
      <div className="flex-1 min-h-0 px-6 pb-6">
        <PipelineView
          jobs={jobs}
          transitions={transitions}
          onJobClick={(id) => setSelectedJobId(id)}
        />
      </div>

      {/* ── Job drawer ──────────────────────────────── */}
      {selectedJobId && (
        <JobDrawer
          jobId={selectedJobId}
          onClose={() => setSelectedJobId(null)}
          onAction={() => {
            setSelectedJobId(null);
            refresh();
          }}
        />
      )}
    </div>
  );
}
