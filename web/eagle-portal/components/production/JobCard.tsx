'use client';

import { useState, useEffect } from 'react';

// ── Technology badge styles ──────────────────────────────────────
const TECH_BADGE: Record<string, string> = {
  aqueous: 'bg-blue-500/10 text-blue-400',
  solvent: 'bg-emerald-500/10 text-emerald-400',
  sublimation: 'bg-[#f77f00]/10 text-[#f77f00]',
};

// ── Props ────────────────────────────────────────────────────────
export interface JobCardJob {
  job_id: string;
  title: string | null;
  technology: string;
  status: string;
  product_type?: string | null;
  printer?: string | null;
  state_changed_at?: string | null;
}

interface JobCardProps {
  job: JobCardJob;
  isTransitioning: boolean;
  onClick: () => void;
}

// ── Helper: compute elapsed string ──────────────────────────────
function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

// ── Component ───────────────────────────────────────────────────
export function JobCard({ job, isTransitioning, onClick }: JobCardProps) {
  const [elapsed, setElapsed] = useState('');

  useEffect(() => {
    if (!job.state_changed_at) {
      setElapsed('--');
      return;
    }

    const origin = new Date(job.state_changed_at).getTime();

    function tick() {
      setElapsed(formatElapsed(Date.now() - origin));
    }

    tick();
    const iv = setInterval(tick, 1000);
    return () => clearInterval(iv);
  }, [job.state_changed_at]);

  const badgeStyle = TECH_BADGE[job.technology] ?? 'bg-arc-bg-3 text-arc-text-2';
  const truncTitle = job.title
    ? job.title.length > 24
      ? job.title.slice(0, 24) + '\u2026'
      : job.title
    : 'Untitled';

  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'w-full text-left rounded-lg border border-arc-border-1 bg-arc-bg-1 p-3',
        'cursor-pointer hover:border-arc-gold-border transition-all',
        isTransitioning ? 'ring-2 ring-[#f77f00] animate-pulse' : '',
      ].join(' ')}
    >
      {/* Row 1: ID + title */}
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-[11px] text-arc-text-3 shrink-0">
          {job.job_id.slice(0, 8)}
        </span>
        <span className="text-sm text-arc-text-1 truncate">{truncTitle}</span>
      </div>

      {/* Row 2: technology badge */}
      <div className="mt-1.5 flex items-center gap-2">
        <span
          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${badgeStyle}`}
        >
          {job.technology}
        </span>
      </div>

      {/* Row 3: product type */}
      {job.product_type && (
        <div className="mt-1 text-[10px] text-arc-text-3">{job.product_type}</div>
      )}

      {/* Row 4: timer + printer */}
      <div className="mt-1.5 flex items-center justify-between text-[10px] text-arc-text-3">
        <span className="font-mono">{elapsed}</span>
        {job.printer && <span>{job.printer}</span>}
      </div>
    </button>
  );
}
