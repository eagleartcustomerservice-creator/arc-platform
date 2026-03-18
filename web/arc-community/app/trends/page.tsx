'use client';

export default function TrendsPage() {
  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-bold text-arc-text-1">Trend Radar</h1>
          <span className="px-2 py-0.5 rounded-full text-[0.5625rem] font-medium bg-purple-500/10 text-purple-400 border border-purple-500/20">Powered by Cortex</span>
        </div>
        <p className="text-xs text-arc-text-3 mt-0.5">Week of Mar 3, 2026</p>
      </div>

      {/* Spotlight */}
      <div className="rounded-xl border border-arc-gold-border bg-gradient-to-br from-arc-bg-2 via-arc-bg-3/50 to-arc-bg-2 p-5">
        <p className="text-[0.5625rem] uppercase tracking-wider text-arc-gold-1 mb-1">This Week&apos;s Spotlight</p>
        <h2 className="text-base font-bold text-arc-text-1 mb-1">Neo-Expressionism Revival</h2>
        <p className="text-sm text-arc-text-2 leading-relaxed">A surge of large-scale gestural work is emerging across multiple ARC artists, combining traditional impasto techniques with digital-first composition planning. Community engagement on expressionist works is up 340% this month.</p>
      </div>

      {/* Trend Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Rising Artists */}
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <h3 className="text-xs font-semibold text-arc-text-1 mb-3 flex items-center gap-2">
            <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941" /></svg>
            Rising Artists
          </h3>
          {[
            { name: 'Kwame Asante', change: '+42%', up: true },
            { name: 'Yuki Tanaka', change: '+38%', up: true },
            { name: 'Ana Petrova', change: '+27%', up: true },
            { name: 'Nina Park', change: '+19%', up: true },
            { name: 'Marco Silva', change: '-8%', up: false },
          ].map((a) => (
            <div key={a.name} className="flex items-center justify-between py-1.5 border-b border-arc-border-1 last:border-0">
              <span className="text-sm text-arc-text-2">{a.name}</span>
              <span className={`text-xs font-mono font-medium ${a.up ? 'text-emerald-400' : 'text-red-400'}`}>{a.change}</span>
            </div>
          ))}
        </div>

        {/* Hot Techniques */}
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <h3 className="text-xs font-semibold text-arc-text-1 mb-3 flex items-center gap-2">
            <svg className="w-4 h-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M15.362 5.214A8.252 8.252 0 0112 21 8.25 8.25 0 016.038 7.048 8.287 8.287 0 009 9.6a8.983 8.983 0 013.361-6.867 8.21 8.21 0 003 2.48z" /></svg>
            Hot Techniques
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {[
              { tag: 'encaustic', mentions: 89 },
              { tag: 'cyanotype', mentions: 67 },
              { tag: 'AI-assisted comp', mentions: 54 },
              { tag: 'cold wax', mentions: 43 },
              { tag: 'resin pour', mentions: 38 },
              { tag: 'solarplate', mentions: 31 },
            ].map((t) => (
              <span key={t.tag} className="px-2 py-1 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-[0.6875rem] text-arc-text-2">
                {t.tag} <span className="text-arc-text-3 ml-1">{t.mentions}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Emerging Movements */}
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <h3 className="text-xs font-semibold text-arc-text-1 mb-3 flex items-center gap-2">
            <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 008.716-6.747M12 21a9.004 9.004 0 01-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 017.843 4.582M12 3a8.997 8.997 0 00-7.843 4.582m15.686 0A11.953 11.953 0 0112 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0121 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0112 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 013 12c0-1.605.42-3.113 1.157-4.418" /></svg>
            Emerging Movements
          </h3>
          {[
            { name: 'Post-Digital Materiality', desc: 'Physical works that reference digital aesthetics' },
            { name: 'Climate Realism', desc: 'Documentary art addressing environmental change' },
            { name: 'Algorithmic Abstraction', desc: 'Human-curated outputs from generative systems' },
          ].map((m) => (
            <div key={m.name} className="py-2 border-b border-arc-border-1 last:border-0">
              <p className="text-sm font-medium text-arc-text-1">{m.name}</p>
              <p className="text-[0.6875rem] text-arc-text-3">{m.desc}</p>
            </div>
          ))}
        </div>

        {/* Material Trends */}
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4">
          <h3 className="text-xs font-semibold text-arc-text-1 mb-3 flex items-center gap-2">
            <svg className="w-4 h-4 text-sky-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" /></svg>
            Material Trends
          </h3>
          {[
            { material: 'Raw linen', mentions: 124 },
            { material: 'Japanese paper', mentions: 98 },
            { material: 'Recycled metals', mentions: 76 },
            { material: 'Bio-resins', mentions: 54 },
          ].map((m) => (
            <div key={m.material} className="flex items-center justify-between py-1.5 border-b border-arc-border-1 last:border-0">
              <span className="text-sm text-arc-text-2">{m.material}</span>
              <span className="text-[0.625rem] text-arc-text-3">{m.mentions} mentions</span>
            </div>
          ))}
        </div>
      </div>

      {/* Cortex prediction */}
      <div className="rounded-xl border border-purple-500/20 bg-purple-500/5 p-4">
        <div className="flex items-center gap-2 mb-2">
          <svg className="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.455 2.456L21.75 6l-1.036.259a3.375 3.375 0 00-2.455 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z" /></svg>
          <p className="text-xs font-semibold text-purple-400">Cortex Predicts</p>
        </div>
        <p className="text-sm text-arc-text-2 leading-relaxed">
          Photography will overtake digital art in average sale price by Q3 2026, driven by renewed institutional interest in archival prints. Watch for established photographers transitioning to limited-edition ARC-authenticated series.
        </p>
      </div>
    </div>
  );
}
