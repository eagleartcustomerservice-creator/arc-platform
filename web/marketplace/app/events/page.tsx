'use client';

import Link from 'next/link';
import { useState, useCallback, useMemo } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Static event data (production would fetch from API) ── */
type EventStatus = 'upcoming' | 'live' | 'past';

interface EventItem {
  id: string;
  title: string;
  date: string;
  endDate: string;
  location: string;
  venue: string;
  type: 'Exhibition' | 'Conference' | 'Virtual' | 'Residency';
  description: string;
  featured: boolean;
}

const EVENTS: EventItem[] = [
  {
    id: 'arc-genesis-2025',
    title: 'ARC Genesis Exhibition',
    date: '2025-03-15',
    endDate: '2025-03-20',
    location: 'New York, NY',
    venue: 'Chelsea Gallery District',
    type: 'Exhibition',
    description: 'The inaugural ARC exhibition showcasing 50 authenticated masterworks from founding artists.',
    featured: true,
  },
  {
    id: 'digital-frontiers',
    title: 'Digital Frontiers',
    date: '2025-06-10',
    endDate: '2025-06-12',
    location: 'London, UK',
    venue: 'Tate Modern \u2014 Turbine Hall',
    type: 'Conference',
    description: 'A three-day summit exploring the intersection of physical art, digital authentication, and blockchain provenance.',
    featured: true,
  },
  {
    id: 'collector-preview-summer',
    title: 'Summer Collector Preview',
    date: '2025-07-22',
    endDate: '2025-07-22',
    location: 'Virtual',
    venue: 'ARC Live Stream',
    type: 'Virtual',
    description: 'Exclusive preview of upcoming limited editions with artist Q&A sessions.',
    featured: false,
  },
  {
    id: 'arc-miami-2025',
    title: 'ARC Miami',
    date: '2025-12-03',
    endDate: '2025-12-07',
    location: 'Miami, FL',
    venue: 'Design District',
    type: 'Exhibition',
    description: "ARC's flagship presence during Miami Art Week. Live minting, collector meetups, and new artist debuts.",
    featured: true,
  },
  {
    id: 'artist-residency-spring',
    title: 'Spring Artist Residency',
    date: '2026-03-01',
    endDate: '2026-04-30',
    location: 'Santa Fe, NM',
    venue: 'ARC Studio',
    type: 'Residency',
    description: 'Two-month residency program for emerging artists. Applications open January 2026.',
    featured: false,
  },
  {
    id: 'collector-circle-q1',
    title: 'Collector Circle \u2014 Q1 Meeting',
    date: '2026-02-15',
    endDate: '2026-02-15',
    location: 'Virtual',
    venue: 'ARC Live Stream',
    type: 'Virtual',
    description: 'Quarterly community gathering for ARCCoin holders. Market insights and upcoming drop previews.',
    featured: false,
  },
];

const FILTER_TABS = ['All', 'Upcoming', 'Past'] as const;
const TYPE_FILTERS = ['All Types', 'Exhibition', 'Conference', 'Virtual', 'Residency'] as const;

