/**
 * Catalog — browse licensable master assets
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';

interface CatalogAsset {
  master_id: string;
  title: string;
  creator_name: string;
  era_label: string;
  state: string;
  rights_available: string[];
}

function demoCatalog(): CatalogAsset[] {
  return [
    { master_id: 'mst_001', title: 'Chromatic Resonance No. 7', creator_name: 'Elena Rodriguez', era_label: 'Contemporary', state: 'activated', rights_available: ['PRINT', 'DISPLAY', 'DIGITAL'] },
    { master_id: 'mst_002', title: 'Meridian Study in Blue', creator_name: 'Marcus Chen', era_label: 'Contemporary', state: 'activated', rights_available: ['PRINT', 'DISPLAY', 'COMMERCIAL', 'EDITORIAL'] },
    { master_id: 'mst_003', title: 'Urban Geometry #12', creator_name: 'Aria Thompson', era_label: 'Modern', state: 'activated', rights_available: ['PRINT', 'COMMERCIAL'] },
    { master_id: 'mst_004', title: 'Tidal Memory', creator_name: 'Kai Nakamura', era_label: 'Contemporary', state: 'activated', rights_available: ['DISPLAY', 'DIGITAL', 'EDITORIAL'] },
    { master_id: 'mst_005', title: 'Fragment Series: Gold Leaf', creator_name: 'Sofia Moretti', era_label: 'Contemporary', state: 'activated', rights_available: ['PRINT', 'DISPLAY', 'COMMERCIAL', 'DIGITAL'] },
    { master_id: 'mst_006', title: 'Nocturne for Strings', creator_name: 'Elena Rodriguez', era_label: 'Contemporary', state: 'activated', rights_available: ['PRINT', 'EDITORIAL'] },
  ];
}

const SCOPE_COLORS: Record<string, string> = {
  PRINT: 'bg-arc-gold-1/10 text-arc-gold-1 border border-arc-gold-border/30',
  DISPLAY: 'bg-arc-info/10 text-arc-info',
  COMMERCIAL: 'bg-arc-success/10 text-arc-success',
  EDITORIAL: 'bg-arc-purple-1/10 text-arc-purple-1',
  DIGITAL: 'bg-arc-warning/10 text-arc-warning',
};

export default function CatalogPage() {
  const [assets, setAssets] = useState<CatalogAsset[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    request('/arc/licensing/catalog')
      .then((res) => setAssets((res as { assets: CatalogAsset[] }).assets || []))
      .catch(() => setAssets(demoCatalog()))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-10">
      <div className="mb-8">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Catalog</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Licensable Assets</h1>
        <p className="text-sm text-arc-text-2 mt-2 max-w-xl">
          Browse verified master assets with available licensing rights.
          Each asset includes full provenance records and rights availability.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 animate-pulse">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-44 bg-arc-bg-3 rounded-[var(--arc-radius-small)]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {assets.map((asset) => (
            <div key={asset.master_id} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5 hover:border-arc-purple-border transition-colors">
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-arc-text-1 truncate">{asset.title}</div>
                  <div className="text-xs text-arc-text-3 mt-0.5">{asset.creator_name}</div>
                </div>
                <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 bg-arc-bg-3 px-2 py-0.5 rounded-[var(--arc-radius-pill)]">
                  {asset.era_label}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-3">
                {asset.rights_available.map((scope) => (
                  <span key={scope} className={`px-2 py-0.5 text-[10px] font-semibold rounded-[var(--arc-radius-pill)] ${SCOPE_COLORS[scope] || 'bg-arc-bg-3 text-arc-text-2'}`}>
                    {scope}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
