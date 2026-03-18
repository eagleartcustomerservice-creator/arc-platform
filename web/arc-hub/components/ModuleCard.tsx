'use client';

import type { ModuleStatus } from '../hooks/useModuleStats';

const STATUS_COLORS = {
  active: 'bg-arc-success',
  idle: 'bg-arc-text-3',
};

function relativeTime(iso: string | null): string {
  if (!iso) return '\u2014';
  const diff = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  return `${Math.round(diff / 3600)}h ago`;
}

export function ModuleCard({ module }: { module: ModuleStatus }) {
  const { stats } = module;

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5 hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-card-hover)] transition-all">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-arc-text-1">{module.name}</h3>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${STATUS_COLORS[module.status]}`} />
          <span className="text-[10px] text-arc-text-3">{module.status}</span>
        </div>
      </div>
      <p className="text-xs text-arc-text-3 leading-relaxed mb-4">{module.description}</p>
      <div className="grid grid-cols-4 gap-2">
        <div>
          <div className="text-[10px] text-arc-text-3">Requests</div>
          <div className="text-sm font-mono text-arc-text-1">{stats.requests}</div>
        </div>
        <div>
          <div className="text-[10px] text-arc-text-3">Errors</div>
          <div className={`text-sm font-mono ${stats.errors > 0 ? 'text-arc-danger' : 'text-arc-text-1'}`}>{stats.errors}</div>
        </div>
        <div>
          <div className="text-[10px] text-arc-text-3">Latency</div>
          <div className="text-sm font-mono text-arc-text-1">{stats.avg_latency_ms}ms</div>
        </div>
        <div>
          <div className="text-[10px] text-arc-text-3">Last Active</div>
          <div className="text-sm font-mono text-arc-text-1">{relativeTime(stats.last_active)}</div>
        </div>
      </div>
    </div>
  );
}
