'use client';

import { useState, useCallback } from 'react';
import { LineChart, type SeriesPoint } from '@arc/shared/components/Chart';
import { api } from '@arc/shared/lib/api-client';

interface TrendSeries {
  entityId: string;
  scoreType: string;
  points: SeriesPoint[];
  color: string;
}

const SCORE_TYPES = ['momentum', 'liquidity', 'confidence', 'demand'];
const SERIES_COLORS = ['var(--arc-gold-1)', 'var(--arc-info)', 'var(--arc-success)', 'var(--arc-warning)'];

interface TrendExplorerProps {
  defaultEntityId?: string;
  timeWindow: string;
}

export function TrendExplorer({ defaultEntityId, timeWindow }: TrendExplorerProps) {
  const [entityInput, setEntityInput] = useState(defaultEntityId ?? '');
  const [scoreType, setScoreType] = useState('momentum');
  const [series, setSeries] = useState<TrendSeries[]>([]);
  const [loading, setLoading] = useState(false);

  const days = timeWindow === '7d' ? 7 : timeWindow === '90d' ? 90 : timeWindow === '1y' ? 365 : 30;

  const addSeries = useCallback(async () => {
    const eid = entityInput.trim();
    if (!eid) return;

    // Prevent duplicates
    if (series.some((s) => s.entityId === eid && s.scoreType === scoreType)) return;

    setLoading(true);
    try {
      const result = await api.cortex.marketTrends(eid, scoreType, days);
      const data = result as Record<string, unknown>;
      const points: SeriesPoint[] = ((data?.trends ?? data?.data ?? []) as Array<Record<string, unknown>>).map((p, idx) => ({
        x: idx,
        y: (p.score as number ?? p.value as number ?? 0) * 100,
        label: (p.date as string ?? p.timestamp as string ?? '').slice(5, 10),
      }));

      setSeries((prev) => [
        ...prev,
        {
          entityId: eid,
          scoreType,
          points,
          color: SERIES_COLORS[prev.length % SERIES_COLORS.length],
        },
      ]);
    } catch { /* ignore */ }
    setLoading(false);
  }, [entityInput, scoreType, days, series]);

  const removeSeries = useCallback((index: number) => {
    setSeries((prev) => prev.filter((_, i) => i !== index));
  }, []);

  return (
    <div className="rounded-[var(--arc-radius-panel)] border border-arc-border-1 bg-arc-bg-2/60 p-4 h-full flex flex-col">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Trend Explorer</h3>

      {/* Controls */}
      <div className="flex gap-2 mb-4">
        <input
          type="text"
          value={entityInput}
          onChange={(e) => setEntityInput(e.target.value)}
          placeholder="Entity ID"
          className="flex-1 rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-3 py-1.5 text-xs text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
          onKeyDown={(e) => { if (e.key === 'Enter') addSeries(); }}
        />
        <select
          value={scoreType}
          onChange={(e) => setScoreType(e.target.value)}
          className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-3 px-2 py-1.5 text-xs text-arc-text-1 focus:border-arc-gold-border focus:outline-none"
        >
          {SCORE_TYPES.map((t) => (
            <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
          ))}
        </select>
        <button
          onClick={addSeries}
          disabled={loading || !entityInput.trim()}
          className="shrink-0 rounded-[var(--arc-radius-button)] border border-arc-gold-border bg-arc-gold-dim px-3 py-1.5 text-[10px] font-semibold text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-bg-1 transition-colors disabled:opacity-40"
        >
          {loading ? '...' : 'Add'}
        </button>
      </div>

      {/* Active series tags */}
      {series.length > 0 && (
        <div className="flex gap-2 mb-3 flex-wrap">
          {series.map((s, i) => (
            <span
              key={`${s.entityId}-${s.scoreType}`}
              className="inline-flex items-center gap-1 rounded-[var(--arc-radius-pill)] border border-arc-border-1 bg-arc-bg-3 px-2 py-0.5"
            >
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: s.color }} />
              <span className="text-[10px] text-arc-text-2">{s.entityId.slice(0, 8)} · {s.scoreType}</span>
              <button
                onClick={() => removeSeries(i)}
                className="text-[10px] text-arc-text-3 hover:text-arc-danger ml-1"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Chart */}
      <div className="flex-1 min-h-0">
        {series.length > 0 ? (
          <LineChart
            series={series.map((s) => ({
              name: `${s.entityId.slice(0, 8)} · ${s.scoreType}`,
              data: s.points,
              color: s.color,
            }))}
            height={220}
            showDots
            showGrid
          />
        ) : (
          <div className="flex items-center justify-center h-full">
            <p className="text-xs text-arc-text-3">Add an entity to explore trends</p>
          </div>
        )}
      </div>
    </div>
  );
}
