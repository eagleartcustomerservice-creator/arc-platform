'use client';

import { useState } from 'react';

const COLLECTIONS = [
  { id: '1', title: 'Chromatic Abstractions', curator: 'Alex Reyes', works: 24, upvotes: 186, desc: 'Exploring the boundaries of color field painting and its evolution in the digital age.', tags: ['abstract', 'color theory'], staff: false },
  { id: '2', title: 'Photography After Dark', curator: 'Nina Park', works: 18, upvotes: 142, desc: 'Nocturnal urban landscapes, long exposures, and the poetry of artificial light.', tags: ['photography', 'urban'], staff: false },
  { id: '3', title: 'Emerging Voices 2026', curator: 'ARC Staff', works: 32, upvotes: 310, desc: 'The most promising new artists on the platform this year.', tags: ['emerging', 'curated'], staff: true },
  { id: '4', title: 'Brutalist Beauty', curator: 'Marco Silva', works: 15, upvotes: 89, desc: 'Concrete, steel, and the poetry of architecture in contemporary art.', tags: ['architecture', 'brutalism'], staff: false },
  { id: '5', title: 'Ink & Intuition', curator: 'Yuki Tanaka', works: 21, upvotes: 124, desc: 'East Asian ink wash tradition meets contemporary spontaneity.', tags: ['ink wash', 'tradition'], staff: false },
  { id: '6', title: 'Process Over Product', curator: 'Sarah Chen', works: 28, upvotes: 167, desc: 'Works where the making is the meaning. Studio journals, process documentation, iteration.', tags: ['process', 'conceptual'], staff: false },
  { id: '7', title: 'Material Experiments', curator: 'Ana Petrova', works: 16, upvotes: 98, desc: 'Bio-resins, recycled metals, Japanese paper — pushing material boundaries.', tags: ['materials', 'experimental'], staff: false },
  { id: '8', title: 'The Print Renaissance', curator: 'David Park', works: 20, upvotes: 115, desc: 'Printmaking techniques old and new, from intaglio to digital editions.', tags: ['printmaking', 'editions'], staff: false },
];

const TABS = ['Trending', 'New', 'Most Upvoted', 'Staff Picks'] as const;

export default function CollectionsPage() {
  const [tab, setTab] = useState<string>('Trending');

  const filtered = tab === 'Staff Picks' ? COLLECTIONS.filter((c) => c.staff) : COLLECTIONS;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-arc-text-1">Collections</h1>
          <p className="text-xs text-arc-text-3 mt-0.5">Curated selections from the ARC community</p>
        </div>
        <button className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">Create Collection</button>
      </div>

      {/* Featured */}
      <div className="rounded-xl border border-arc-gold-border bg-gradient-to-br from-arc-bg-2 via-arc-bg-3/50 to-arc-bg-2 p-5">
        <p className="text-[0.5625rem] uppercase tracking-wider text-arc-gold-1 mb-1">Featured Collection</p>
        <h2 className="text-base font-bold text-arc-text-1 mb-0.5">{COLLECTIONS[2].title}</h2>
        <p className="text-xs text-arc-text-3 mb-1">by {COLLECTIONS[2].curator}</p>
        <p className="text-sm text-arc-text-2 mb-2">{COLLECTIONS[2].desc}</p>
        <div className="flex items-center gap-4 text-[0.625rem] text-arc-text-3">
          <span>{COLLECTIONS[2].works} works</span>
          <span>{COLLECTIONS[2].upvotes} upvotes</span>
        </div>
      </div>

      <div className="flex gap-1">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${tab === t ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1'}`}>
            {t}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filtered.map((col) => (
          <a key={col.id} href={`/collections/${col.id}`} className="block rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 hover:border-arc-border-2 transition-all group">
            <div className="flex gap-3">
              {/* Mosaic */}
              <div className="w-20 h-20 shrink-0 grid grid-cols-2 gap-0.5 rounded-lg overflow-hidden">
                {[1,2,3,4].map((i) => (
                  <div key={i} className="bg-arc-bg-2 flex items-center justify-center">
                    <svg className="w-3 h-3 text-arc-text-3/20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159" /></svg>
                  </div>
                ))}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors mb-0.5">{col.title}</h3>
                <p className="text-[0.6875rem] text-arc-text-3 mb-1">by {col.curator}{col.staff && <span className="ml-1 px-1 py-0.5 rounded text-[0.5rem] bg-arc-gold-dim text-arc-gold-1">Staff Pick</span>}</p>
                <p className="text-xs text-arc-text-3 line-clamp-1 mb-1.5">{col.desc}</p>
                <div className="flex items-center gap-3 text-[0.625rem] text-arc-text-3">
                  <span>{col.works} works</span>
                  <span>{col.upvotes} upvotes</span>
                  <div className="flex gap-1 ml-auto">{col.tags.map((t) => <span key={t} className="px-1.5 py-0.5 rounded bg-arc-bg-3">{t}</span>)}</div>
                </div>
              </div>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
