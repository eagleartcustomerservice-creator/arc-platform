'use client';

import { useState, useCallback, useMemo } from 'react';

/* ── Static event data (production would fetch from API) ── */
type EventStatus = 'upcoming' | 'live' | 'past';

interface EventItem {
  id: string;
  title: string;
  date: string;
  endDate: string;
  location: string;
  venue: string;
  type: 'Exhibition' | 'Conference' | 'Virtual' | 'Residency' | 'Workshop';
  description: string;
  featured: boolean;
  attendees?: number;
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
    attendees: 1240,
  },
  {
    id: 'digital-frontiers',
    title: 'Digital Frontiers Summit',
    date: '2025-06-10',
    endDate: '2025-06-12',
    location: 'London, UK',
    venue: 'Tate Modern \u2014 Turbine Hall',
    type: 'Conference',
    description: 'A three-day summit exploring the intersection of physical art, digital authentication, and blockchain provenance.',
    featured: true,
    attendees: 860,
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
    attendees: 3200,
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
    attendees: 2100,
  },
  {
    id: 'provenance-workshop',
    title: 'Provenance & Authentication Workshop',
    date: '2026-01-20',
    endDate: '2026-01-21',
    location: 'Virtual',
    venue: 'ARC Academy',
    type: 'Workshop',
    description: 'Hands-on workshop covering fingerprinting, chain-of-custody documentation, and ARC Trust Protocol.',
    featured: false,
    attendees: 480,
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
    attendees: 12,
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
    attendees: 1580,
  },
  {
    id: 'arc-tokyo-2026',
    title: 'ARC Tokyo',
    date: '2026-05-15',
    endDate: '2026-05-19',
    location: 'Tokyo, Japan',
    venue: 'Mori Art Museum',
    type: 'Exhibition',
    description: 'ARC expands to Asia-Pacific with a landmark show featuring 30 artists bridging traditional and digital media.',
    featured: true,
    attendees: 0,
  },
  {
    id: 'emerging-voices',
    title: 'Emerging Voices Panel',
    date: '2026-04-10',
    endDate: '2026-04-10',
    location: 'Berlin, Germany',
    venue: 'KW Institute',
    type: 'Conference',
    description: 'Panel discussion on the next generation of authenticated art. Featuring five ARC resident alumni.',
    featured: false,
    attendees: 0,
  },
];

const FILTER_TABS = ['All', 'Upcoming', 'Past'] as const;
const TYPE_FILTERS = ['All Types', 'Exhibition', 'Conference', 'Virtual', 'Workshop', 'Residency'] as const;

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

const statusColor = (status: string) => {
  switch (status) {
    case 'upcoming': return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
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
    case 'Workshop':
      return 'M4.26 10.147a60.438 60.438 0 00-.491 6.347A48.627 48.627 0 0112 20.904a48.627 48.627 0 018.232-4.41 60.46 60.46 0 00-.491-6.347m-15.482 0a50.57 50.57 0 00-2.658-.813A59.905 59.905 0 0112 3.493a59.902 59.902 0 0110.399 5.84c-.896.248-1.783.52-2.658.814m-15.482 0A50.697 50.697 0 0112 13.489a50.702 50.702 0 017.74-3.342M6.75 15a.75.75 0 100-1.5.75.75 0 000 1.5zm0 0v-3.675A55.378 55.378 0 0112 8.443m-7.007 11.55A5.981 5.981 0 006.75 15.75v-1.5';
    case 'Residency':
      return 'M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25';
    default:
      return 'M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5';
  }
};

const typeColor = (type: string) => {
  switch (type) {
    case 'Exhibition': return 'text-purple-400';
    case 'Conference': return 'text-sky-400';
    case 'Virtual': return 'text-emerald-400';
    case 'Workshop': return 'text-amber-400';
    case 'Residency': return 'text-rose-400';
    default: return 'text-arc-text-3';
  }
};

