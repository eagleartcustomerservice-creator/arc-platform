'use client';

import { useModuleStats } from '../hooks/useModuleStats';
import { ModuleCard } from './ModuleCard';
import { MODULE_DOMAIN_LABELS } from '../lib/moduleConfig';

export function ModuleMap() {
  const { modules, isLoading } = useModuleStats();
  const grouped = modules.reduce<Record<string, typeof modules>>((acc, m) => {
    (acc[m.domain] ??= []).push(m);
    return acc;
  }, {});
  const activeCount = modules.filter((m) => m.status === 'active').length;

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-arc-success" />
          <span className="text-sm text-arc-text-2">{activeCount}/{modules.length} modules active</span>
        </div>
        {isLoading && <span className="text-xs text-arc-text-3 animate-pulse">Loading stats...</span>}
      </div>
      {Object.entries(grouped).map(([domain, domainModules]) => (
        <div key={domain}>
          <h3 className="text-xs font-semibold uppercase tracking-[0.1em] text-arc-text-3 mb-3">{MODULE_DOMAIN_LABELS[domain] ?? domain}</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {domainModules.map((m) => <ModuleCard key={m.id} module={m} />)}
          </div>
        </div>
      ))}
    </div>
  );
}
