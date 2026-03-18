'use client';

import { useMemo } from 'react';
import { JobCard } from './JobCard';
import type { ProductionJob, ProductionJobTransition } from '../../hooks/useProductionJobs';

// ── Column definitions ──────────────────────────────────────────
const COLUMNS = [
  { key: 'queued', label: 'Queued', states: ['queued'] },
  {
    key: 'printing',
    label: 'Printing',
    states: ['printing', 'claimed', 'decoding', 'geometry', 'color', 'rasterizing', 'spooling'],
  },
  { key: 'transfer', label: 'Transfer Print', states: ['transfer_printing'] },
  { key: 'press', label: 'Heat Press', states: ['heat_press'] },
  { key: 'cooling', label: 'Cooling', states: ['cooling'] },
  { key: 'qc', label: 'QC / Inspection', states: ['inspection', 'QC'] },
  { key: 'auth', label: 'Authentication', states: ['authentication'] },
  { key: 'complete', label: 'Complete', states: ['completed', 'CLOSED'] },
  { key: 'failed', label: 'Failed', states: ['failed', 'FAILED', 'CANCELED'] },
];

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const MAX_COMPLETE = 50;

// ── Props ────────────────────────────────────────────────────────
interface PipelineViewProps {
  jobs: ProductionJob[];
  transitions: Map<string, ProductionJobTransition>;
  onJobClick: (jobId: string) => void;
}

// ── Helpers ─────────────────────────────────────────────────────
function getEffectiveState(job: ProductionJob): string {
  return job.production_state ?? job.status;
}

// ── Component ───────────────────────────────────────────────────
export function PipelineView({ jobs, transitions, onJobClick }: PipelineViewProps) {
  const columnJobs = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, ProductionJob[]>();

    for (const col of COLUMNS) {
      map.set(col.key, []);
    }

    for (const job of jobs) {
      const state = getEffectiveState(job);
      for (const col of COLUMNS) {
        if (col.states.includes(state)) {
          map.get(col.key)!.push(job);
          break;
        }
      }
    }

    // Complete column: only last 24h, cap at 50
    const completeJobs = map.get('complete') ?? [];
    const filtered = completeJobs
      .filter((j) => {
        const ts = j.updated_at ? new Date(j.updated_at).getTime() : 0;
        return now - ts < TWENTY_FOUR_HOURS_MS;
      })
      .slice(0, MAX_COMPLETE);
    map.set('complete', filtered);

    return map;
  }, [jobs]);

  return (
    <div className="flex gap-3 overflow-x-auto h-full">
      {COLUMNS.map((col) => {
        const colJobs = columnJobs.get(col.key) ?? [];
        return (
          <div key={col.key} className="min-w-[200px] flex-1 flex flex-col">
            {/* Column header */}
            <div className="flex items-center gap-2 px-1 pb-2">
              <span className="text-xs font-medium text-arc-text-2">{col.label}</span>
              <span className="rounded-full bg-arc-bg-3 text-arc-text-3 text-[10px] px-1.5">
                {colJobs.length}
              </span>
            </div>

            {/* Column body */}
            <div className="flex-1 overflow-y-auto space-y-2 rounded-lg bg-arc-bg-2/50 p-2">
              {colJobs.length === 0 ? (
                <p className="text-xs text-arc-text-3 text-center py-8 italic">No jobs</p>
              ) : (
                colJobs.map((job) => (
                  <JobCard
                    key={job.job_id}
                    job={{
                      job_id: job.job_id,
                      title: job.title,
                      technology: job.technology,
                      status: getEffectiveState(job),
                      product_type: (job as any).product_type ?? null,
                      printer: (job as any).printer ?? null,
                      state_changed_at: (job as any).state_changed_at ?? job.updated_at,
                    }}
                    isTransitioning={transitions.has(job.job_id)}
                    onClick={() => onJobClick(job.job_id)}
                  />
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
