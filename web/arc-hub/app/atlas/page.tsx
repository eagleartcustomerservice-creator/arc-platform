'use client';

import { useState } from 'react';
import { PlatformAtlas } from '../../components/PlatformAtlas';
import { ModuleMap } from '../../components/ModuleMap';

type Tab = 'portals' | 'modules';

export default function AtlasPage() {
  const [tab, setTab] = useState<Tab>('portals');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Platform Atlas</h1>
        <p className="text-sm text-arc-text-3 mt-1">
          {tab === 'portals'
            ? 'Interactive map of the ARC infrastructure \u2014 every portal, its status, and a direct link.'
            : 'Backend engines and specialized services \u2014 live activity stats updated every 30 seconds.'}
        </p>
      </div>

      <div className="flex gap-1 border-b border-arc-border-1 pb-px">
        <button
          onClick={() => setTab('portals')}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
            tab === 'portals'
              ? 'bg-arc-gold-dim text-arc-gold-1 border-b-2 border-arc-gold-1'
              : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1'
          }`}
        >
          Portals
        </button>
        <button
          onClick={() => setTab('modules')}
          className={`px-4 py-2 text-sm font-medium rounded-t-lg transition-colors ${
            tab === 'modules'
              ? 'bg-arc-gold-dim text-arc-gold-1 border-b-2 border-arc-gold-1'
              : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1'
          }`}
        >
          Modules
        </button>
      </div>

      {tab === 'portals' ? <PlatformAtlas /> : <ModuleMap />}
    </div>
  );
}
