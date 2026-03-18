'use client';

import { DISCOVERY_TAB_LABELS, type DiscoveryTab } from '../../lib/discoveryTypes';

export function DiscoveryFilters({ active, onChange }: { active: DiscoveryTab; onChange: (tab: DiscoveryTab) => void }) {
  const tabs: DiscoveryTab[] = ['trending', 'new', 'certified'];

  return (
    <div className="flex gap-1 p-1 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 w-fit">
      {tabs.map((tab) => (
        <button
          key={tab}
          onClick={() => onChange(tab)}
          className={[
            'px-4 py-1.5 rounded-[var(--arc-radius-small)] text-xs font-medium transition-all',
            active === tab
              ? 'bg-arc-gold-dim text-arc-gold-1 shadow-sm'
              : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3',
          ].join(' ')}
        >
          {DISCOVERY_TAB_LABELS[tab]}
        </button>
      ))}
    </div>
  );
}
