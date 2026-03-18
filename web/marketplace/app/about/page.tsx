import Link from 'next/link';

/* ── About ARC — static informational page ── */

const PILLARS = [
  {
    title: 'Authenticity',
    description: 'Every artwork on ARC is authenticated through our proprietary multi-layer verification process, combining physical holograms with digital certificates.',
    icon: 'M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z',
  },
  {
    title: 'Provenance',
    description: 'Complete chain of custody from artist studio to collector, with every transfer recorded on our immutable ledger and optionally anchored to blockchain.',
    icon: 'M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m9.86-2.656a4.5 4.5 0 00-1.242-7.244l-4.5-4.5a4.5 4.5 0 00-6.364 6.364L4.343 8.182',
  },
  {
    title: 'Community',
    description: 'A global network of artists and collectors united by a shared passion for authenticated art. From emerging creators to established masters.',
    icon: 'M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z',
  },
  {
    title: 'Innovation',
    description: 'Bridging physical and digital art through cutting-edge technology. High-resolution capture, tamper-proof authentication, and smart-contract royalties.',
    icon: 'M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z',
  },
];

const TEAM = [
  { name: 'ARC Foundation', role: 'Organization', description: 'The non-profit body governing authentication standards, artist onboarding, and ecosystem integrity.' },
  { name: 'Lab Network', role: 'Production', description: 'A distributed network of certified print labs producing museum-quality reproductions under strict ARC protocols.' },
  { name: 'Technology', role: 'Platform', description: 'The engineering team building and maintaining the ARC platform, from blockchain integration to the marketplace.' },
  { name: 'Artist Advisory', role: 'Council', description: 'A rotating panel of practising artists who guide platform policies, fee structures, and creative standards.' },
];

const TIMELINE = [
  { year: '2023', event: 'ARC concept and initial research into art authentication protocols.' },
  { year: '2024', event: 'Platform development begins. First artist onboarding pilot with 12 founding artists.' },
  { year: '2025', event: 'Public launch of the ARC Marketplace. Genesis Exhibition in New York.' },
  { year: '2026', event: 'Expansion to international lab network. ARCCoin rewards program goes live.' },
];

export default function AboutPage() {
  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      {/* ── Hero ──────────────────────────────────────── */}
      <header className="text-center mb-16">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-3">
          About
        </p>
        <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold text-arc-text-1 tracking-tight mb-4">
          The ARC Platform
        </h1>
        <p className="text-lg text-arc-text-2 max-w-2xl mx-auto">
          ARC is the trust layer for fine art — authenticating, certifying, and connecting artists with collectors through verifiable provenance.
        </p>
      </header>

      {/* ── Mission ───────────────────────────────────── */}
      <section className="mb-16 text-center max-w-3xl mx-auto">
        <h2 className="font-display text-2xl font-bold text-arc-text-1 tracking-tight mb-4">
          Our Mission
        </h2>
        <p className="text-[0.9375rem] text-arc-text-2 leading-relaxed">
          To ensure that every artwork — physical or digital — carries an unbreakable chain of authenticity
          from the moment of creation. We believe that trust is the foundation of art collecting, and that
          technology should serve to strengthen, not replace, the human connection between artist and collector.
        </p>
      </section>

      {/* ── Four Pillars ──────────────────────────────── */}
      <section className="mb-16">
        <div className="text-center mb-10">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-2">
            Foundation
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-arc-text-1 tracking-tight">
            Four Pillars
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {PILLARS.map((pillar) => (
            <div
              key={pillar.title}
              className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
            >
              <div className="w-12 h-12 rounded-full bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center mb-4 group-hover:scale-110 transition-transform">
                <svg className="w-6 h-6 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={pillar.icon} />
                </svg>
              </div>
              <h3 className="text-[0.9375rem] font-semibold text-arc-text-1 mb-2">{pillar.title}</h3>
              <p className="text-[0.8125rem] text-arc-text-2 leading-relaxed">{pillar.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Timeline ──────────────────────────────────── */}
      <section className="mb-16 max-w-2xl mx-auto">
        <div className="text-center mb-10">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-2">
            Journey
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-arc-text-1 tracking-tight">
            Our Story
          </h2>
        </div>

        <div className="space-y-0">
          {TIMELINE.map((item, i) => (
            <div key={item.year} className="flex gap-5">
              {/* Line + dot */}
              <div className="flex flex-col items-center">
                <div className="w-3 h-3 rounded-full bg-arc-gold-1 border-2 border-arc-bg-1 shrink-0 mt-1" />
                {i < TIMELINE.length - 1 && (
                  <div className="w-px flex-1 bg-arc-border-1" />
                )}
              </div>
              {/* Content */}
              <div className="pb-8">
                <p className="text-sm font-mono font-semibold text-arc-gold-1 mb-1">{item.year}</p>
                <p className="text-sm text-arc-text-2">{item.event}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Team ──────────────────────────────────────── */}
      <section className="mb-16">
        <div className="text-center mb-10">
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-2">
            Organization
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-arc-text-1 tracking-tight">
            Who We Are
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 max-w-3xl mx-auto">
          {TEAM.map((member) => (
            <div
              key={member.name}
              className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 hover:border-arc-border-2 transition-all duration-[var(--arc-transition-base)]"
            >
              <div className="flex items-center gap-3 mb-3">
                <h3 className="text-[0.9375rem] font-semibold text-arc-text-1">{member.name}</h3>
                <span className="text-[0.6875rem] font-medium uppercase tracking-wider text-arc-gold-1 bg-arc-gold-dim px-2 py-0.5 rounded-[var(--arc-radius-small)]">
                  {member.role}
                </span>
              </div>
              <p className="text-[0.8125rem] text-arc-text-2 leading-relaxed">{member.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── CTA ───────────────────────────────────────── */}
      <section className="text-center rounded-[var(--arc-radius-card)] bg-gradient-to-br from-arc-bg-2 via-arc-bg-3 to-arc-bg-2 border border-arc-border-1 p-10 sm:p-14">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-arc-text-1 tracking-tight mb-3">
          Ready to Explore?
        </h2>
        <p className="text-sm text-arc-text-2 max-w-md mx-auto mb-8">
          Discover authenticated artworks, meet the artists, and start building your collection.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href="/discover"
            className="inline-flex items-center gap-2 px-6 py-3 bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border rounded-[var(--arc-radius-button)] text-sm font-semibold hover:bg-arc-gold-1 hover:text-arc-black transition-all duration-[var(--arc-transition-fast)]"
          >
            Browse Artworks
          </Link>
          <Link
            href="/universe"
            className="inline-flex items-center gap-2 px-6 py-3 text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm font-medium hover:text-arc-text-1 hover:border-arc-border-2 transition-all duration-[var(--arc-transition-fast)]"
          >
            ARC Universe
          </Link>
        </div>
      </section>
    </div>
  );
}
