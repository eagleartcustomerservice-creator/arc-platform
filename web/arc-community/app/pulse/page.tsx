'use client';

import { useState } from 'react';

type ActivityType = 'sale' | 'listed' | 'price_drop' | 'price_rise';

interface Activity {
  id: string;
  type: ActivityType;
  title: string;
  artist: string;
  price: number;
  prevPrice?: number;
  timestamp: string;
  comment?: { author: string; text: string };
}

const ACTIVITY: Activity[] = [
  { id: '1', type: 'sale', title: 'Chromatic Study No. 14', artist: 'Mira Okafor', price: 12500, timestamp: '2m ago', comment: { author: 'Marcus Webb', text: 'Well deserved. This piece has been undervalued since listing.' } },
  { id: '2', type: 'listed', title: 'Nocturne in Phthalo', artist: 'James Liu', price: 8400, timestamp: '5m ago' },
  { id: '3', type: 'price_rise', title: 'Urban Decay VII', artist: 'Elena Vasquez', price: 24000, prevPrice: 18000, timestamp: '12m ago', comment: { author: 'Yuki Tanaka', text: 'Photography is finally getting the recognition it deserves on this platform.' } },
  { id: '4', type: 'sale', title: 'Canvas Meditation #3', artist: 'Kwame Asante', price: 4200, timestamp: '18m ago' },
  { id: '5', type: 'price_drop', title: 'Digital Fragments', artist: 'David Park', price: 3100, prevPrice: 4500, timestamp: '25m ago' },
  { id: '6', type: 'listed', title: 'Woven Light Series II', artist: 'Ana Petrova', price: 15800, timestamp: '32m ago', comment: { author: 'Sarah Chen', text: 'Her encaustic work is getting better with every piece. Watching closely.' } },
  { id: '7', type: 'sale', title: 'Rust & Memory', artist: 'Marco Silva', price: 31000, timestamp: '45m ago', comment: { author: 'Elena Vasquez', text: 'Biggest sale this week. The brutalist series is on fire.' } },
  { id: '8', type: 'listed', title: 'Suspended Animation', artist: 'Sarah Chen', price: 7600, timestamp: '1h ago' },
  { id: '9', type: 'price_rise', title: 'Cerulean Dreams', artist: 'Mira Okafor', price: 19000, prevPrice: 14500, timestamp: '1.5h ago' },
  { id: '10', type: 'sale', title: 'Negative Space #21', artist: 'Nina Park', price: 5800, timestamp: '2h ago' },
  { id: '11', type: 'listed', title: 'Ink Wash Landscape', artist: 'Yuki Tanaka', price: 11200, timestamp: '2.5h ago' },
  { id: '12', type: 'price_drop', title: 'Synthetic Horizon', artist: 'Alex Reyes', price: 2800, prevPrice: 3900, timestamp: '3h ago' },
];

const TYPE_META: Record<ActivityType, { label: string; color: string; bg: string }> = {
  sale: { label: 'SOLD', color: 'text-emerald-400', bg: 'bg-emerald-500/10' },
  listed: { label: 'NEW', color: 'text-sky-400', bg: 'bg-sky-500/10' },
  price_drop: { label: 'DROP', color: 'text-red-400', bg: 'bg-red-500/10' },
  price_rise: { label: 'RISE', color: 'text-amber-400', bg: 'bg-amber-500/10' },
};

const TABS = ['All Activity', 'Sales', 'New Listings', 'Price Changes'] as const;

export default function PulsePage() {
  const [tab, setTab] = useState<string>('All Activity');

  const filtered = ACTIVITY.filter((a) => {
    if (tab === 'All Activity') return true;
    if (tab === 'Sales') return a.type === 'sale';
    if (tab === 'New Listings') return a.type === 'listed';
    if (tab === 'Price Changes') return a.type === 'price_drop' || a.type === 'price_rise';
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-bold text-arc-text-1">Pulse</h1>
        <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[0.5625rem] font-medium bg-emerald-500/10 text-emerald-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          LIVE
        </span>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-4 gap-2">
        {[
          { label: '24h Volume', value: '$127,400' },
          { label: 'Active Listings', value: '1,847' },
          { label: 'Sales Today', value: '23' },
          { label: 'Avg Price', value: '$8,240' },
        ].map((s) => (
          <div key={s.label} className="rounded-lg bg-arc-bg-2 border border-arc-border-1 px-3 py-2 text-center">
            <p className="text-sm font-semibold font-mono text-arc-text-1">{s.value}</p>
            <p className="text-[0.5rem] uppercase tracking-wider text-arc-text-3 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="flex gap-1 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${tab === t ? 'bg-arc-gold-dim text-arc-gold-1' : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1'}`}>
            {t}
          </button>
        ))}
      </div>

      {/* Activity stream */}
      <div className="space-y-2">
        {filtered.map((item) => {
          const meta = TYPE_META[item.type];
          return (
            <div key={item.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-3 hover:border-arc-border-2 transition-colors">
              <div className="flex items-start gap-3">
                <span className={`shrink-0 px-1.5 py-0.5 rounded text-[0.5rem] font-bold tracking-wider ${meta.color} ${meta.bg}`}>
                  {meta.label}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-arc-text-1 font-medium truncate">{item.title}</p>
                    <span className="text-sm font-mono font-semibold text-arc-gold-1 shrink-0">
                      ${item.price.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-arc-text-3">{item.artist}</span>
                    <span className="text-[0.5625rem] text-arc-text-3">{item.timestamp}</span>
                    {item.prevPrice && (
                      <span className={`text-[0.625rem] font-mono ${item.price > item.prevPrice ? 'text-emerald-400' : 'text-red-400'}`}>
                        {item.price > item.prevPrice ? '+' : ''}{Math.round(((item.price - item.prevPrice) / item.prevPrice) * 100)}%
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {item.comment && (
                <div className="mt-2 ml-10 pl-3 border-l-2 border-arc-border-1">
                  <p className="text-[0.6875rem] text-arc-text-2">
                    <span className="font-semibold text-arc-text-1">{item.comment.author}</span>
                    {' '}{item.comment.text}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
