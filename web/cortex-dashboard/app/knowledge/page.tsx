'use client';

import { useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function KnowledgePage() {
  const [entityId, setEntityId] = useState('');
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleInvestigate = async () => {
    const id = entityId.trim();
    if (!id) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const data = await api.cortex.investigate(id);
      setResult(data);
    } catch (err: unknown) {
      setError((err as Error).message ?? 'Investigation failed');
    } finally {
      setLoading(false);
    }
  };

  const neighbors = result?.neighbors ?? result?.graph?.neighbors ?? [];
  const memories = result?.memories ?? result?.memory?.long_term ?? [];
  const degree = result?.degree ?? result?.graph?.degree ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Knowledge Graph</h1>
        <p className="mt-1 text-sm text-arc-text-3">Entity investigation and relationship explorer</p>
      </div>

      {/* ── Search ─────────────────────────────────── */}
      <div className="flex gap-2">
        <input
          type="text"
          value={entityId}
          onChange={(e) => setEntityId(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleInvestigate()}
          placeholder="Enter entity ID (e.g. master_id, person_id)..."
          className="flex-1 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-4 py-2.5 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1"
        />
        <button
          onClick={handleInvestigate}
          disabled={loading || !entityId.trim()}
          className="px-6 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border hover:bg-arc-gold-border transition-colors disabled:opacity-40"
        >
          {loading ? 'Investigating...' : 'Investigate'}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)] text-sm text-arc-danger">
          {error}
        </div>
      )}

      {result && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* ── Degree Stats ────────────────────────── */}
          {degree && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Degree Stats</h2>
              <div className="grid grid-cols-3 gap-4">
                <div className="text-center">
                  <p className="text-2xl font-bold text-arc-gold-1">{degree.in_degree ?? 0}</p>
                  <p className="text-xs text-arc-text-3 mt-1">Incoming</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-arc-gold-1">{degree.out_degree ?? 0}</p>
                  <p className="text-xs text-arc-text-3 mt-1">Outgoing</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold text-arc-text-1">{(degree.in_degree ?? 0) + (degree.out_degree ?? 0)}</p>
                  <p className="text-xs text-arc-text-3 mt-1">Total</p>
                </div>
              </div>
            </div>
          )}

          {/* ── Neighbors ───────────────────────────── */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
              Neighbors ({neighbors.length})
            </h2>
            {neighbors.length === 0 ? (
              <p className="text-sm text-arc-text-3">No neighbors found</p>
            ) : (
              <div className="space-y-1 max-h-64 overflow-y-auto">
                {neighbors.map((n: any, i: number) => (
                  <div key={i} className="flex items-center justify-between py-1.5 px-2 border-b border-arc-border-1 last:border-b-0">
                    <button
                      onClick={() => { setEntityId(n.entity_id ?? n.id); handleInvestigate(); }}
                      className="text-xs text-arc-gold-1 hover:underline font-mono truncate max-w-[60%]"
                    >
                      {n.entity_id ?? n.id}
                    </button>
                    <span className="text-[10px] text-arc-text-3 bg-arc-bg-3 px-2 py-0.5 rounded">
                      {n.relation_type ?? n.type ?? 'related'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Relation Types ──────────────────────── */}
          {result?.graph?.relation_types && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Relation Types</h2>
              <div className="flex flex-wrap gap-2">
                {(result.graph.relation_types as string[]).map((rt) => (
                  <span key={rt} className="px-2 py-1 text-xs bg-arc-bg-3 text-arc-text-2 rounded border border-arc-border-1">
                    {rt}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* ── Related Memories ─────────────────────── */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 lg:col-span-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
              Related Memories ({memories.length})
            </h2>
            {memories.length === 0 ? (
              <p className="text-sm text-arc-text-3">No memories found for this entity</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {memories.map((m: any, i: number) => (
                  <div key={i} className="p-3 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)]">
                    <p className="text-sm text-arc-text-1">{m.summary ?? m.content}</p>
                    <div className="flex items-center gap-3 mt-1.5">
                      <span className="text-[10px] text-arc-text-3">{m.memory_type ?? 'general'}</span>
                      {m.importance && (
                        <span className="text-[10px] text-arc-gold-1">importance: {m.importance}</span>
                      )}
                      {m.created_at && (
                        <span className="text-[10px] text-arc-text-3">{new Date(m.created_at).toLocaleDateString()}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Raw Data ────────────────────────────── */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5 lg:col-span-2">
            <details>
              <summary className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 cursor-pointer">
                Raw Response
              </summary>
              <pre className="mt-3 text-xs text-arc-text-2 overflow-x-auto max-h-48">
                {JSON.stringify(result, null, 2)}
              </pre>
            </details>
          </div>
        </div>
      )}
    </div>
  );
}
