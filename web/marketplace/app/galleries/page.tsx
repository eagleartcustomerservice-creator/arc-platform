'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const filterTabs = [
  'Featured',
  'Popular',
  'Newest',
  'Abstract',
  'Digital Art',
  'Landscapes',
  'Minimalist',
  'Mixed Media',
  'Oil & Acrylic',
  'Photography',
  'Pop Culture',
  'Portraits',
  'Sculpture',
  'Street Art',
  'Watercolor',
] as const;

type GalleryCard = {
  id: string;
  title: string;
  artworkCount: number;
  category: typeof filterTabs[number];
  href: string;
};

function safeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'card';
}

export default function GalleriesPage() {
  const [activeFilter, setActiveFilter] = useState<typeof filterTabs[number]>('Featured');

  const { data: community, isLoading, error } = useApi(
    () => api.marketplace.communityOverview(40),
    [],
  );

  const cards = useMemo(() => {
    const featured: GalleryCard[] = (community?.top_artists ?? []).map((artist) => ({
      id: `featured-${artist.artist_id}`,
      title: `${artist.artist_name} Collection`,
      artworkCount: artist.active_listings || 0,
      category: 'Featured',
      href: `/discover?${new URLSearchParams({ q: artist.artist_name }).toString()}`,
    }));

    const popular: GalleryCard[] = (community?.tiers ?? []).map((tier) => ({
      id: `popular-${safeKey(tier.tier)}`,
      title: `${tier.tier || 'Unknown'} Editions`,
      artworkCount: tier.count || 0,
      category: 'Popular',
      href: `/discover?${new URLSearchParams({ tier: tier.tier || '' }).toString()}`,
    }));

    const newest: GalleryCard[] = (community?.recent_activity ?? []).map((item) => ({
      id: `new-${item.listing_id || item.token_id}`,
      title: item.master_title || item.title || 'New Listing',
      artworkCount: 1,
      category: 'Newest',
      href: `/product?${new URLSearchParams({
        listing_id: item.listing_id || '',
        token_id: item.token_id || '',
      }).toString()}`,
    }));

    // Helper to build category cards from recent_activity by keyword matching
    const activity = community?.recent_activity ?? [];
    const byCategoryKeywords: Array<{
      category: typeof filterTabs[number];
      pattern: RegExp;
      fallbackTitle: string;
    }> = [
      { category: 'Abstract', pattern: /abstract|dream|surreal|cosmos/i, fallbackTitle: 'Abstract Study' },
      { category: 'Watercolor', pattern: /watercolor|watercolour|aquarelle|wash/i, fallbackTitle: 'Watercolor Work' },
      { category: 'Pop Culture', pattern: /pop|culture|comic|anime|cartoon|retro|neon|graffiti/i, fallbackTitle: 'Pop Culture Piece' },
      { category: 'Photography', pattern: /photo|photograph|lens|exposure|snapshot|camera/i, fallbackTitle: 'Photograph' },
      { category: 'Oil & Acrylic', pattern: /oil|acrylic|canvas|impasto|painted|painting/i, fallbackTitle: 'Painting' },
      { category: 'Digital Art', pattern: /digital|generative|pixel|render|3d|cyber|glitch|ai/i, fallbackTitle: 'Digital Artwork' },
      { category: 'Sculpture', pattern: /sculpt|bronze|marble|ceramic|clay|statue|carved|installation/i, fallbackTitle: 'Sculpture' },
      { category: 'Street Art', pattern: /street|urban|mural|stencil|spray|graffiti|banksy/i, fallbackTitle: 'Street Art' },
      { category: 'Portraits', pattern: /portrait|face|figure|bust|self|headshot|likeness/i, fallbackTitle: 'Portrait' },
      { category: 'Landscapes', pattern: /landscape|nature|mountain|ocean|sunset|horizon|scenic|vista/i, fallbackTitle: 'Landscape' },
      { category: 'Mixed Media', pattern: /mixed|collage|assemblage|textile|found|composite/i, fallbackTitle: 'Mixed Media' },
      { category: 'Minimalist', pattern: /minimal|geometric|clean|simple|monochrome|line art/i, fallbackTitle: 'Minimalist Work' },
    ];

    const categoryCards: GalleryCard[] = byCategoryKeywords.flatMap(({ category, pattern, fallbackTitle }) =>
      activity
        .filter((item) => pattern.test(item.master_title || item.title || ''))
        .map((item) => ({
          id: `${category.toLowerCase().replace(/\s+/g, '-')}-${item.listing_id || item.token_id}`,
          title: item.master_title || item.title || fallbackTitle,
          artworkCount: 1,
          category,
          href: `/product?${new URLSearchParams({
            listing_id: item.listing_id || '',
            token_id: item.token_id || '',
          }).toString()}`,
        })),
    );

    return [...featured, ...popular, ...newest, ...categoryCards];
  }, [community?.recent_activity, community?.tiers, community?.top_artists]);

  const filtered = useMemo(() => {
    return cards.filter((card) => card.category === activeFilter);
  }, [cards, activeFilter]);

  const displayCards = filtered.length > 0 ? filtered : cards;

  return (
    <div className="px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10 lg:py-14 max-w-7xl mx-auto">
      <h1 className="font-display text-[2.5rem] sm:text-[3rem] lg:text-[3.5rem] font-bold uppercase tracking-[0.15em] text-arc-text-1 mb-8">
        Galleries
      </h1>

      {error && (
        <div className="mb-6 px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      <div className="mb-10">
        <div className="flex flex-wrap gap-2">
          {filterTabs.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveFilter(tab)}
              className={`
                relative px-4 py-1.5 rounded-[var(--arc-radius-pill)] text-[0.8125rem] font-medium
                transition-all duration-[var(--arc-transition-fast)]
                ${
                  activeFilter === tab
                    ? 'bg-arc-bg-3 text-arc-text-1 shadow-card'
                    : 'text-arc-text-2 hover:text-arc-text-1 hover:bg-arc-bg-2'
                }
              `}
            >
              {tab}
              {activeFilter === tab && (
                <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-6 h-0.5 bg-arc-gold-1 rounded-full" />
              )}
            </button>
          ))}
        </div>
        <div className="mt-3 text-xs text-arc-text-3 tabular-nums font-mono">
          {displayCards.length} {displayCards.length === 1 ? 'gallery' : 'galleries'}
        </div>
      </div>

      {isLoading && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 lg:gap-5">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
            <div key={n} className="border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden bg-arc-bg-2 animate-pulse">
              <div className="aspect-[4/3] bg-arc-bg-3" />
              <div className="px-4 py-3.5">
                <div className="h-3 bg-arc-bg-3 rounded w-2/3" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!isLoading && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 lg:gap-5">
          {displayCards.map((gallery) => (
            <Link
              key={gallery.id}
              href={gallery.href}
              className="group block border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden bg-arc-bg-2 arc-surface hover:border-arc-gold-border hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
            >
              <div className="relative aspect-[4/3] bg-arc-bg-1 overflow-hidden">
                <div className="absolute inset-0 bg-gradient-to-t from-arc-black/60 via-arc-black/20 to-transparent z-10" />
                <div className="absolute inset-0 bg-gradient-to-br from-arc-bg-2 via-arc-bg-1 to-arc-bg-3 opacity-80" />
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-arc-gold-dim/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-[var(--arc-transition-slow)]" />
                <div className="absolute top-3 left-3 z-20 px-2 py-0.5 rounded-[var(--arc-radius-small)] text-[0.625rem] uppercase tracking-wider bg-arc-black/70 border border-arc-border-1 text-arc-text-2">
                  {gallery.category}
                </div>
                <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5 px-2.5 py-1 bg-arc-black/70 backdrop-blur-sm rounded-[var(--arc-radius-small)] text-[0.6875rem] text-arc-text-2">
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
                  </svg>
                  {gallery.artworkCount}
                </div>
              </div>

              <div className="px-4 py-3.5">
                <h3 className="text-[0.8125rem] font-semibold uppercase tracking-wider text-arc-text-2 group-hover:text-arc-gold-1 transition-colors duration-[var(--arc-transition-fast)]">
                  {gallery.title}
                </h3>
              </div>
            </Link>
          ))}
        </div>
      )}

      {!isLoading && displayCards.length === 0 && (
        <div className="text-center py-20">
          <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
            <svg className="w-8 h-8 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">No galleries found</h3>
          <p className="text-sm text-arc-text-2">Check back soon for new curated collections.</p>
        </div>
      )}
    </div>
  );
}
