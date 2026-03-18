'use client';

import type { PortalStatus } from '../hooks/useAtlas';

const STATUS_COLORS = {
  online: 'bg-arc-success',
  offline: 'bg-arc-danger',
  unknown: 'bg-arc-text-3 animate-pulse',
};

export function PortalCard({ portal }: { portal: PortalStatus }) {
  return (
    <a href={portal.url} target="_blank" rel="noopener noreferrer"
      className="group rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5 hover:border-arc-gold-border hover:shadow-[var(--arc-shadow-card-hover)] transition-all">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors">{portal.name}</h3>
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${STATUS_COLORS[portal.status]}`} />
          <span className="text-[10px] text-arc-text-3">{portal.status}</span>
        </div>
      </div>
      <p className="text-xs text-arc-text-3 leading-relaxed mb-3">{portal.description}</p>
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-mono text-arc-text-3">:{portal.port}</span>
        <span className="text-[10px] text-arc-gold-1 opacity-0 group-hover:opacity-100 transition-opacity">Open portal →</span>
      </div>
    </a>
  );
}
