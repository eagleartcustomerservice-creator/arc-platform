'use client';

import { useStudioMode, type StudioTab } from './StudioModeContext';

export function StudioTabs() {
  const { tabs, activeTabId, switchTab, closeTab } = useStudioMode();

  if (tabs.length <= 1) return null;

  return (
    <div className="flex h-8 shrink-0 items-center gap-0.5 border-b border-arc-border-1 bg-arc-bg-2 px-2">
      {tabs.map((tab) => {
        const isActive = tab.sessionId === activeTabId;
        return (
          <div
            key={tab.sessionId}
            className={`group flex items-center gap-1.5 rounded-t px-3 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
              isActive
                ? 'bg-arc-bg-1 text-arc-text-1 border-b-2 border-arc-gold-1'
                : 'text-arc-text-3 hover:text-arc-text-2 hover:bg-arc-bg-3'
            }`}
            onClick={() => switchTab(tab.sessionId)}
          >
            {/* Kind indicator dot */}
            <span
              className={`inline-block h-1.5 w-1.5 rounded-full ${
                tab.kind === 'derivative' ? 'bg-violet-400' : 'bg-emerald-400'
              }`}
            />
            <span>{tab.label}</span>
            {/* Close button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.sessionId);
              }}
              className="ml-0.5 flex h-4 w-4 items-center justify-center rounded text-arc-text-3 opacity-0 group-hover:opacity-100 hover:bg-arc-bg-3 hover:text-arc-text-1 transition-all"
              title={`Close ${tab.label}`}
            >
              <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        );
      })}
    </div>
  );
}
