'use client';

/**
 * EFOS Print Job Dashboard — Client Component
 *
 * Interactive dashboard for a single EFOS RIP job:
 *   - KPI cards: Status, Progress, Cache Hit Ratio, ETA
 *   - SVG sparkline charts: Dither MPix/s, Decode MiB/s, Cache Hit Ratio
 *   - Event feed table with event_type filter
 *   - Auto-refresh every 2.5s while job is active, stops on completed/failed
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { request } from '../../../shared/lib/api-client';
import ManifestPanel from './ManifestPanel';

// ── Types ────────────────────────────────────────────────────────

interface Progress {
  strips_done: number;
  strips_total: number;
  pct: number;
}

interface CacheKpis {
  hits: number;
  misses: number;
  hit_ratio: number;
}

interface RenderSnapshot {
  hash: string;
  sealed_at: string;
  snapshot: Record<string, unknown>;
}

interface KpisData {
  job_id: string;
  status: string;
  progress: Progress;
  eta_ms: number | null;
  cache: CacheKpis;
  render_snapshot: RenderSnapshot | null;
}

interface StripRateEntry {
  ty: number;
  at: string;
  decode_mib_per_s: number | null;
  dither_mpix_per_s: number | null;
  cache_hit_ratio: number | null;
}

interface StripEvent {
  event_id: string;
  job_id: string;
  event_type: string;
  at: string;
  by: string | null;
  details_json: string | null;
}

interface EfosPrintJobDashboardProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
  className?: string;
}

// Terminal statuses — stop auto-refresh
const TERMINAL = new Set(['completed', 'failed', 'canceled']);

// ── SVG Sparkline ────────────────────────────────────────────────

function Sparkline({
  data,
  label,
  unit,
  color = '#D6B15E',
}: {
  data: (number | null)[];
  label: string;
  unit: string;
  color?: string;
}) {
  const width = 320;
  const height = 80;
  const padding = 4;

  const values = data.filter((v): v is number => v !== null);
  if (values.length < 2) {
    return (
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
        <div className="text-sm text-arc-text-2 mb-1">{label}</div>
        <div className="text-arc-text-3 text-xs">Awaiting data...</div>
      </div>
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const points = values.map((v, i) => {
    const x = padding + (i / (values.length - 1)) * (width - 2 * padding);
    const y = height - padding - ((v - min) / range) * (height - 2 * padding);
    return `${x},${y}`;
  });

  const last = values[values.length - 1];

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
      <div className="flex justify-between items-center mb-2">
        <div className="text-sm text-arc-text-2">{label}</div>
        <div className="text-sm font-mono text-arc-text-1">
          {last.toFixed(1)} {unit}
        </div>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" style={{ height: 60 }}>
        <polyline
          points={points.join(' ')}
          fill="none"
          stroke={color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

// ── KPI Card ─────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: string;
}) {
  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
      <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-1">{label}</div>
      <div className={`text-2xl font-bold ${accent ?? 'text-arc-text-1'}`}>{value}</div>
      {sub && <div className="text-xs text-arc-text-3 mt-1">{sub}</div>}
    </div>
  );
}

// ── Main Dashboard Component ─────────────────────────────────────

export default function EfosPrintJobDashboard({
  autoRefresh = true,
  refreshInterval = 2500,
  className = '',
}: EfosPrintJobDashboardProps) {
  const [jobIdInput, setJobIdInput] = useState('');
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [kpis, setKpis] = useState<KpisData | null>(null);
  const [rates, setRates] = useState<StripRateEntry[]>([]);
  const [events, setEvents] = useState<StripEvent[]>([]);
  const [eventsTotal, setEventsTotal] = useState(0);
  const [eventFilter, setEventFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Fetch Helpers ──────────────────────────────────────

  const fetchData = useCallback(async (jobId: string) => {
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';

      const [kpisRes, ratesRes, eventsRes] = await Promise.all([
        fetch(`${baseUrl}/v1/efos/admin/kpis?job_id=${encodeURIComponent(jobId)}`),
        fetch(`${baseUrl}/v1/efos/admin/strip-rates?job_id=${encodeURIComponent(jobId)}`),
        fetch(
          `${baseUrl}/v1/efos/admin/strip-events?job_id=${encodeURIComponent(jobId)}` +
          `&limit=50${eventFilter ? `&event_type=${encodeURIComponent(eventFilter)}` : ''}`,
        ),
      ]);

      if (!kpisRes.ok) {
        const errBody = await kpisRes.json().catch(() => ({}));
        throw new Error(errBody.reason || `HTTP ${kpisRes.status}`);
      }

      const kpisBody = await kpisRes.json();
      const ratesBody = ratesRes.ok ? await ratesRes.json() : { data: { series: [] } };
      const eventsBody = eventsRes.ok ? await eventsRes.json() : { data: { events: [], total: 0 } };

      setKpis(kpisBody.data);
      setRates(ratesBody.data?.series ?? []);
      setEvents(eventsBody.data?.events ?? []);
      setEventsTotal(eventsBody.data?.total ?? 0);
      setError(null);
    } catch (err: unknown) {
      setError((err as Error).message || 'Failed to fetch data');
    } finally {
      setLoading(false);
    }
  }, [eventFilter]);

  // ── Auto-Refresh ───────────────────────────────────────

  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    if (!activeJobId || !autoRefresh) return;

    // Stop auto-refresh if job is terminal
    if (kpis && TERMINAL.has(kpis.status)) return;

    timerRef.current = setInterval(() => {
      fetchData(activeJobId);
    }, refreshInterval);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [activeJobId, autoRefresh, refreshInterval, kpis?.status, fetchData]);

  // ── Submit Handler ─────────────────────────────────────

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = jobIdInput.trim();
    if (!trimmed) return;
    setLoading(true);
    setActiveJobId(trimmed);
    fetchData(trimmed);
  };

  // ── Format Helpers ─────────────────────────────────────

  function formatEta(ms: number | null): string {
    if (ms === null) return '--';
    if (ms < 1000) return `${ms}ms`;
    const secs = Math.round(ms / 1000);
    if (secs < 60) return `${secs}s`;
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    return `${mins}m ${remSecs}s`;
  }

  function statusColor(status: string): string {
    switch (status) {
      case 'completed': return 'text-arc-success';
      case 'failed': return 'text-arc-danger';
      case 'canceled': return 'text-arc-warning';
      default: return 'text-arc-info';
    }
  }

  function cacheColor(ratio: number): string {
    if (ratio >= 0.8) return 'text-arc-success';
    if (ratio >= 0.5) return 'text-arc-warning';
    return 'text-arc-danger';
  }

  // ── Render ─────────────────────────────────────────────

  return (
    <div className={`space-y-8 ${className}`}>
      {/* Job ID Input */}
      <form onSubmit={handleSubmit} className="flex gap-3">
        <input
          type="text"
          value={jobIdInput}
          onChange={(e) => setJobIdInput(e.target.value)}
          placeholder="Enter Job ID..."
          className="flex-1 px-4 py-3 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder-arc-text-3 font-mono focus:outline-none focus:border-arc-gold-1"
        />
        <button
          type="submit"
          disabled={loading || !jobIdInput.trim()}
          className="px-6 py-3 bg-arc-gold-1 text-arc-black font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-50 transition-colors"
        >
          {loading ? 'Loading...' : 'View'}
        </button>
      </form>

      {/* Error */}
      {error && (
        <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] p-4">
          <span className="text-arc-danger font-semibold">Error: </span>
          <span className="text-arc-danger">{error}</span>
        </div>
      )}

      {/* Dashboard Content */}
      {kpis && (
        <>
          {/* KPI Cards Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard
              label="Status"
              value={kpis.status.toUpperCase()}
              accent={statusColor(kpis.status)}
              sub={kpis.render_snapshot ? `Snapshot: ${kpis.render_snapshot.hash.slice(0, 12)}...` : undefined}
            />
            <KpiCard
              label="Progress"
              value={`${kpis.progress.pct}%`}
              sub={`${kpis.progress.strips_done} / ${kpis.progress.strips_total} strips`}
            />
            <KpiCard
              label="Cache Hit"
              value={`${(kpis.cache.hit_ratio * 100).toFixed(1)}%`}
              accent={cacheColor(kpis.cache.hit_ratio)}
              sub={`${kpis.cache.hits} hits / ${kpis.cache.misses} misses`}
            />
            <KpiCard
              label="ETA"
              value={formatEta(kpis.eta_ms)}
              sub={kpis.eta_ms !== null ? 'trimmed-mean estimate' : 'insufficient data'}
            />
          </div>

          {/* Progress Bar */}
          <div className="bg-arc-bg-2 rounded-full h-3 overflow-hidden border border-arc-border-1">
            <div
              className="h-full bg-arc-gold-1 transition-all duration-500 rounded-full"
              style={{ width: `${kpis.progress.pct}%` }}
            />
          </div>

          {/* Sparkline Charts */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Sparkline
              data={rates.map((r) => r.dither_mpix_per_s)}
              label="Dither Throughput"
              unit="MPix/s"
              color="#D6B15E"
            />
            <Sparkline
              data={rates.map((r) => r.decode_mib_per_s)}
              label="Decode Throughput"
              unit="MiB/s"
              color="#4A7FB5"
            />
            <Sparkline
              data={rates.map((r) => r.cache_hit_ratio !== null ? r.cache_hit_ratio * 100 : null)}
              label="Cache Hit Ratio"
              unit="%"
              color="#2D8A5E"
            />
          </div>

          {/* Render Snapshot Info */}
          {kpis.render_snapshot && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
              <div className="flex justify-between items-center mb-2">
                <div className="text-sm font-semibold text-arc-text-1">Render Snapshot v2</div>
                <div className="text-xs text-arc-text-3">
                  Sealed {new Date(kpis.render_snapshot.sealed_at).toLocaleString()}
                </div>
              </div>
              <div className="font-mono text-xs text-arc-text-2 break-all">
                {kpis.render_snapshot.hash}
              </div>
            </div>
          )}

          {/* Print Manifest Panel — shown when job has an active ID */}
          {activeJobId && (
            <ManifestPanel jobId={activeJobId} />
          )}

          {/* Event Feed */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
            <div className="flex justify-between items-center px-5 py-3 bg-arc-bg-1 border-b border-arc-border-1">
              <h3 className="font-semibold text-arc-text-1">
                Strip Events
                <span className="text-xs text-arc-text-3 ml-2">({eventsTotal} total)</span>
              </h3>
              <input
                type="text"
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                placeholder="Filter by type..."
                className="px-3 py-1.5 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder-arc-text-3 font-mono focus:outline-none focus:border-arc-gold-1 w-48"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-arc-border-1">
                    <th className="text-left px-4 py-2 text-arc-text-3 font-medium">Time</th>
                    <th className="text-left px-4 py-2 text-arc-text-3 font-medium">Type</th>
                    <th className="text-left px-4 py-2 text-arc-text-3 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((evt) => {
                    let details: Record<string, unknown> = {};
                    try { details = evt.details_json ? JSON.parse(evt.details_json) : {}; } catch { /* */ }
                    return (
                      <tr key={evt.event_id} className="border-b border-arc-border-1 hover:bg-arc-bg-1 transition-colors">
                        <td className="px-4 py-2 text-arc-text-2 font-mono text-xs whitespace-nowrap">
                          {new Date(evt.at).toLocaleTimeString()}
                        </td>
                        <td className="px-4 py-2">
                          <span className="px-2 py-0.5 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1">
                            {evt.event_type}
                          </span>
                        </td>
                        <td className="px-4 py-2 text-arc-text-2 font-mono text-xs truncate max-w-[400px]">
                          {Object.entries(details)
                            .map(([k, v]) => `${k}=${typeof v === 'number' ? (v as number).toFixed(2) : v}`)
                            .join('  ')}
                        </td>
                      </tr>
                    );
                  })}
                  {events.length === 0 && (
                    <tr>
                      <td colSpan={3} className="px-4 py-8 text-center text-arc-text-3">
                        No events{eventFilter ? ` matching "${eventFilter}"` : ''}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Auto-refresh indicator */}
          {autoRefresh && !TERMINAL.has(kpis.status) && (
            <div className="text-center text-xs text-arc-text-3">
              Auto-refreshing every {(refreshInterval / 1000).toFixed(1)}s
            </div>
          )}
          {kpis && TERMINAL.has(kpis.status) && (
            <div className="text-center text-xs text-arc-text-3">
              Job {kpis.status} — auto-refresh stopped
            </div>
          )}
        </>
      )}

      {/* Empty state */}
      {!kpis && !loading && !error && (
        <div className="text-center py-16 text-arc-text-3">
          Enter a Job ID above to view the dashboard
        </div>
      )}
    </div>
  );
}
