'use client';

import { useEffect, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import type { ControlTowerSummary } from '@arc/shared/lib/types';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { LiveActivityFeed } from '../components/LiveActivityFeed';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Types ─────────────────────────────────────────────────── */

interface HealthCheck {
  ok: boolean;
  latency_ms?: number;
  provider?: string;
}

interface HealthResponse {
  ok: boolean;
  status: string;
  checks?: Record<string, HealthCheck>;
}

/* ── Accent colors ─────────────────────────────────────────── */
const CYAN = '#00e5ff';
const YELLOW = '#f5c842';

/* ── Helpers ───────────────────────────────────────────────── */

function stateColor(state: string): string {
  if (state === 'completed' || state === 'delivered') return 'bg-arc-success shadow-[0_0_6px_var(--arc-success)]';
  if (state === 'failed' || state === 'cancelled') return 'bg-arc-danger shadow-[0_0_6px_var(--arc-danger)]';
  return 'bg-arc-warning shadow-[0_0_6px_var(--arc-warning)]';
}

function trendPolyline(data: Array<{ count: number }>, width: number, height: number, pad = 10): string {
  if (data.length === 0) return '';
  const maxCount = Math.max(...data.map((d) => d.count), 1);
  const stepX = data.length > 1 ? (width - pad * 2) / (data.length - 1) : 0;
  return data
    .map((d, i) => {
      const x = pad + i * stepX;
      const y = pad + (1 - d.count / maxCount) * (height - pad * 2);
      return `${x},${y}`;
    })
    .join(' ');
}

function formatUsd(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  return `$${amount.toFixed(2)}`;
}

/* ── Sub-components ────────────────────────────────────────── */

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center py-32" role="status">
      <svg
        className="h-8 w-8 animate-spin text-[#b17ce3]"
        xmlns="http://www.w3.org/2000/svg"
        fill="none"
        viewBox="0 0 24 24"
        aria-hidden="true"
      >
        <circle
          className="opacity-25"
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeWidth="3"
        />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
        />
      </svg>
      <span className="sr-only">Loading dashboard data</span>
    </div>
  );
}

function PanelShell({
  title,
  rightLabel,
  children,
}: {
  title: string;
  rightLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#b17ce3]">
          {title}
        </h2>
        {rightLabel && (
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            {rightLabel}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

/* ── Panel 1: Ecosystem Overview ───────────────────────────── */

function EcosystemOverview({ summary }: { summary: ControlTowerSummary | null }) {
  const ecosystem = summary?.panels.ecosystem_health;
  const marketplace = summary?.panels.marketplace_ops;
  const printFulfillment = summary?.panels.print_fulfillment;
  const chain = summary?.panels.arc_coin_blockchain;

  const kpis = [
    { value: ecosystem?.people_created_today ?? 0, label: 'PEOPLE CREATED TODAY' },
    { value: ecosystem?.masters_pending_certification ?? 0, label: 'MASTERS PENDING CERTIFICATION' },
    { value: marketplace?.marketplace_orders_today ?? 0, label: 'MARKETPLACE ORDERS TODAY' },
    { value: marketplace?.active_listings ?? 0, label: 'ACTIVE LISTINGS' },
    { value: printFulfillment?.print_queue_active ?? 0, label: 'PRINT QUEUE ACTIVE' },
    { value: chain?.financial_transactions_today.count ?? 0, label: 'FINANCIAL TX TODAY' },
  ];

  return (
    <PanelShell title="Ecosystem Overview">
      <div className="grid grid-cols-3 gap-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 text-center">
            <p className="text-2xl font-bold tabular-nums font-display" style={{ color: CYAN }}>
              {kpi.value.toLocaleString()}
            </p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
              {kpi.label}
            </p>
          </div>
        ))}
      </div>
    </PanelShell>
  );
}

/* ── Panel 2: Top Selling Artworks ─────────────────────────── */

function TopSellingArtworks({ summary }: { summary: ControlTowerSummary | null }) {
  const items = summary?.panels.marketplace_ops.top_selling ?? [];
  const maxSales = Math.max(...items.map((a) => a.sales_count), 1);

  return (
    <PanelShell title="Top Selling Artworks">
      {items.length === 0 ? (
        <p className="text-sm text-arc-text-3 py-6 text-center">No sales data yet</p>
      ) : (
        <ol className="space-y-3">
          {items.map((artwork, i) => (
            <li key={artwork.title} className="flex items-center gap-3">
              <span className="w-5 text-right text-xs font-mono tabular-nums text-arc-text-3">
                {i + 1}
              </span>
              <div className="w-36 shrink-0 truncate">
                <span className="text-sm font-medium text-arc-text-1 block truncate">{artwork.title}</span>
                <span className="text-[10px] text-arc-text-3 block truncate">{artwork.artist}</span>
              </div>
              <div className="flex-1 h-3 bg-arc-bg-3 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(artwork.sales_count / maxSales) * 100}%`,
                    backgroundColor: YELLOW,
                  }}
                />
              </div>
              <span className="text-xs tabular-nums text-arc-text-3 shrink-0">
                {artwork.sales_count}
              </span>
            </li>
          ))}
        </ol>
      )}
    </PanelShell>
  );
}

