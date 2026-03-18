'use client';

import { useState, useEffect, useCallback } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const STAGE_LABELS: Record<string, { label: string; color: string }> = {
  inquiry:          { label: 'Inquiry',         color: 'bg-arc-text-3/20 text-arc-text-2' },
  qualified:        { label: 'Qualified',       color: 'bg-arc-info/20 text-arc-info' },
  proposal:         { label: 'Proposal',        color: 'bg-arc-info/20 text-arc-info' },
  negotiation:      { label: 'Negotiation',     color: 'bg-arc-warning/20 text-arc-warning' },
  legal_review:     { label: 'Legal Review',    color: 'bg-arc-warning/20 text-arc-warning' },
  pending_approval: { label: 'Pending Approval', color: 'bg-[#b17ce3]/20 text-[#b17ce3]' },
  approved:         { label: 'Approved',        color: 'bg-arc-success/20 text-[#2D8A5E]' },
  signing:          { label: 'Signing',         color: 'bg-arc-gold-1/20 text-arc-gold-1' },
  active:           { label: 'Active',          color: 'bg-arc-success/20 text-[#2D8A5E]' },
  renewal:          { label: 'Renewal',         color: 'bg-arc-warning/20 text-arc-warning' },
  closed_won:       { label: 'Closed Won',      color: 'bg-arc-success/20 text-[#2D8A5E]' },
  closed_lost:      { label: 'Closed Lost',     color: 'bg-arc-danger/20 text-arc-danger' },
};

interface Deal {
  id: string;
  title: string;
  stage: string;
  total_value: number;
  currency: string;
  licensee_org_id: string;
  licensee_name?: string;
  created_at: string;
  updated_at: string;
}

export default function LicensingDealsPage() {
  const [deals, setDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState('');

  const fetchDeals = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (stageFilter) params.set('stage', stageFilter);
      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_token') : null;
      const res = await fetch(`${API_URL}/portal/licensing/deals?${params}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.ok) setDeals(data.data || []);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [stageFilter]);

  useEffect(() => { fetchDeals(); }, [fetchDeals]);

  const activeDeals = deals.filter((d) => !['closed_won', 'closed_lost'].includes(d.stage));
  const closedDeals = deals.filter((d) => ['closed_won', 'closed_lost'].includes(d.stage));
  const pipelineValue = activeDeals.reduce((s, d) => s + (d.total_value || 0), 0);

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-3">Licensing Hub</p>
          <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">Deal Pipeline</h1>
          <p className="mt-2 text-base text-arc-text-2">Track licensing deals from inquiry to close.</p>
        </div>
        <a href="/licensing/request" className="inline-flex items-center px-5 py-2.5 text-sm font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-colors shadow-[var(--arc-shadow-gold-glow)]">
          + New Deal
        </a>
      </div>

      {/* Pipeline summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Active Deals</p>
          <p className="text-2xl font-bold text-arc-text-1 font-mono">{activeDeals.length}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Pipeline Value</p>
          <p className="text-2xl font-bold text-arc-gold-1 font-mono">${pipelineValue.toLocaleString()}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Closed Won</p>
          <p className="text-2xl font-bold text-[#2D8A5E] font-mono">{closedDeals.filter((d) => d.stage === 'closed_won').length}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Closed Lost</p>
          <p className="text-2xl font-bold text-arc-danger font-mono">{closedDeals.filter((d) => d.stage === 'closed_lost').length}</p>
        </div>
      </div>

      {/* Stage filter */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button onClick={() => setStageFilter('')} className={`px-3 py-1 text-xs rounded-full border transition-colors ${!stageFilter ? 'border-arc-gold-1 text-arc-gold-1 bg-arc-gold-1/10' : 'border-arc-border-1 text-arc-text-3 hover:border-arc-gold-border'}`}>All</button>
        {Object.entries(STAGE_LABELS).map(([key, { label }]) => (
          <button key={key} onClick={() => setStageFilter(key)} className={`px-3 py-1 text-xs rounded-full border transition-colors ${stageFilter === key ? 'border-arc-gold-1 text-arc-gold-1 bg-arc-gold-1/10' : 'border-arc-border-1 text-arc-text-3 hover:border-arc-gold-border'}`}>{label}</button>
        ))}
      </div>

      {/* Deal list */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-20 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          ))}
        </div>
      ) : deals.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-sm text-arc-text-2 mb-1">No deals found</p>
          <p className="text-xs text-arc-text-3">Start a new deal to begin the licensing process</p>
        </div>
      ) : (
        <div className="space-y-3">
          {deals.map((deal) => {
            const stage = STAGE_LABELS[deal.stage] || { label: deal.stage, color: 'bg-arc-bg-3 text-arc-text-2' };
            return (
              <a
                key={deal.id}
                href={`/licensing/deals/${deal.id}`}
                className="flex items-center gap-4 p-4 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 hover:border-arc-gold-border transition-colors group"
              >
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-arc-text-1 truncate group-hover:text-arc-gold-1 transition-colors">{deal.title}</h3>
                  <p className="text-xs text-arc-text-3 mt-0.5">
                    {deal.licensee_name || deal.licensee_org_id} · Updated {new Date(deal.updated_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-sm font-semibold text-arc-text-1 font-mono">${(deal.total_value || 0).toLocaleString()}</span>
                  <span className={`px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full ${stage.color}`}>{stage.label}</span>
                  <svg className="w-4 h-4 text-arc-text-3 group-hover:text-arc-gold-1 transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
