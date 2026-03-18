'use client';

/**
 * Anchor Decision Timeline — Client Component
 *
 * Fetches and displays the decision audit log for a single anchor job.
 * Each row shows: time, kind, reason, sha256 hash, ops-ledger link.
 * Click to expand full canonical JSON.
 */

import React, { useState, useEffect, useCallback } from 'react';

// ── Types ────────────────────────────────────────────────────────

interface DecisionSummary {
  id: string;
  decision_kind: string;
  decision_reason: string;
  decision_sha256: string;
  created_at: string;
  ops_ledger_event_id: string | null;
  attestation_id: string | null;
}

interface DecisionDetail {
  id: string;
  anchor_job_id: string;
  chain_key: string;
  decision_kind: string;
  decision_reason: string;
  decision_json: string;
  decision_sha256: string;
  created_at: string;
  ops_ledger_event_id: string | null;
  attestation_id: string | null;
  decision_parsed: Record<string, unknown> | null;
}

// ── Kind badge colors ────────────────────────────────────────────

function kindBadge(kind: string) {
  const map: Record<string, { bg: string; text: string }> = {
    confirm:        { bg: 'bg-green-900/50 border-green-700/50', text: 'text-green-300' },
    wait:           { bg: 'bg-gray-800/50 border-gray-700/50',   text: 'text-gray-300' },
    rebroadcast:    { bg: 'bg-blue-900/50 border-blue-700/50',   text: 'text-blue-300' },
    replace:        { bg: 'bg-purple-900/50 border-purple-700/50', text: 'text-purple-300' },
    raise_incident: { bg: 'bg-orange-900/50 border-orange-700/50', text: 'text-orange-300' },
    fail:           { bg: 'bg-red-900/50 border-red-700/50',     text: 'text-red-300' },
  };
  const s = map[kind] ?? { bg: 'bg-arc-bg-3 border-arc-border-1', text: 'text-arc-text-2' };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase border ${s.bg} ${s.text}`}>
      {kind}
    </span>
  );
}

// ── API Base ─────────────────────────────────────────────────────

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? '';

// ── Main Component ───────────────────────────────────────────────

export default function DecisionTimeline({ anchorJobId }: { anchorJobId: string }) {
  const [decisions, setDecisions] = useState<DecisionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Expanded decision detail
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DecisionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Copy hash state
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const fetchDecisions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/v1/efos/anchor-jobs/${anchorJobId}/decisions?limit=100`);
      const body = await res.json();
      if (body.ok && body.data) {
        setDecisions(body.data.decisions ?? []);
      } else {
        setError(body.reason ?? 'Failed to load decisions');
      }
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [anchorJobId]);

  useEffect(() => {
    fetchDecisions();
  }, [fetchDecisions]);

  const toggleExpand = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      setDetail(null);
      return;
    }
    setExpandedId(id);
    setDetailLoading(true);
    try {
      const res = await fetch(`${API_BASE}/v1/efos/anchor-decisions/${id}`);
      const body = await res.json();
      if (body.ok && body.data) {
        setDetail(body.data);
      }
    } catch {
      // silent
    } finally {
      setDetailLoading(false);
    }
  };

  const copyHash = async (hash: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(hash);
      setTimeout(() => setCopiedHash(null), 2000);
    } catch {
      // silent
    }
  };

  const fmtTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleString(undefined, {
        month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-6">
        <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Decision Timeline</h3>
        <p className="text-xs text-arc-text-3">Loading…</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 overflow-hidden">
      <div className="px-5 py-4 border-b border-arc-border-1 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-arc-text-1">
          Decision Timeline
          <span className="ml-2 text-xs font-normal text-arc-text-3">({decisions.length})</span>
        </h3>
        <button
          onClick={fetchDecisions}
          className="text-xs px-2 py-1 border border-arc-border-1 rounded-md text-arc-text-2 hover:bg-arc-bg-3 transition-colors"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="px-5 py-3 text-xs text-red-300 bg-red-950/20 border-b border-arc-border-1">
          {error}
        </div>
      )}

      {decisions.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-arc-text-3">
          No decisions recorded yet for this anchor job.
        </div>
      ) : (
        <div className="divide-y divide-arc-border-1">
          {decisions.map((d) => (
            <div key={d.id}>
              {/* Summary row */}
              <button
                onClick={() => toggleExpand(d.id)}
                className="w-full flex items-center gap-4 px-5 py-3 text-left hover:bg-arc-bg-3/50 transition-colors"
              >
                <span className="text-xs text-arc-text-3 w-36 flex-shrink-0">{fmtTime(d.created_at)}</span>
                <span className="flex-shrink-0">{kindBadge(d.decision_kind)}</span>
                <span className="text-xs text-arc-text-2 truncate flex-1">{d.decision_reason}</span>
                <span
                  className="font-mono text-[10px] text-arc-text-3 cursor-pointer hover:text-arc-gold-1 transition-colors flex-shrink-0"
                  onClick={(e) => { e.stopPropagation(); copyHash(d.decision_sha256); }}
                  title="Click to copy hash"
                >
                  {copiedHash === d.decision_sha256 ? '✓ copied' : `${d.decision_sha256.slice(0, 12)}…`}
                </span>
                {d.ops_ledger_event_id && (
                  <span className="text-[9px] px-1.5 py-0.5 bg-arc-gold-dim border border-arc-gold-border rounded-full text-arc-gold-1 flex-shrink-0" title="Linked to Ops Ledger">
                    OL
                  </span>
                )}
                <span className="text-arc-text-3 text-xs flex-shrink-0">
                  {expandedId === d.id ? '▼' : '▶'}
                </span>
              </button>

              {/* Expanded detail */}
              {expandedId === d.id && (
                <div className="px-5 pb-4 bg-arc-bg-1/30">
                  {detailLoading ? (
                    <p className="text-xs text-arc-text-3 py-2">Loading detail…</p>
                  ) : detail?.decision_parsed ? (
                    <pre className="text-xs font-mono text-arc-text-2 bg-arc-bg-1 border border-arc-border-1 rounded-lg p-4 overflow-x-auto whitespace-pre-wrap break-all max-h-80 overflow-y-auto">
                      {JSON.stringify(detail.decision_parsed, null, 2)}
                    </pre>
                  ) : (
                    <p className="text-xs text-arc-text-3 py-2">Unable to load decision detail.</p>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