function formatDate(dateStr: string): string {
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateRange(start: string, end: string): string {
  if (start === end) return formatDate(start);
  const s = new Date(start + 'T00:00:00');
  const e = new Date(end + 'T00:00:00');
  if (s.getMonth() === e.getMonth() && s.getFullYear() === e.getFullYear()) {
    return `${s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}\u2013${e.getDate()}, ${e.getFullYear()}`;
  }
  return `${formatDate(start)} \u2013 ${formatDate(end)}`;
}

function getEventStatus(event: Pick<EventItem, 'date' | 'endDate'>): EventStatus {
  const now = Date.now();
  const start = new Date(`${event.date}T00:00:00`).getTime();
  const end = new Date(`${event.endDate}T23:59:59`).getTime();

  if (Number.isNaN(start) || Number.isNaN(end)) return 'upcoming';
  if (now < start) return 'upcoming';
  if (now > end) return 'past';
  return 'live';
}

function formatDateTime(ts: string): string {
  const parsed = new Date(ts);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function EventsPage() {
  const [timeFilter, setTimeFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All Types');
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const {
    data: community,
    isLoading: communityLoading,
    error: communityError,
  } = useApi(() => api.marketplace.communityOverview(10), []);

  const eventsWithStatus = useMemo(
    () => EVENTS.map((event) => ({ ...event, status: getEventStatus(event) })),
    [],
  );

  const filtered = eventsWithStatus.filter((event) => {
    const matchesTime =
      timeFilter === 'All' ||
      (timeFilter === 'Upcoming' && event.status === 'upcoming') ||
      (timeFilter === 'Past' && event.status === 'past');
    const matchesType = typeFilter === 'All Types' || event.type === typeFilter;
    return matchesTime && matchesType;
  });

  const handleSubscribe = useCallback(() => {
    if (email && email.includes('@')) {
      setSubscribed(true);
      setEmail('');
    }
  }, [email]);

  const liveActivity = community?.recent_activity ?? [];

  const statusColor = (status: string) => {
    switch (status) {
      case 'upcoming': return 'text-arc-success bg-arc-success/10 border-arc-success/20';
      case 'live': return 'text-arc-gold-1 bg-arc-gold-dim border-arc-gold-border';
      case 'past': return 'text-arc-text-3 bg-arc-bg-3 border-arc-border-1';
      default: return 'text-arc-text-3 bg-arc-bg-3 border-arc-border-1';
    }
  };

  const typeIcon = (type: string) => {
    switch (type) {
      case 'Exhibition':
        return 'M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z';
      case 'Conference':
        return 'M18 18.72a9.094 9.094 0 003.741-.479 3 3 0 00-4.682-2.72m.94 3.198l.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0112 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 016 18.719m12 0a5.971 5.971 0 00-.941-3.197m0 0A5.995 5.995 0 0012 12.75a5.995 5.995 0 00-5.058 2.772m0 0a3 3 0 00-4.681 2.72 8.986 8.986 0 003.74.477m.94-3.197a5.971 5.971 0 00-.94 3.197M15 6.75a3 3 0 11-6 0 3 3 0 016 0zm6 3a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0zm-13.5 0a2.25 2.25 0 11-4.5 0 2.25 2.25 0 014.5 0z';
      case 'Virtual':
        return 'M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0V12a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 12V5.25';
      case 'Residency':
        return 'M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25';
      default:
        return 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-10">
      {/* ── Page Header ───────────────────────────────── */}
      <header className="mb-8">
        <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight">
          Live Events
        </h1>
        <p className="text-sm text-arc-text-2 mt-1">
          Exhibitions, conferences, and community gatherings from the ARC Universe
        </p>
      </header>

      {communityError && (
        <div className="mb-6 px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {communityError}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { label: 'Active Listings', value: String(community?.metrics?.active_listings ?? 0) },
          { label: 'Sales (30d)', value: String(community?.metrics?.recent_sales_30d ?? 0) },
          { label: 'Volume (30d)', value: `$${(community?.metrics?.sales_volume_30d_usd ?? 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}` },
          { label: 'Top Artists', value: String(community?.top_artists?.length ?? 0) },
        ].map((card) => (
          <div key={card.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] uppercase tracking-[0.06em] text-arc-text-3">{card.label}</p>
            <p className="mt-2 text-xl font-semibold font-mono tabular-nums text-arc-text-1">
              {communityLoading ? '...' : card.value}
            </p>
          </div>
        ))}
      </div>

      {/* ── Filters ───────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row gap-4 mb-8">
        <div className="flex gap-1 overflow-x-auto pb-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setTimeFilter(tab)}
              className={`px-4 py-2 text-sm font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] whitespace-nowrap ${
                timeFilter === tab
                  ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                  : 'text-arc-text-2 hover:bg-arc-bg-3 hover:text-arc-text-1 border border-transparent'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none"
        >
          {TYPE_FILTERS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {/* ── Featured Event ────────────────────────────── */}
      {filtered.length > 0 && filtered.some((e) => e.featured && e.status === 'upcoming') && (
        <div className="mb-10">
          {filtered
            .filter((e) => e.featured && e.status === 'upcoming')
            .slice(0, 1)
            .map((event) => (
              <div
                key={event.id}
                className="rounded-[var(--arc-radius-card)] bg-gradient-to-br from-arc-bg-2 via-arc-bg-3 to-arc-bg-2 border border-arc-gold-border p-8 sm:p-10"
              >
                <div className="flex flex-col sm:flex-row gap-6">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-3">
                      <span className={`px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wider rounded-[var(--arc-radius-small)] border ${statusColor(event.status)}`}>
                        {event.status}
                      </span>
                      <span className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider">
                        {event.type}
                      </span>
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-arc-text-1 tracking-tight mb-2">
                      {event.title}
                    </h2>
                    <p className="text-sm text-arc-text-2 mb-4 max-w-xl">
                      {event.description}
                    </p>
                    <div className="flex flex-wrap gap-4 text-sm text-arc-text-2">
                      <span className="flex items-center gap-1.5">
                        <svg className="w-4 h-4 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                        </svg>
                        {formatDateRange(event.date, event.endDate)}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <svg className="w-4 h-4 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                        </svg>
                        {event.location}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-end">
                    <div className="w-32 h-32 rounded-[var(--arc-radius-card)] bg-arc-bg-1 border border-arc-border-1 flex items-center justify-center">
                      <svg className="w-12 h-12 text-arc-gold-1 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d={typeIcon(event.type)} />
                      </svg>
                    </div>
                  </div>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* ── Events Grid ──────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((event) => (
          <div
            key={event.id}
            className="group bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden hover:border-arc-border-2 hover:shadow-card-hover transition-all duration-[var(--arc-transition-base)]"
          >
            {/* Date banner */}
            <div className="bg-arc-bg-1 px-5 py-3 flex items-center justify-between border-b border-arc-border-1">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-[var(--arc-radius-small)] bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
                  <svg className="w-5 h-5 text-arc-text-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={typeIcon(event.type)} />
                  </svg>
                </div>
                <div>
                  <p className="text-[0.75rem] font-medium text-arc-text-1">{event.type}</p>
                  <p className="text-[0.6875rem] text-arc-text-3">{event.location}</p>
                </div>
              </div>
              <span className={`px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wider rounded-[var(--arc-radius-small)] border ${statusColor(event.status)}`}>
                {event.status}
              </span>
            </div>

            {/* Content */}
            <div className="p-5">
              <h3 className="text-[0.9375rem] font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors mb-2">
                {event.title}
              </h3>
              <p className="text-[0.8125rem] text-arc-text-2 leading-relaxed line-clamp-2 mb-4">
                {event.description}
              </p>

              <div className="flex items-center justify-between pt-3 border-t border-arc-border-1">
                <span className="text-[0.75rem] text-arc-text-3">
                  {formatDateRange(event.date, event.endDate)}
                </span>
                {event.venue && (
                  <span className="text-[0.6875rem] text-arc-text-3 truncate ml-2">
                    {event.venue}
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Empty state ───────────────────────────────── */}
      {filtered.length === 0 && (
        <div className="text-center py-20">
          <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center">
            <svg className="w-8 h-8 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
            </svg>
          </div>
          <h3 className="text-lg font-semibold text-arc-text-1 mb-2">No events found</h3>
          <p className="text-sm text-arc-text-2">
            {timeFilter !== 'All' ? `No ${timeFilter.toLowerCase()} events. Try a different filter.` : 'Check back soon for upcoming events.'}
          </p>
        </div>
      )}

      <section className="mt-14">
        <div className="flex items-end justify-between mb-4">
          <h2 className="font-display text-xl font-bold text-arc-text-1 tracking-tight">
            Live Marketplace Activity
          </h2>
          <p className="text-xs text-arc-text-3">Real-time listing stream</p>
        </div>

        {communityLoading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="h-24 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
            ))}
          </div>
        )}

        {!communityLoading && liveActivity.length === 0 && (
          <div className="text-sm text-arc-text-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            No recent activity yet.
          </div>
        )}

        {!communityLoading && liveActivity.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {liveActivity.slice(0, 6).map((item) => (
              <Link
                key={item.listing_id || item.token_id}
                href={`/product?${new URLSearchParams({
                  listing_id: item.listing_id || '',
                  token_id: item.token_id || '',
                }).toString()}`}
                className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 hover:border-arc-border-2 transition-colors"
              >
                <p className="text-sm font-semibold text-arc-text-1 truncate">
                  {item.master_title || item.title || 'Untitled'}
                </p>
                <p className="text-xs text-arc-text-3 mt-1 truncate">
                  {item.artist_name || 'Unknown Artist'} • {item.tier || 'Edition'}
                </p>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="text-arc-text-3">{formatDateTime(item.listed_at)}</span>
                  <span className="font-mono text-arc-gold-1">${((item.price_cents || 0) / 100).toFixed(2)}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* ── Newsletter CTA ────────────────────────────── */}
      <section className="mt-16 text-center rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 p-8">
        <h3 className="font-display text-lg font-bold text-arc-text-1 mb-2">
          Stay in the Loop
        </h3>
        <p className="text-sm text-arc-text-2 mb-4">
          Get notified about upcoming exhibitions, drops, and community events.
        </p>
        {subscribed ? (
          <div className="flex items-center justify-center gap-2 text-arc-success text-sm font-medium">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            You&apos;re subscribed! We&apos;ll keep you posted.
          </div>
        ) : (
          <div className="flex max-w-sm mx-auto">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSubscribe()}
              placeholder="you@example.com"
              className="flex-1 px-4 py-2.5 text-sm bg-arc-bg-1 border border-arc-border-1 rounded-l-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
            />
            <button
              type="button"
              onClick={handleSubscribe}
              className="px-5 py-2.5 bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border rounded-r-[var(--arc-radius-button)] text-sm font-semibold hover:bg-arc-gold-1 hover:text-arc-black transition-all duration-[var(--arc-transition-fast)]"
            >
              Notify Me
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
