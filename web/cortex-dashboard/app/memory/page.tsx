'use client';

import { useState, useEffect } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { KpiCard } from '@arc/shared/components/KpiCard';
import { usePolling } from '../../hooks/usePolling';
import { useEventStream } from '../../hooks/useEventStream';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

type Tab = 'browser' | 'patterns' | 'store';

export default function MemoryPage() {
  const [tab, setTab] = useState<Tab>('browser');

  // KPI strip — memory stats
  const { data: stats, refresh: refreshStats } = usePolling(() => api.cortex.memoryStats(), 15000);

  // SSE auto-refresh
  const { latest } = useEventStream();
  useEffect(() => {
    if (latest?.type === 'memory:stored' || latest?.type === 'memory:pattern') refreshStats();
  }, [latest]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = stats ?? {};
  const tabs: { key: Tab; label: string }[] = [
    { key: 'browser', label: 'Browser' },
    { key: 'patterns', label: 'Patterns' },
    { key: 'store', label: 'Store' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Memory &amp; Context</h1>
        <p className="mt-1 text-sm text-arc-text-3">Browse, search, and store Cortex memories</p>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <KpiCard label="Total Memories" value={s.total_memories ?? s.total ?? 0} />
        <KpiCard label="Recent (24h)" value={s.recent_24h ?? s.recent ?? 0} />
        <KpiCard label="Active Patterns" value={s.active_patterns ?? s.patterns ?? 0} />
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

      {tab === 'browser' && <BrowserTab />}
      {tab === 'patterns' && <PatternsTab />}
      {tab === 'store' && <StoreTab />}
    </div>
  );
}

/* ── Browser Tab ───────────────────────────────────────── */
function BrowserTab() {
  const [contextKey, setContextKey] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async () => {
    const key = contextKey.trim();
    if (!key) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.cortex.memoryRecall(key, typeFilter || undefined, 50);
      setResults(data?.memories ?? data?.results ?? []);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Recall failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input
          type="text"
          value={contextKey}
          onChange={(e) => setContextKey(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
          placeholder="Context key..."
          className="flex-1 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-2.5 text-sm text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
        >
          <option value="">All Types</option>
          <option value="observation">Observation</option>
          <option value="decision">Decision</option>
          <option value="preference">Preference</option>
          <option value="fact">Fact</option>
        </select>
        <button
          onClick={handleSearch}
          disabled={loading || !contextKey.trim()}
          className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
        >
          {loading ? 'Searching...' : 'Search'}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] text-sm text-arc-danger">{error}</div>
      )}

      {results.length > 0 && (
        <div className="space-y-2">
          {results.map((m: any, i: number) => (
            <div key={m.memory_id ?? i} className="p-4 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)]">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm text-arc-text-1">{m.summary ?? m.content ?? JSON.stringify(m.payload)}</p>
                <span className="shrink-0 px-2 py-0.5 text-[10px] font-semibold uppercase bg-arc-bg-3 text-arc-text-3 rounded border border-arc-border-1">
                  {m.type ?? m.memory_type ?? 'general'}
                </span>
              </div>
              <div className="flex items-center gap-3 mt-2">
                {m.importance !== undefined && (
                  <span className="text-[10px] text-arc-gold-1">importance: {m.importance}</span>
                )}
                {m.created_at && (
                  <span className="text-[10px] text-arc-text-3">{new Date(m.created_at).toLocaleString()}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Patterns Tab ──────────────────────────────────────── */
function PatternsTab() {
  const [minConfidence, setMinConfidence] = useState(0.5);
  const [typeFilter, setTypeFilter] = useState('');

  const { data: patternsData } = usePolling(
    () => api.cortex.memoryPatterns(typeFilter || undefined, minConfidence),
    15000,
  );

  const patterns: any[] = patternsData?.patterns ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <label className="text-sm text-arc-text-3">
          Min Confidence: <span className="text-arc-gold-1 font-mono">{minConfidence.toFixed(2)}</span>
        </label>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={minConfidence}
          onChange={(e) => setMinConfidence(Number(e.target.value))}
          className="w-48"
        />
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
        >
          <option value="">All Types</option>
          <option value="behavioral">Behavioral</option>
          <option value="temporal">Temporal</option>
          <option value="causal">Causal</option>
        </select>
      </div>

      {patterns.length === 0 ? (
        <p className="text-sm text-arc-text-3">No patterns found above confidence threshold</p>
      ) : (
        <div className="space-y-2">
          {patterns.map((p: any, i: number) => (
            <div key={p.pattern_id ?? i} className="p-4 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)]">
              <div className="flex items-start justify-between gap-3 mb-2">
                <p className="text-sm text-arc-text-1 font-medium">{p.description ?? p.pattern ?? 'Unnamed pattern'}</p>
                <span className="shrink-0 px-2 py-0.5 text-[10px] font-semibold bg-arc-bg-3 text-arc-text-3 rounded border border-arc-border-1">
                  {p.type ?? 'pattern'}
                </span>
              </div>
              <div className="flex items-center gap-3 mb-2">
                <span className="text-xs text-arc-text-3">Confidence</span>
                <div className="flex-1 h-1.5 bg-arc-bg-3 rounded-full overflow-hidden max-w-xs">
                  <div
                    className="h-full bg-arc-gold-1 rounded-full"
                    style={{ width: `${(p.confidence ?? 0) * 100}%` }}
                  />
                </div>
                <span className="text-xs text-arc-gold-1 font-mono">{((p.confidence ?? 0) * 100).toFixed(0)}%</span>
              </div>
              {p.observation_count !== undefined && (
                <span className="text-[10px] text-arc-text-3">{p.observation_count} observations</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Store Tab ─────────────────────────────────────────── */
function StoreTab() {
  const [contextKey, setContextKey] = useState('');
  const [type, setType] = useState('observation');
  const [payload, setPayload] = useState('{}');
  const [ttl, setTtl] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const handleStore = async () => {
    if (!contextKey.trim()) return;
    setSaving(true);
    setError(null);
    setResult(null);
    try {
      const parsed = JSON.parse(payload);
      const ttlSeconds = ttl ? Number(ttl) : undefined;
      const data = await api.cortex.memoryRemember(contextKey.trim(), type, parsed, ttlSeconds);
      setResult(data);
      setContextKey('');
      setPayload('{}');
      setTtl('');
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Store failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-xl space-y-4">
      <div>
        <label className="block text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-1">Context Key</label>
        <input
          type="text"
          value={contextKey}
          onChange={(e) => setContextKey(e.target.value)}
          placeholder="e.g. artist:abc123"
          className="w-full bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
        />
      </div>
      <div className="flex gap-4">
        <div className="flex-1">
          <label className="block text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-1">Type</label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="w-full bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-2.5 text-sm text-arc-text-1 focus:outline-none focus:border-arc-gold-1"
          >
            <option value="observation">Observation</option>
            <option value="decision">Decision</option>
            <option value="preference">Preference</option>
            <option value="fact">Fact</option>
          </select>
        </div>
        <div className="w-32">
          <label className="block text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-1">TTL (sec)</label>
          <input
            type="number"
            value={ttl}
            onChange={(e) => setTtl(e.target.value)}
            placeholder="Optional"
            className="w-full bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
          />
        </div>
      </div>
      <div>
        <label className="block text-xs font-semibold text-arc-text-3 uppercase tracking-wider mb-1">Payload (JSON)</label>
        <textarea
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
          rows={4}
          className="w-full bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] px-4 py-2.5 text-sm text-arc-text-1 font-mono focus:outline-none focus:border-arc-gold-1 resize-y"
        />
      </div>
      <button
        onClick={handleStore}
        disabled={saving || !contextKey.trim()}
        className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
      >
        {saving ? 'Storing...' : 'Store Memory'}
      </button>

      {error && (
        <div className="p-3 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] text-sm text-arc-danger">{error}</div>
      )}
      {result && (
        <div className="p-3 bg-arc-success/10 border border-arc-success/20 rounded-[var(--arc-radius-button)] text-sm text-arc-success">
          Memory stored successfully
        </div>
      )}
    </div>
  );
}
