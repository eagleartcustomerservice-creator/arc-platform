'use client';

import { useAtlas } from '../hooks/useAtlas';
import { PortalCard } from './PortalCard';
import { DOMAIN_LABELS } from '../lib/atlasConfig';

export function PlatformAtlas() {
  const { portals, isLoading } = useAtlas();
  const grouped = portals.reduce<Record<string, typeof portals>>((acc, p) => {
    (acc[p.domain] ??= []).push(p);
    return acc;
  }, {});
  const onlineCount = portals.filter((p) => p.status === 'online').length;

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-arc-success" />
          <span className="text-sm text-arc-text-2">{onlineCount}/{portals.length} portals online</span>
        </div>
        {isLoading && <span className="text-xs text-arc-text-3 animate-pulse">Checking status...</span>}
      </div>
      {Object.entries(grouped).map(([domain, domainPortals]) => (
        <div key={domain}>
          <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">{DOMAIN_LABELS[domain] ?? domain}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {domainPortals.map((p) => <PortalCard key={p.id} portal={p} />)}
          </div>
        </div>
      ))}
    </div>
  );
}