export default function EventsPage() {
  const [timeFilter, setTimeFilter] = useState<string>('All');
  const [typeFilter, setTypeFilter] = useState<string>('All Types');
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const eventsWithStatus = useMemo(
    () => EVENTS.map((event) => ({ ...event, status: getEventStatus(event) })),
    [],
  );

  const filtered = eventsWithStatus.filter((event) => {
    const matchesTime =
      timeFilter === 'All' ||
      (timeFilter === 'Upcoming' && (event.status === 'upcoming' || event.status === 'live')) ||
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

  const upcomingCount = eventsWithStatus.filter((e) => e.status === 'upcoming' || e.status === 'live').length;
  const totalAttendees = eventsWithStatus.reduce((sum, e) => sum + (e.attendees ?? 0), 0);
  const locations = new Set(eventsWithStatus.map((e) => e.location)).size;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-lg font-bold text-arc-text-1">Events</h1>
        <p className="text-sm text-arc-text-3 mt-0.5">
          Exhibitions, conferences, workshops, and community gatherings across the ARC Universe
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Upcoming', value: upcomingCount },
          { label: 'Attendees', value: totalAttendees.toLocaleString() },
          { label: 'Locations', value: locations },
        ].map((stat) => (
          <div key={stat.label} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 px-4 py-3 text-center">
            <p className="text-lg font-semibold font-mono tabular-nums text-arc-text-1">{stat.value}</p>
            <p className="text-[0.625rem] uppercase tracking-[0.08em] text-arc-text-3 mt-0.5">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3">
        <div className="flex gap-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setTimeFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                timeFilter === tab
                  ? 'bg-arc-gold-dim text-arc-gold-1'
                  : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="ml-auto px-2.5 py-1.5 text-xs bg-arc-bg-2 border border-arc-border-1 rounded-lg text-arc-text-1 focus:border-arc-gold-1 focus:outline-none"
        >
          {TYPE_FILTERS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {/* Featured Event */}
      {filtered.some((e) => e.featured && e.status === 'upcoming') && (
        <div className="rounded-xl bg-gradient-to-br from-arc-bg-2 via-arc-bg-3/50 to-arc-bg-2 border border-arc-gold-border p-6">
          {filtered
            .filter((e) => e.featured && e.status === 'upcoming')
            .slice(0, 1)
            .map((event) => (
              <div key={event.id}>
                <div className="flex items-center gap-2 mb-2">
                  <span className={`px-2 py-0.5 text-[0.5625rem] font-semibold uppercase tracking-wider rounded border ${statusColor(event.status)}`}>
                    {event.status}
                  </span>
                  <span className={`text-[0.625rem] uppercase tracking-wider ${typeColor(event.type)}`}>
                    {event.type}
                  </span>
                </div>
                <h2 className="text-xl font-bold text-arc-text-1 tracking-tight mb-1.5">
                  {event.title}
                </h2>
                <p className="text-sm text-arc-text-2 mb-3 leading-relaxed">
                  {event.description}
                </p>
                <div className="flex flex-wrap gap-4 text-xs text-arc-text-3">
                  <span className="flex items-center gap-1.5">
                    <svg className="w-3.5 h-3.5 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                    </svg>
                    {formatDateRange(event.date, event.endDate)}
                  </span>
                  <span className="flex items-center gap-1.5">
                    <svg className="w-3.5 h-3.5 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                    </svg>
                    {event.venue}, {event.location}
                  </span>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* Events List */}
      {filtered.length > 0 ? (
        <div className="space-y-3">
          {filtered.map((event) => (
            <div
              key={event.id}
              className="group rounded-xl border border-arc-border-1 bg-arc-bg-1 overflow-hidden hover:border-arc-border-2 transition-all"
            >
              <div className="flex items-start gap-4 p-4">
                {/* Type icon */}
                <div className="w-10 h-10 rounded-lg bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center shrink-0 mt-0.5">
                  <svg className={`w-5 h-5 ${typeColor(event.type)}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={typeIcon(event.type)} />
                  </svg>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-[0.875rem] font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors truncate">
                      {event.title}
                    </h3>
                    <span className={`shrink-0 px-1.5 py-0.5 text-[0.5625rem] font-semibold uppercase tracking-wider rounded border ${statusColor(event.status)}`}>
                      {event.status}
                    </span>
                  </div>

                  <p className="text-xs text-arc-text-3 line-clamp-1 mb-2">
                    {event.description}
                  </p>

                  <div className="flex items-center gap-3 text-[0.6875rem] text-arc-text-3">
                    <span className="flex items-center gap-1">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
                      </svg>
                      {formatDateRange(event.date, event.endDate)}
                    </span>
                    <span className="flex items-center gap-1">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                      </svg>
                      {event.location}
                    </span>
                    {event.type && (
                      <span className={`text-[0.625rem] ${typeColor(event.type)}`}>{event.type}</span>
                    )}
                    {(event.attendees ?? 0) > 0 && (
                      <span className="flex items-center gap-1 ml-auto">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={1.5}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
                        </svg>
                        {(event.attendees ?? 0).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-16">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-arc-bg-2 flex items-center justify-center">
            <svg className="w-7 h-7 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold text-arc-text-1 mb-1">No events found</h3>
          <p className="text-xs text-arc-text-3">
            {timeFilter !== 'All' ? `No ${timeFilter.toLowerCase()} events. Try a different filter.` : 'Check back soon for upcoming events.'}
          </p>
        </div>
      )}

      {/* Newsletter */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-5 text-center">
        <h3 className="text-sm font-bold text-arc-text-1 mb-1">Stay in the Loop</h3>
        <p className="text-xs text-arc-text-3 mb-3">
          Get notified about upcoming exhibitions, drops, and community events.
        </p>
        {subscribed ? (
          <div className="flex items-center justify-center gap-2 text-emerald-400 text-xs font-medium">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
              className="flex-1 px-3 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-l-lg text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
            />
            <button
              type="button"
              onClick={handleSubscribe}
              className="px-4 py-2 bg-arc-gold-1 text-arc-bg-1 rounded-r-lg text-sm font-semibold hover:bg-arc-gold-2 transition-colors"
            >
              Notify Me
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
