'use client';

import { useStreamingChat } from '@arc/shared/hooks/useStreamingChat';
import { useCortexRail } from './useCortexRail';
import { type CortexQuickAction } from './scopes';

const DEFAULT_ACTIONS: CortexQuickAction[] = [
  { label: 'Daily Digest', prompt: 'Generate my daily digest', icon: 'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2' },
  { label: 'Stalled Deals', prompt: 'Show all stalled licensing deals with recommendations', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
  { label: 'Quality Alerts', prompt: 'List active quality alerts across all masters', icon: 'M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z' },
  { label: 'Revenue Summary', prompt: 'Give me a revenue summary for this month', icon: 'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z' },
  { label: 'Print Queue', prompt: 'Show current EFOS print queue status', icon: 'M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z' },
  { label: 'System Health', prompt: 'Report on current system health and performance', icon: 'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z' },
];

export function CortexQuickActions() {
  const { scope, scopeId } = useCortexRail();
  const { sendMessage, isStreaming } = useStreamingChat({ scope: scopeId });
  const actions = scope?.actions ?? DEFAULT_ACTIONS;

  return (
    <div className="flex-1 overflow-y-auto px-3 py-3">
      <p className="text-xs text-arc-text-3 mb-3">Quick actions powered by Cortex intelligence.</p>
      <div className="space-y-2">
        {actions.map((action) => (
          <button
            key={action.label}
            onClick={() => sendMessage(action.prompt)}
            disabled={isStreaming}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border border-arc-border-1 bg-arc-bg-2 text-left transition-all hover:border-arc-gold-border hover:bg-arc-gold-dim disabled:opacity-40 disabled:cursor-not-allowed group"
          >
            <svg
              className="w-5 h-5 shrink-0 text-arc-text-3 group-hover:text-arc-gold-1 transition-colors"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={action.icon} />
            </svg>
            <span className="text-sm font-medium text-arc-text-2 group-hover:text-arc-text-1 transition-colors">
              {action.label}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
