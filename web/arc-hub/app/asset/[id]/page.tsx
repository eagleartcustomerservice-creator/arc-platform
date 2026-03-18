'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import { useAssetIntelligence } from '../../../hooks/useAssetIntelligence';
import { AssetHeader } from '../../../components/asset/AssetHeader';
import { ProvenanceTimeline } from '../../../components/asset/ProvenanceTimeline';
import { QualityPanel } from '../../../components/asset/QualityPanel';
import { ExhibitionList } from '../../../components/asset/ExhibitionList';
import { AuthenticityPanel } from '../../../components/asset/AuthenticityPanel';
import { AssetDiscussionTab } from '../../../components/forums/AssetDiscussionTab';
import { AssetCulturalTab } from '../../../components/cultural/AssetCulturalTab';
import type { AssetTab } from '../../../lib/assetIntelTypes';

const TABS: { key: AssetTab; label: string }[] = [
  { key: 'provenance', label: 'Provenance' },
  { key: 'quality', label: 'Quality' },
  { key: 'exhibitions', label: 'Exhibitions' },
  { key: 'authenticity', label: 'Authenticity' },
  { key: 'discussion', label: 'Discussion' },
  { key: 'cultural', label: 'Cultural Signal' },
];

export default function AssetIntelligencePage() {
  const params = useParams();
  const assetId = params.id as string;
  const { data, isLoading, error } = useAssetIntelligence(assetId);
  const [activeTab, setActiveTab] = useState<AssetTab>('provenance');

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-arc-text-3">Loading asset intelligence...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-arc-danger">{error}</p>
        <a href="/discover" className="text-xs text-arc-gold-1 hover:underline mt-2 inline-block">Back to Discovery</a>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <a href="/discover" className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">
        &larr; Back to Discovery
      </a>

      <AssetHeader profile={data.profile} />

      {/* Tab bar */}
      <div className="flex gap-1 p-1 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 w-fit">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={[
              'px-4 py-1.5 rounded-[var(--arc-radius-small)] text-xs font-medium transition-all',
              activeTab === tab.key
                ? 'bg-arc-gold-dim text-arc-gold-1 shadow-sm'
                : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3',
            ].join(' ')}
          >
            {tab.label}
            {tab.key === 'exhibitions' && data.exhibitions.length > 0 && (
              <span className="ml-1.5 text-[0.5625rem] bg-arc-bg-3 px-1 py-0.5 rounded-full">
                {data.exhibitions.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Tab content */}
      <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4">
        {activeTab === 'provenance' && <ProvenanceTimeline events={data.provenance} />}
        {activeTab === 'quality' && <QualityPanel records={data.quality} />}
        {activeTab === 'exhibitions' && <ExhibitionList exhibitions={data.exhibitions} />}
        {activeTab === 'authenticity' && <AuthenticityPanel scan={data.authenticity} />}
        {activeTab === 'discussion' && <AssetDiscussionTab masterId={assetId} />}
        {activeTab === 'cultural' && <AssetCulturalTab masterId={assetId} />}
      </div>
    </div>
  );
}
