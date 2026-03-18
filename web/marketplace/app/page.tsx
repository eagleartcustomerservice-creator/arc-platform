import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import type { DiscoverResult } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });
export const dynamic = 'force-dynamic';

async function fetchDiscover(): Promise<DiscoverResult | null> {
  try {
    return await api.marketplace.discover();
  } catch {
    return null;
  }
}

export default async function MarketplaceHome() {
  const discover = await fetchDiscover();

  return (
    <div>
      {/* Hero — cinematic, gallery-feel */}
      <section className="relative py-24 sm:py-32 overflow-hidden">
        {/* Subtle gold gradient wash */}
        <div className="absolute inset-0 bg-gradient-to-b from-arc-gold-dim/30 via-transparent to-transparent pointer-events-none" />

        <div className="relative max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] text-center">
          <h1 className="font-display text-[3rem] sm:text-[4rem] lg:text-[4.5rem] font-bold tracking-[-0.03em] leading-[1.08] text-arc-text-1 mb-6">
            Authenticated Art,
            <br />
            <span className="text-arc-gold-1">Tokenized Editions</span>
          </h1>
          <p className="text-lg text-arc-text-2 max-w-2xl mx-auto mb-10 leading-relaxed">
            Every piece on ARC is optically certified, museum-grade captured,
            and backed by an on-chain certificate of authenticity.
          </p>
          <div className="flex items-center justify-center gap-4">
            <Link
              href="/discover"
              className="inline-flex items-center px-7 py-3 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 shadow-gold-glow hover:shadow-gold-glow-lg transition-all duration-[var(--arc-transition-base)] arc-glint"
            >
              Explore Collection
            </Link>
            <Link
              href="/verify"
              className="inline-flex items-center px-7 py-3 bg-arc-bg-2 text-arc-text-1 text-sm font-medium border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-all duration-[var(--arc-transition-base)]"
            >
              Verify Certificate
            </Link>
          </div>
        </div>
      </section>

      {/* Edition Tiers */}
      <section className="py-16 max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]">
        <h2 className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-2">Collection</h2>
        <h3 className="text-2xl font-bold text-arc-text-1 mb-8">Edition Tiers</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { tier: 'original', label: 'Original', desc: 'One-of-one authenticated master prints' },
            { tier: 'limited', label: 'Limited Edition', desc: 'Numbered runs of museum-grade reproductions' },
            { tier: 'open', label: 'Open Edition', desc: 'Accessible prints with full provenance chain' },
            { tier: 'digital', label: 'Digital', desc: 'NFT-backed digital collectibles' },
          ].map(({ tier, label, desc }) => (
            <Link
              key={tier}
              href={`/editions?tier=${tier}`}
              className="group block p-5 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] hover:border-arc-gold-border hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)] arc-surface"
            >
              <h4 className="font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors mb-1.5">{label}</h4>
              <p className="text-[0.8125rem] text-arc-text-2 leading-relaxed">{desc}</p>
            </Link>
          ))}
        </div>
      </section>

      {/* Recent Listings */}
      <section className="py-16 max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-arc-gold-1 mb-2">Browse</h2>
            <h3 className="text-2xl font-bold text-arc-text-1">Recent Listings</h3>
          </div>
          <Link href="/discover" className="text-[0.8125rem] font-medium text-arc-text-2 hover:text-arc-gold-1 transition-colors">
            View all &rarr;
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {(discover?.recent || []).slice(0, 6).map((item, i) => (
            <div
              key={item.listing_id || i}
              className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)] cursor-pointer"
            >
              {/* Image placeholder — cinematic aspect ratio */}
              <div className="aspect-[4/3] bg-arc-bg-1 flex items-center justify-center relative overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-arc-black/40 to-transparent" />
                <span className="text-arc-text-3 text-sm z-10">Artwork</span>
              </div>
              <div className="p-4">
                <h4 className="text-[0.9375rem] font-medium text-arc-text-1 group-hover:text-arc-gold-1 transition-colors">
                  {item.master_title || item.title || 'Untitled'}
                </h4>
                <p className="text-[0.8125rem] text-arc-text-2 mt-0.5">
                  {item.artist_name || 'Unknown Artist'}
                </p>
                <div className="flex items-center justify-between mt-3 pt-3 border-t border-arc-border-1">
                  <span className="text-sm font-semibold text-arc-text-1 font-mono tabular-nums">
                    ${((item.price_cents || 0) / 100).toFixed(2)}
                  </span>
                  <span className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider">
                    {item.tier || 'Edition'}
                  </span>
                </div>
              </div>
            </div>
          ))}
          {(!discover?.recent || discover.recent.length === 0) && (
            <div className="col-span-full text-center py-16">
              <p className="text-arc-text-3 text-sm">No listings yet. Check back soon.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
