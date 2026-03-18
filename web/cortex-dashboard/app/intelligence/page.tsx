'use client';

import { useState, useEffect } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { usePolling } from '../../hooks/usePolling';
import { useEventStream } from '../../hooks/useEventStream';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

type Tab = 'aix' | 'market' | 'intake';

export default function IntelligencePage() {
  const [tab, setTab] = useState<Tab>('aix');

  const tabs: { key: Tab; label: string }[] = [
    { key: 'aix', label: 'AIx Scores' },
    { key: 'market', label: 'Market' },
    { key: 'intake', label: 'Intake Pipeline' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Intelligence Hub</h1>
        <p className="mt-1 text-sm text-arc-text-3">Authenticity scoring, market intelligence, and intake pipeline</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-arc-border-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={[
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px',
              tab === t.key
                ? 'border-arc-gold-1 text-arc-gold-1'
                : 'border-transparent text-arc-text-3 hover:text-arc-text-1',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'aix' && <AixTab />}
      {tab === 'market' && <MarketTab />}
      {tab === 'intake' && <IntakeTab />}
    </div>
  );
}

/* ── AIx Scores Tab ────────────────────────────────────── */
function AixTab() {
  const [masterId, setMasterId] = useState('');
  const [score, setScore] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [computing, setComputing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLookup = async () => {
    const id = masterId.trim();
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [scoreRes, histRes] = await Promise.all([
        api.cortex.authenticityScore(id),
        api.cortex.authenticityHistory(id, 20),
      ]);
      setScore(scoreRes?.score ?? scoreRes);
      setHistory(histRes?.history ?? histRes?.scores ?? []);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Lookup failed');
    } finally {
      setLoading(false);
    }
  };

  const handleCompute = async () => {
    const id = masterId.trim();
    if (!id) return;
    setComputing(true);
    setError(null);
    try {
      const res = await api.cortex.authenticityCompute(id);
      setScore(res?.score ?? res);
      // Refresh history
      const histRes = await api.cortex.authenticityHistory(id, 20);
      setHistory(histRes?.history ?? histRes?.scores ?? []);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Compute failed');
    } finally {
      setComputing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input
          type="text"
          value={masterId}
          onChange={(e) => setMasterId(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
          placeholder="Enter master_id..."
          className="flex-1 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
        />
        <button
          onClick={handleLookup}
          disabled={loading || !masterId.trim()}
          className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
        >
          {loading ? 'Loading...' : 'Lookup'}
        </button>
        <button
          onClick={handleCompute}
          disabled={computing || !masterId.trim()}
          className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-bg-2 text-arc-text-1 border border-arc-border-1 hover:bg-arc-bg-3 transition-colors disabled:opacity-40"
        >
          {computing ? 'Computing...' : 'Compute Fresh'}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] text-sm text-arc-danger">{error}</div>
      )}

      {score && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">AIx Score</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KpiCard label="Overall" value={score.overall_score?.toFixed(1) ?? score.aix_score?.toFixed(1) ?? '-'} />
            <KpiCard label="Provenance" value={score.provenance_score?.toFixed(1) ?? '-'} />
            <KpiCard label="Technical" value={score.technical_score?.toFixed(1) ?? '-'} />
            <KpiCard label="Market" value={score.market_score?.toFixed(1) ?? '-'} />
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Score History</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
                  <th className="pb-2 pr-4">Date</th>
                  <th className="pb-2 pr-4">Overall</th>
                  <th className="pb-2 pr-4">Provenance</th>
                  <th className="pb-2 pr-4">Technical</th>
                  <th className="pb-2">Market</th>
                </tr>
              </thead>
              <tbody>
                {history.map((h: any, i: number) => (
                  <tr key={i} className="border-b border-arc-border-1 last:border-b-0">
                    <td className="py-2 pr-4 text-xs text-arc-text-3">{h.computed_at ? new Date(h.computed_at).toLocaleDateString() : '-'}</td>
                    <td className="py-2 pr-4 font-mono font-semibold text-arc-gold-1">{h.overall_score?.toFixed(1) ?? h.aix_score?.toFixed(1) ?? '-'}</td>
                    <td className="py-2 pr-4 font-mono text-arc-text-2">{h.provenance_score?.toFixed(1) ?? '-'}</td>
                    <td className="py-2 pr-4 font-mono text-arc-text-2">{h.technical_score?.toFixed(1) ?? '-'}</td>
                    <td className="py-2 font-mono text-arc-text-2">{h.market_score?.toFixed(1) ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Market Tab ────────────────────────────────────────── */
function MarketTab() {
  const { data: topArtists } = usePolling(() => api.cortex.marketTopArtists(10), 30000);
  const { data: mostLiquid } = usePolling(() => api.cortex.marketMostLiquid(10), 30000);

  const [entityId, setEntityId] = useState('');
  const [scoreType, setScoreType] = useState('momentum');
  const [days, setDays] = useState(30);
  const [trends, setTrends] = useState<any>(null);
  const [loadingTrends, setLoadingTrends] = useState(false);

  const handleTrends = async () => {
    if (!entityId.trim()) return;
    setLoadingTrends(true);
    try {
      const res = await api.cortex.marketTrends(entityId.trim(), scoreType, days);
      setTrends(res);
    } catch {
      setTrends(null);
    } finally {
      setLoadingTrends(false);
    }
  };

  const artists: any[] = topArtists?.scores ?? topArtists?.artists ?? [];
  const liquid: any[] = mostLiquid?.scores ?? mostLiquid?.artworks ?? [];

  return (
    <div className="space-y-6">
      {/* Leaderboards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Artists */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Top Artists</h2>
          {artists.length === 0 ? (
            <p className="text-sm text-arc-text-3">No data</p>
          ) : (
            <div className="space-y-1">
              {artists.map((a: any, i: number) => (
                <div key={a.entity_id ?? i} className="flex items-center justify-between py-1.5 px-2 border-b border-arc-border-1 last:border-b-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-arc-text-3 w-5">{i + 1}.</span>
                    <span className="text-sm text-arc-text-1 font-mono truncate max-w-[200px]">{a.entity_id ?? a.person_id}</span>
                  </div>
                  <span className="text-sm font-mono font-semibold text-arc-gold-1">{a.score?.toFixed(1) ?? a.momentum?.toFixed(1) ?? '-'}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Most Liquid */}
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Most Liquid</h2>
          {liquid.length === 0 ? (
            <p className="text-sm text-arc-text-3">No data</p>
          ) : (
            <div className="space-y-1">
              {liquid.map((a: any, i: number) => (
                <div key={a.entity_id ?? i} className="flex items-center justify-between py-1.5 px-2 border-b border-arc-border-1 last:border-b-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-arc-text-3 w-5">{i + 1}.</span>
                    <span className="text-sm text-arc-text-1 font-mono truncate max-w-[200px]">{a.entity_id ?? a.master_id}</span>
                  </div>
                  <span className="text-sm font-mono font-semibold text-arc-gold-1">{a.score?.toFixed(1) ?? a.liquidity?.toFixed(1) ?? '-'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Trends Lookup */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Trends Lookup</h2>
        <div className="flex gap-2 flex-wrap">
          <input
            type="text"
            value={entityId}
            onChange={(e) => setEntityId(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleTrends()}
            placeholder="Entity ID..."
            className="flex-1 min-w-[200px] bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
          />
          <select
            value={scoreType}
            onChange={(e) => setScoreType(e.target.value)}
            className="bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-2.5 text-sm text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
          >
            <option value="momentum">Momentum</option>
            <option value="liquidity">Liquidity</option>
            <option value="confidence">Confidence</option>
            <option value="demand">Demand</option>
          </select>
          <input
            type="number"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            min={1}
            max={365}
            className="w-20 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-2.5 text-sm text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
          />
          <button
            onClick={handleTrends}
            disabled={loadingTrends || !entityId.trim()}
            className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
          >
            {loadingTrends ? 'Loading...' : 'Get Trends'}
          </button>
        </div>

        {trends && (
          <div className="mt-4">
            <pre className="text-xs text-arc-text-2 overflow-x-auto max-h-48 bg-arc-bg-3 p-3 rounded-[var(--arc-radius-button)]">
              {JSON.stringify(trends, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Intake Pipeline Tab ───────────────────────────────── */
function IntakeTab() {
  const { data: pendingData, refresh: refreshPending } = usePolling(() => api.cortex.intakePending(), 5000);
  const { data: reviewData, refresh: refreshReview } = usePolling(() => api.cortex.intakeNeedsReview(), 5000);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { latest } = useEventStream();
  useEffect(() => {
    if (latest?.type === 'intake:updated') {
      refreshPending();
      refreshReview();
    }
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  const pending: any[] = pendingData?.runs ?? pendingData?.pending ?? [];
  const needsReview: any[] = reviewData?.runs ?? reviewData?.needs_review ?? [];

  const handleApprove = async (intakeId: string) => {
    setActionLoading(intakeId);
    setError(null);
    try {
      await api.cortex.intakeApprove(intakeId, 'dashboard_user');
      refreshPending();
      refreshReview();
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Approve failed');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (intakeId: string) => {
    setActionLoading(intakeId);
    setError(null);
    try {
      await api.cortex.intakeReject(intakeId, 'dashboard_user', 'Rejected from dashboard');
      refreshPending();
      refreshReview();
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Reject failed');
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4">
        <KpiCard label="Pending" value={pending.length} />
        <KpiCard label="Needs Review" value={needsReview.length} />
      </div>

      {error && (
        <div className="p-3 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] text-sm text-arc-danger">{error}</div>
      )}

      {/* Needs Review queue */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Needs Review ({needsReview.length})</h2>
        {needsReview.length === 0 ? (
          <p className="text-sm text-arc-text-3">No items need review</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
                  <th className="pb-2 pr-4">Intake ID</th>
                  <th className="pb-2 pr-4">Master</th>
                  <th className="pb-2 pr-4">Status</th>
                  <th className="pb-2 pr-4">Created</th>
                  <th className="pb-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {needsReview.map((item: any) => (
                  <tr key={item.intake_id} className="border-b border-arc-border-1 last:border-b-0">
                    <td className="py-2 pr-4 font-mono text-xs text-arc-text-3">{(item.intake_id ?? '').slice(0, 8)}</td>
                    <td className="py-2 pr-4 font-mono text-xs text-arc-text-2">{(item.master_id ?? '').slice(0, 8)}</td>
                    <td className="py-2 pr-4">
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-arc-warning/10 text-arc-warning border-arc-warning/20">
                        {item.status ?? 'needs_review'}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-xs text-arc-text-3">{item.created_at ? new Date(item.created_at).toLocaleDateString() : '-'}</td>
                    <td className="py-2 flex gap-2">
                      <button
                        onClick={() => handleApprove(item.intake_id)}
                        disabled={actionLoading === item.intake_id}
                        className="px-3 py-1 text-xs font-medium rounded bg-arc-success/10 text-arc-success border border-arc-success/20 hover:bg-arc-success/20 transition-colors disabled:opacity-40"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleReject(item.intake_id)}
                        disabled={actionLoading === item.intake_id}
                        className="px-3 py-1 text-xs font-medium rounded bg-arc-danger/10 text-arc-danger border border-arc-danger/20 hover:bg-arc-danger/20 transition-colors disabled:opacity-40"
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pending queue */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Pending ({pending.length})</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-arc-text-3">No pending intakes</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-arc-text-3 border-b border-arc-border-1">
                  <th className="pb-2 pr-4">Intake ID</th>
                  <th className="pb-2 pr-4">Master</th>
                  <th className="pb-2 pr-4">Status</th>
                  <th className="pb-2">Created</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((item: any) => (
                  <tr key={item.intake_id} className="border-b border-arc-border-1 last:border-b-0">
                    <td className="py-2 pr-4 font-mono text-xs text-arc-text-3">{(item.intake_id ?? '').slice(0, 8)}</td>
                    <td className="py-2 pr-4 font-mono text-xs text-arc-text-2">{(item.master_id ?? '').slice(0, 8)}</td>
                    <td className="py-2 pr-4">
                      <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border bg-arc-bg-3 text-arc-text-3 border-arc-border-1">
                        {item.status ?? 'pending'}
                      </span>
                    </td>
                    <td className="py-2 text-xs text-arc-text-3">{item.created_at ? new Date(item.created_at).toLocaleDateString() : '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
