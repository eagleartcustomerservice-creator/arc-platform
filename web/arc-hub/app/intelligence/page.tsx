'use client';

import { useState, useEffect, useCallback } from 'react';
import type { SignalDimension } from '../../lib/culturalSignalTypes';
import { DIMENSION_LABELS } from '../../lib/culturalSignalTypes';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
const DIMENSIONS: SignalDimension[] = ['overall', 'exhibition', 'quality', 'community', 'institutional', 'market'];

export default function IntelligencePage() {
  const [dimension, setDimension] = useState<SignalDimension>('overall');
  const [trends, setTrends] = useState<any[]>([]);
  const [insights, setInsights] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const token = localStorage.getItem('arc_access_token');
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const [tRes, iRes, sRes] = await Promise.all([
        fetch(`${API_BASE}/v1/hub/intelligence/trends?dimension=${dimension}&period=daily&limit=30`, { headers }),
        fetch(`${API_BASE}/v1/hub/intelligence/insights?limit=20`, { headers }),
        fetch(`${API_BASE}/v1/hub/intelligence/stats`, { headers }),
      ]);
      const [tJson, iJson, sJson] = await Promise.all([tRes.json(), iRes.json(), sRes.json()]);
      if (tJson.ok) setTrends(tJson.data);
      if (iJson.ok) setInsights(iJson.data);
      if (sJson.ok) setStats(sJson.data);
    } catch { /* ignore */ } finally { setIsLoading(false); }
  }, [dimension]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Cultural Intelligence</h1>
        <p className="text-sm text-arc-text-3 mt-1">Trend analysis, predictive signals, and comparative cultural insights.</p>
      </div>

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: 'Scored Assets', value: stats.scored_assets },
            { label: 'Trend Snapshots', value: stats.trend_snapshots },
            { label: 'Insights', value: stats.total_insights },
            { label: 'Avg Score', value: stats.avg_cultural_score },
          ].map((item) => (
            <div key={item.label} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-4 text-center">
              <p className="text-lg font-bold text-arc-text-1">{item.value}</p>
              <p className="text-[0.625rem] text-arc-text-3 uppercase tracking-wide mt-0.5">{item.label}</p>
            </div>
          ))}
        </div>
      )}

      {/* Dimension tabs */}
      <div className="flex gap-1 p-1 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 w-fit flex-wrap">
        {DIMENSIONS.map((d) => (
          <button
            key={d}
            onClick={() => setDimension(d)}
            className={[
              'px-3 py-1.5 rounded-[var(--arc-radius-small)] text-xs font-medium transition-all',
              dimension === d
                ? 'bg-arc-gold-dim text-arc-gold-1 shadow-sm'
                : 'text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3',
            ].join(' ')}
          >
            {DIMENSION_LABELS[d] ?? d}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Trends */}
        <div>
          <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Trend History</h2>
          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-10 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-card)] animate-pulse" />
              ))}
            </div>
          ) : trends.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-arc-text-3">No trend data yet.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {trends.map((t: any) => (
                <div key={t.trend_id} className="flex items-center justify-between rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3">
                  <span className="text-xs text-arc-text-2">{t.period_start}</span>
                  <span className="text-xs text-arc-text-3">{t.asset_count} assets</span>
                  <span className="text-sm font-semibold text-arc-gold-1">{Math.round(t.avg_score)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Insights */}
        <div>
          <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Cultural Insights</h2>
          {insights.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-arc-text-3">No insights generated yet.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {insights.map((ins: any) => (
                <div key={ins.insight_id} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-3">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center px-2 py-0.5 text-[0.625rem] font-semibold rounded-full bg-arc-gold-dim text-arc-gold-1">
                      {ins.insight_type.replace('_', ' ')}
                    </span>
                    <span className="text-xs text-arc-text-3">{Math.round(ins.confidence * 100)}% confidence</span>
                  </div>
                  <p className="text-sm text-arc-text-1 mt-1">{ins.title}</p>
                  {ins.description && <p className="text-xs text-arc-text-3 mt-0.5">{ins.description}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