/* ── Panel 3: Global TV Displays ───────────────────────────── */

function GlobalTVDisplays({ summary }: { summary: ControlTowerSummary | null }) {
  const arcTv = summary?.panels.arc_tv;

  return (
    <PanelShell title="Global TV Displays">
      <div className="relative aspect-[16/9] bg-arc-bg-3 rounded-[var(--arc-radius-small)] overflow-hidden">
        {/* Dark map placeholder with subtle gradient and gold overlay */}
        <div className="absolute inset-0 bg-gradient-to-br from-arc-bg-3 via-arc-bg-2 to-arc-bg-3" />
        <div className="absolute inset-0 bg-gradient-to-t from-transparent to-[#00e5ff]/8 opacity-30" />

        {/* Faint grid lines to suggest geography */}
        <svg className="absolute inset-0 w-full h-full opacity-10" viewBox="0 0 400 225" preserveAspectRatio="none">
          <line x1="0" y1="56" x2="400" y2="56" stroke={CYAN} strokeWidth="0.5" />
          <line x1="0" y1="112" x2="400" y2="112" stroke={CYAN} strokeWidth="0.5" />
          <line x1="0" y1="168" x2="400" y2="168" stroke={CYAN} strokeWidth="0.5" />
          <line x1="100" y1="0" x2="100" y2="225" stroke={CYAN} strokeWidth="0.5" />
          <line x1="200" y1="0" x2="200" y2="225" stroke={CYAN} strokeWidth="0.5" />
          <line x1="300" y1="0" x2="300" y2="225" stroke={CYAN} strokeWidth="0.5" />
        </svg>

        {/* Display node dots */}
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 400 225">
          <circle cx="90" cy="80" r="3" fill={YELLOW} opacity="0.9" />
          <circle cx="110" cy="95" r="2" fill={YELLOW} opacity="0.7" />
          <circle cx="75" cy="105" r="2" fill={YELLOW} opacity="0.6" />
          <circle cx="210" cy="70" r="3" fill={YELLOW} opacity="0.9" />
          <circle cx="225" cy="80" r="2" fill={YELLOW} opacity="0.7" />
          <circle cx="195" cy="85" r="2" fill={YELLOW} opacity="0.6" />
          <circle cx="320" cy="90" r="3" fill={YELLOW} opacity="0.9" />
          <circle cx="340" cy="100" r="2.5" fill={YELLOW} opacity="0.8" />
          <circle cx="300" cy="105" r="2" fill={YELLOW} opacity="0.6" />
          <circle cx="130" cy="155" r="2" fill={YELLOW} opacity="0.6" />
          <circle cx="345" cy="165" r="2" fill={YELLOW} opacity="0.6" />
          <line x1="90" y1="80" x2="210" y2="70" stroke={CYAN} strokeWidth="0.5" opacity="0.2" />
          <line x1="210" y1="70" x2="320" y2="90" stroke={CYAN} strokeWidth="0.5" opacity="0.2" />
          <line x1="90" y1="80" x2="320" y2="90" stroke={CYAN} strokeWidth="0.3" opacity="0.1" />
        </svg>

        {/* KPI overlay */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <p className="text-2xl font-bold font-display" style={{ color: CYAN }}>
              {arcTv?.active_subscriptions_with_arc_tv ?? 0}
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mt-1">
              Active Subscriptions
            </p>
            <p className="text-xs text-arc-text-3 mt-2">
              {arcTv?.plans_with_arc_tv ?? 0} plans include ARC TV
            </p>
          </div>
        </div>
      </div>
    </PanelShell>
  );
}

/* ── Panel 4: Print Fulfillment ────────────────────────────── */

function PrintFulfillment({ summary }: { summary: ControlTowerSummary | null }) {
  const pf = summary?.panels.print_fulfillment;
  const trend = pf?.print_trend_7d ?? [];
  const byState = pf?.print_queue_by_state ?? [];
  const points = trendPolyline(trend, 300, 150);

  return (
    <PanelShell title="Print Fulfillment">
      {/* 7-day trend chart */}
      <div className="aspect-[2/1] bg-arc-bg-3 rounded-[var(--arc-radius-small)] overflow-hidden mb-4 relative">
        <svg className="w-full h-full" viewBox="0 0 300 150" preserveAspectRatio="none">
          <line x1="0" y1="37.5" x2="300" y2="37.5" stroke="var(--arc-border-1)" strokeWidth="0.5" />
          <line x1="0" y1="75" x2="300" y2="75" stroke="var(--arc-border-1)" strokeWidth="0.5" />
          <line x1="0" y1="112.5" x2="300" y2="112.5" stroke="var(--arc-border-1)" strokeWidth="0.5" />
          {points && (
            <>
              <polyline
                fill="none"
                stroke={CYAN}
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={points}
              />
              <polygon
                fill={CYAN}
                opacity="0.08"
                points={`${points} 290,140 10,140`}
              />
            </>
          )}
        </svg>
        <div className="absolute top-2 left-3 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
          Prints / 7 Days
        </div>
      </div>

      {/* Print queue by state */}
      <div className="border border-arc-border-1 rounded-[var(--arc-radius-small)] overflow-hidden">
        <div className="grid grid-cols-3 gap-0 border-b border-arc-border-1 bg-arc-bg-3 px-3 py-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">State</span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">Count</span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 text-right">Status</span>
        </div>
        {byState.length === 0 ? (
          <div className="px-3 py-3 text-sm text-arc-text-3 text-center">No print jobs</div>
        ) : (
          byState.map((row) => (
            <div key={row.state} className="grid grid-cols-3 gap-0 px-3 py-2.5 border-b last:border-b-0 border-arc-border-1">
              <span className="text-sm font-medium text-arc-text-1 capitalize">{row.state}</span>
              <span className="text-sm tabular-nums text-arc-text-2">{row.count}</span>
              <div className="flex items-center justify-end">
                <span className={`inline-block h-2.5 w-2.5 rounded-full ${stateColor(row.state ?? '')}`} />
              </div>
            </div>
          ))
        )}
      </div>
    </PanelShell>
  );
}

/* ── Panel 5: Licensing Contracts ──────────────────────────── */

function LicensingContracts({ summary }: { summary: ControlTowerSummary | null }) {
  const lic = summary?.panels.licensing_enterprise;
  const activeCount = lic?.active_count ?? 0;
  const pendingCount = lic?.pending_count ?? 0;
  const total = activeCount + pendingCount || 1;
  const byStatus = lic?.licenses_by_status ?? [];

  return (
    <PanelShell title="Licensing Contracts">
      {/* Active vs Pending stacked bar */}
      <div className="bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-4 mb-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
            Active vs Pending
          </span>
          <span className="text-xs tabular-nums text-arc-text-2">
            {activeCount + pendingCount} total
          </span>
        </div>
        <div className="h-4 bg-arc-bg-2 rounded-full overflow-hidden flex">
          <div
            className="h-full rounded-l-full"
            style={{ width: `${(activeCount / total) * 100}%`, backgroundColor: CYAN }}
          />
          <div
            className="h-full"
            style={{ width: `${(pendingCount / total) * 100}%`, backgroundColor: YELLOW }}
          />
        </div>
        <div className="flex items-center gap-4 mt-2">
          <span className="flex items-center gap-1.5 text-[10px] text-arc-text-3">
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: CYAN }} />
            Active ({activeCount})
          </span>
          <span className="flex items-center gap-1.5 text-[10px] text-arc-text-3">
            <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: YELLOW }} />
            Pending ({pendingCount})
          </span>
        </div>
      </div>

      {/* Licenses by status */}
      <div>
        <h3 className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-2">
          By Status
        </h3>
        {byStatus.length === 0 ? (
          <p className="text-sm text-arc-text-3 text-center py-2">No licenses</p>
        ) : (
          <ul className="space-y-2">
            {byStatus.map((entry) => (
              <li key={entry.status} className="flex items-center justify-between text-sm text-arc-text-2">
                <span className="flex items-center gap-2">
                  <span className="inline-block h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: YELLOW }} />
                  <span className="capitalize">{entry.status}</span>
                </span>
                <span className="tabular-nums font-medium">{entry.count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PanelShell>
  );
}

/* ── Panel 6: ARC Coin Metrics ─────────────────────────────── */

function ArcCoinMetrics({ summary }: { summary: ControlTowerSummary | null }) {
  const chain = summary?.panels.arc_coin_blockchain;
  const txToday = chain?.financial_transactions_today.count ?? 0;
  const amountUsd = chain?.financial_transactions_today.amount_usd ?? 0;
  const blockchainEvents = chain?.blockchain_events_today ?? 0;
  const trend = chain?.tx_trend_7d ?? [];
  const sparkPoints = trendPolyline(trend, 200, 24, 2);

  // Donut: proportion of today's blockchain events vs financial transactions
  const donutTotal = txToday + blockchainEvents || 1;
  const txPercent = Math.round((txToday / donutTotal) * 100);
  const circumference = 2 * Math.PI * 54;
  const filledLength = (txPercent / 100) * circumference;
  const emptyLength = circumference - filledLength;

  return (
    <PanelShell title="ARC Coin Metrics" rightLabel={`${blockchainEvents} chain events`}>
      <div className="flex items-center gap-6">
        {/* Donut chart */}
        <div className="relative shrink-0">
          <svg width="128" height="128" viewBox="0 0 128 128">
            <circle cx="64" cy="64" r="54" fill="none" stroke="var(--arc-bg-3)" strokeWidth="10" />
            <circle
              cx="64"
              cy="64"
              r="54"
              fill="none"
              stroke={CYAN}
              strokeWidth="10"
              strokeDasharray={`${filledLength} ${emptyLength}`}
              strokeDashoffset={circumference / 4}
              strokeLinecap="round"
              transform="rotate(-90 64 64)"
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-bold font-display" style={{ color: CYAN }}>{txToday}</span>
            <span className="text-[9px] text-arc-text-3 uppercase">TX Today</span>
          </div>
        </div>

        {/* Metrics text */}
        <div className="flex-1 space-y-3">
          <div>
            <p className="text-2xl font-bold text-arc-text-1 font-display">{formatUsd(amountUsd)}</p>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
              Transaction Volume Today
            </p>
          </div>

          {/* Sparkline from tx_trend_7d */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1">
              7-Day Transactions
            </p>
            <svg className="w-full h-6" viewBox="0 0 200 24" preserveAspectRatio="none">
              {sparkPoints ? (
                <polyline
                  fill="none"
                  stroke={YELLOW}
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={sparkPoints}
                />
              ) : (
                <line x1="0" y1="12" x2="200" y2="12" stroke="var(--arc-border-1)" strokeWidth="0.5" />
              )}
            </svg>
          </div>
        </div>
      </div>
    </PanelShell>
  );
}

/* ── Page ──────────────────────────────────────────────────── */

export default function ControlTower() {
  const [summary, setSummary] = useState<ControlTowerSummary | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchDashboard = async () => {
    try {
      const [summaryRes, healthRes] = await Promise.allSettled([
        api.admin.controlTower(),
        api.health.ready(),
      ]);

      setSummary(
        summaryRes.status === 'fulfilled' ? summaryRes.value : null,
      );
      setHealth(
        healthRes.status === 'fulfilled' ? healthRes.value : null,
      );
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Enable auto-refresh every 30 seconds
  const { lastRefresh, isPaused, pause, resume } = useAutoRefresh(
    fetchDashboard,
    { interval: 30000 }
  );

  useEffect(() => {
    fetchDashboard();
  }, []);

  if (isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      {/* ── Page header ──────────────────────────────── */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">
            ARC Dashboard
          </h1>
          <p className="mt-1 text-sm text-arc-text-3">
            Platform-wide overview and system status
          </p>
        </div>

        <div className="flex items-center gap-3">
          {health && (
            <div
              className="flex items-center gap-2 rounded-[var(--arc-radius-pill)] border border-arc-border-1 bg-arc-bg-2 px-3.5 py-1.5"
              role="status"
              aria-label={`System status: ${health.status || 'Unknown'}`}
            >
              <span
                className={`inline-block h-2.5 w-2.5 rounded-full ${
                  health.ok
                    ? 'bg-arc-success shadow-[0_0_6px_var(--arc-success)]'
                    : 'bg-arc-danger shadow-[0_0_6px_var(--arc-danger)]'
                }`}
              />
              <span className="text-sm font-medium text-arc-text-2">
                {health.status || 'Unknown'}
              </span>
            </div>
          )}

          <button
            onClick={isPaused ? resume : pause}
            className="text-sm font-medium text-arc-text-3 hover:text-arc-text-1 px-3 py-1.5 rounded-[var(--arc-radius-small)] hover:bg-arc-bg-2 transition-colors"
            title={isPaused ? 'Resume auto-refresh' : 'Pause auto-refresh'}
          >
            {isPaused ? '▶️ Auto-refresh paused' : '🔄 Auto-refreshing'}
          </button>
        </div>
      </header>

      {/* ── 6-panel dashboard grid ───────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Row 1 */}
        <EcosystemOverview summary={summary} />
        <TopSellingArtworks summary={summary} />

        {/* Row 2 */}
        <GlobalTVDisplays summary={summary} />
        <PrintFulfillment summary={summary} />

        {/* Row 3 */}
        <LicensingContracts summary={summary} />
        <ArcCoinMetrics summary={summary} />
      </div>

      {/* ── Live Activity Feed ──────────────────────── */}
      <LiveActivityFeed maxItems={8} refreshInterval={15000} />
    </div>
  );
}
