'use client';

import { useState } from 'react';

export default function ValuationsPage() {
  const [estimate, setEstimate] = useState('');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-bold text-arc-text-1">Price Oracles</h1>
        <p className="text-xs text-arc-text-3 mt-0.5">Community-sourced art valuations. Test your market knowledge.</p>
      </div>

      {/* Your stats */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: 'Accuracy', value: '78%' },
          { label: 'Valuations', value: '34' },
          { label: 'Bullseyes', value: '8' },
          { label: 'Rank', value: '#12' },
        ].map((s) => (
          <div key={s.label} className="rounded-lg bg-arc-bg-2 border border-arc-border-1 px-3 py-2 text-center">
            <p className="text-sm font-semibold text-arc-text-1">{s.value}</p>
            <p className="text-[0.5rem] uppercase tracking-wider text-arc-text-3">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Active */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Active Valuations</h2>
        <div className="space-y-3">
          {[
            { id: '1', title: 'Luminous Passage', artist: 'Mira Okafor', medium: 'Oil on linen, 48x60 in', estimate: '$14,200', range: '$11,000 – $18,000', estimates: 47, timeLeft: '2 days' },
            { id: '2', title: 'Silver Coast', artist: 'Elena Vasquez', medium: 'Silver gelatin print, 24x36 in', estimate: '$6,800', range: '$4,500 – $9,000', estimates: 31, timeLeft: '4 days' },
            { id: '3', title: 'Constructed Memory', artist: 'Ana Petrova', medium: 'Encaustic on birch, 36x36 in', estimate: '$9,400', range: '$7,000 – $12,000', estimates: 22, timeLeft: '6 days' },
            { id: '4', title: 'Digital Frontier #7', artist: 'David Park', medium: 'Archival pigment print, 1/10', estimate: '$3,200', range: '$2,000 – $5,000', estimates: 18, timeLeft: '1 week' },
          ].map((item) => (
            <div key={item.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
              <div className="flex gap-3">
                <div className="w-16 h-16 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center shrink-0">
                  <svg className="w-6 h-6 text-arc-text-3/30" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159" /></svg>
                </div>
                <div className="flex-1">
                  <h3 className="text-sm font-semibold text-arc-text-1">{item.title}</h3>
                  <p className="text-xs text-arc-text-3">{item.artist} &middot; {item.medium}</p>
                  <div className="flex items-center gap-3 mt-2 text-[0.6875rem]">
                    <span className="text-arc-text-3">Community: <span className="font-mono text-arc-gold-1">{item.estimate}</span></span>
                    <span className="text-arc-text-3">Range: {item.range}</span>
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-[0.625rem] text-arc-text-3">
                    <span>{item.estimates} estimates</span>
                    <span>{item.timeLeft} left</span>
                  </div>
                </div>
              </div>
              <div className="flex gap-2 mt-3">
                <input type="text" value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="$0.00" className="flex-1 px-3 py-1.5 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none font-mono" />
                <button className="px-4 py-1.5 rounded-lg bg-arc-gold-1 text-arc-bg-1 text-sm font-medium hover:bg-arc-gold-2 transition-colors shrink-0">Submit</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Results */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Recent Results</h2>
        <div className="space-y-3">
          {[
            { title: 'Autumn Composition', artist: 'Kwame Asante', community: '$7,200', actual: '$7,800', accuracy: 'close', badge: 'Close', badgeColor: 'text-arc-text-2 bg-arc-bg-3' },
            { title: 'Vertical Garden II', artist: 'Sarah Chen', community: '$11,500', actual: '$11,200', accuracy: 'bullseye', badge: 'Bullseye', badgeColor: 'text-arc-gold-1 bg-arc-gold-dim' },
            { title: 'Neon Requiem', artist: 'Marco Silva', community: '$22,000', actual: '$31,500', accuracy: 'miss', badge: 'Miss', badgeColor: 'text-red-400 bg-red-500/10' },
            { title: 'Paper Fold Series', artist: 'Yuki Tanaka', community: '$5,600', actual: '$5,200', accuracy: 'bullseye', badge: 'Bullseye', badgeColor: 'text-arc-gold-1 bg-arc-gold-dim' },
          ].map((r) => (
            <div key={r.title} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-arc-text-1 truncate">{r.title}</p>
                <p className="text-xs text-arc-text-3">{r.artist}</p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-arc-text-3">Community: <span className="font-mono">{r.community}</span></p>
                <p className="text-xs text-arc-text-3">Actual: <span className="font-mono text-arc-gold-1">{r.actual}</span></p>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[0.5625rem] font-semibold ${r.badgeColor} shrink-0`}>{r.badge}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
