/**
 * Usage Reports — license utilization analytics
 */

'use client';

const USAGE_DATA = [
  { scope: 'Print', count: 127, revenue_cents: 4850000, trend: '+12%' },
  { scope: 'Display', count: 84, revenue_cents: 2340000, trend: '+8%' },
  { scope: 'Commercial', count: 45, revenue_cents: 6720000, trend: '+23%' },
  { scope: 'Editorial', count: 62, revenue_cents: 1890000, trend: '+5%' },
  { scope: 'Digital', count: 203, revenue_cents: 3150000, trend: '+31%' },
];

const TERRITORIES = [
  { region: 'North America', licenses: 187, pct: 36 },
  { region: 'Europe', licenses: 156, pct: 30 },
  { region: 'Asia Pacific', licenses: 98, pct: 19 },
  { region: 'Latin America', licenses: 42, pct: 8 },
  { region: 'Middle East & Africa', licenses: 38, pct: 7 },
];

export default function UsagePage() {
  return (
    <div className="p-10">
      <div className="mb-8">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Usage Reports</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">License Utilization</h1>
        <p className="text-sm text-arc-text-2 mt-2 max-w-xl">
          Monitor license usage across scopes, territories, and time periods.
        </p>
      </div>

      {/* By scope */}
      <h3 className="text-lg font-semibold text-arc-text-1 mb-4">By License Scope</h3>
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] overflow-hidden mb-10">
        <div className="grid grid-cols-4 px-5 py-2 border-b border-arc-border-1 text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
          <div>Scope</div>
          <div className="text-right">Active Licenses</div>
          <div className="text-right">Revenue</div>
          <div className="text-right">Trend</div>
        </div>
        {USAGE_DATA.map((row) => (
          <div key={row.scope} className="grid grid-cols-4 px-5 py-3 border-b border-arc-border-1 last:border-0 items-center">
            <div className="text-sm font-medium text-arc-text-1">{row.scope}</div>
            <div className="text-sm text-arc-text-1 text-right tabular-nums">{row.count}</div>
            <div className="text-sm text-arc-text-1 text-right tabular-nums">${(row.revenue_cents / 100).toLocaleString()}</div>
            <div className="text-sm text-arc-success text-right font-medium">{row.trend}</div>
          </div>
        ))}
      </div>

      {/* By territory */}
      <h3 className="text-lg font-semibold text-arc-text-1 mb-4">By Territory</h3>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {TERRITORIES.map((t) => (
          <div key={t.region} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-5">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-semibold text-arc-text-1">{t.region}</div>
              <div className="text-xs font-bold text-arc-purple-1">{t.pct}%</div>
            </div>
            <div className="w-full h-1.5 bg-arc-bg-3 rounded-full overflow-hidden">
              <div className="h-full bg-arc-purple-1 rounded-full" style={{ width: `${t.pct}%` }} />
            </div>
            <div className="text-xs text-arc-text-3 mt-2">{t.licenses} active licenses</div>
          </div>
        ))}
      </div>
    </div>
  );
}
