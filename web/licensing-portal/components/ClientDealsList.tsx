'use client';

import { useState, useEffect, useCallback } from 'react';
import { request } from '@arc/shared/lib/api-client';
import { DealEventTimeline } from './DealEventTimeline';
import type { ContractEvent } from '@arc/shared/lib/types';

/* ── Types ──────────────────────────────────────────────────── */

interface DealSummary {
  deal_id: string;
  title: string;
  stage: string;
  total_value_usd: number | null;
  license_scope: string;
  fee_model: string;
  created_at: string;
  updated_at: string;
}

interface DealDetail {
  deal_id: string;
  title: string;
  stage: string;
  total_value_usd: number | null;
  license_scope: string;
  fee_model: string;
  terms: Record<string, unknown> | null;
  assets: { master_id: string; title: string }[];
  events: ContractEvent[];
}

interface DealMetrics {
  total_deals: number;
  total_value_usd: number;
  active_licenses: number;
}

/* ── Stage badge ────────────────────────────────────────────── */

const STAGE_STYLES: Record<string, string> = {
  LEAD: 'bg-arc-text-3/10 text-arc-text-3',
  QUALIFIED: 'bg-arc-info/10 text-arc-info',
  NEGOTIATION: 'bg-arc-warning/10 text-arc-warning',
  LEGAL: 'bg-[#b17ce3]/10 text-[#b17ce3]',
  SIGNING: 'bg-arc-purple-1/10 text-arc-purple-1',
  ACTIVE: 'bg-arc-success/10 text-arc-success',
  RENEWAL: 'bg-arc-info/10 text-arc-info',
  CLOSED_WON: 'bg-arc-success/10 text-arc-success',
  CLOSED_LOST: 'bg-arc-danger/10 text-arc-danger',
};

function StageBadge({ stage }: { stage: string }) {
  const style = STAGE_STYLES[stage] || 'bg-arc-bg-3 text-arc-text-2';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-xs font-semibold rounded-[var(--arc-radius-pill)] ${style}`}>
      {stage.replace(/_/g, ' ')}
    </span>
  );
}

/* ── Component ──────────────────────────────────────────────── */

export function ClientDealsList() {
  const [deals, setDeals] = useState<DealSummary[]>([]);
  const [metrics, setMetrics] = useState<DealMetrics | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<DealDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    Promise.all([
      request('/portal/licensing/deals').catch(() => ({ deals: [] })),
      request('/portal/licensing/dashboard').catch(() => ({ stats: null })),
    ]).then(([dealsRes, dashRes]) => {
      const dr = dealsRes as { deals: DealSummary[] };
      const sr = dashRes as { stats: DealMetrics | null };
      setDeals(dr.deals || []);
      setMetrics(sr.stats || null);
      setLoading(false);
    });
  }, []);

  const toggleDetail = useCallback(async (dealId: string) => {
    if (expandedId === dealId) {
      setExpandedId(null);
      setDetail(null);
      return;
    }
    setExpandedId(dealId);
    setDetailLoading(true);
    try {
      const res = await request(`/portal/licensing/deals/${dealId}`);
      setDetail((res as { deal: DealDetail }).deal || null);
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, [expandedId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
          <path fill="var(--arc-gold-1)" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Metrics */}
      {metrics && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <MetricCard label="Total Deals" value={String(metrics.total_deals)} />
          <MetricCard
            label="Total Value"
            value={`$${(metrics.total_value_usd / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
          />
          <MetricCard label="Active Licenses" value={String(metrics.active_licenses)} />
        </div>
      )}

      {/* Deals table */}
      {deals.length === 0 ? (
        <div className="text-center py-16 text-sm text-arc-text-3">
          <p className="mb-2">No licensing deals yet.</p>
          <p>Submit an inquiry on the <a href="/" className="text-arc-purple-1 hover:underline">licensing page</a> to get started.</p>
        </div>
      ) : (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h3 className="text-sm font-semibold text-arc-text-1">Your Deals ({deals.length})</h3>
          </div>
          {deals.map((deal) => (
            <div key={deal.deal_id}>
              <button
                onClick={() => toggleDetail(deal.deal_id)}
                className="w-full flex items-center gap-4 px-4 py-3 text-left border-b border-arc-border-1 last:border-0 hover:bg-arc-bg-3 transition-colors"
              >
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-arc-text-1 truncate">{deal.title}</div>
                  <div className="text-xs text-arc-text-3 mt-0.5">
                    {deal.license_scope} &middot; {deal.fee_model}
                  </div>
                </div>
                <StageBadge stage={deal.stage} />
                {deal.total_value_usd != null && (
                  <div className="text-sm font-medium text-arc-text-1 tabular-nums shrink-0">
                    ${(deal.total_value_usd / 100).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                )}
                <div className="text-xs text-arc-text-3 shrink-0">
                  {new Date(deal.updated_at).toLocaleDateString()}
                </div>
                <svg
                  className={`w-4 h-4 text-arc-text-3 transition-transform ${expandedId === deal.deal_id ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* Expanded detail */}
              {expandedId === deal.deal_id && (
                <div className="px-4 py-4 bg-arc-bg-1 border-b border-arc-border-1">
                  {detailLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
                        <path fill="var(--arc-gold-1)" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                    </div>
                  ) : detail ? (
                    <div className="space-y-4">
                      {/* Terms */}
                      {detail.terms && (
                        <div>
                          <h4 className="text-xs font-semibold text-arc-text-2 mb-2">Terms</h4>
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                            {Object.entries(detail.terms).map(([key, val]) => (
                              <div key={key}>
                                <div className="text-arc-text-3">{key.replace(/_/g, ' ')}</div>
                                <div className="text-arc-text-1 font-medium">{String(val)}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Assets */}
                      {detail.assets && detail.assets.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-arc-text-2 mb-2">Licensed Assets ({detail.assets.length})</h4>
                          <div className="flex flex-wrap gap-2">
                            {detail.assets.map((a) => (
                              <span
                                key={a.master_id}
                                className="inline-flex items-center px-2 py-1 text-xs bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-pill)] text-arc-text-2"
                              >
                                {a.title}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Event Timeline */}
                      {detail.events && detail.events.length > 0 && (
                        <DealEventTimeline events={detail.events} />
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-arc-text-3 text-center py-4">Unable to load deal details.</p>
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

/* ── Metric Card ────────────────────────────────────────────── */

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6">
      <div className="text-xs font-medium text-arc-text-3 uppercase tracking-wider mb-1">{label}</div>
      <div className="text-2xl font-bold text-arc-text-1 tabular-nums">{value}</div>
    </div>
  );
}
