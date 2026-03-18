'use client';

import type { CortexEvent } from '@arc/shared/hooks/useEventStream';

const SEVERITY_COLORS: Record<string, string> = {
  critical: 'border-l-arc-danger bg-arc-danger-dim',
  warning: 'border-l-arc-warning bg-arc-warning-dim',
  info: 'border-l-arc-info bg-arc-info-dim',
  success: 'border-l-arc-success bg-arc-success-dim',
};

function getSeverity(event: CortexEvent): string {
  return (event.data?.severity as string) || (event.type.includes('alert') ? 'warning' : 'info');
}

export function CortexInsightCard({
  event,
  onDismiss,
}: {
  event: CortexEvent;
  onDismiss: (ts: string) => void;
}) {
  const severity = getSeverity(event);
  const colorClass = SEVERITY_COLORS[severity] || SEVERITY_COLORS.info;
  const title = (event.data?.title as string) || event.type.replace(/[:.]/g, ' ');
  const detail = (event.data?.detail as string) || (event.data?.message as string) || '';

  return (
    <div className={`border-l-[3px] ${colorClass} rounded-r-lg p-3 mb-2`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-arc-text-1 truncate">{title}</p>
          {detail && <p className="text-xs text-arc-text-2 mt-0.5 line-clamp-2">{detail}</p>}
          <time className="text-[10px] text-arc-text-3 mt-1 block">
            {new Date(event.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </time>
        </div>
        <button
          onClick={() => onDismiss(event.timestamp)}
          className="shrink-0 p-0.5 text-arc-text-3 hover:text-arc-text-1 transition-colors"
          aria-label="Dismiss insight"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
