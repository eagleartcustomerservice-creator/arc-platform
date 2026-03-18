'use client';

import { useState, useEffect, useCallback } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  draft:     { label: 'Draft',     color: 'bg-arc-text-3/20 text-arc-text-2' },
  sent:      { label: 'Sent',      color: 'bg-arc-info/20 text-arc-info' },
  signed:    { label: 'Signed',    color: 'bg-arc-success/20 text-[#2D8A5E]' },
  active:    { label: 'Active',    color: 'bg-arc-success/20 text-[#2D8A5E]' },
  expired:   { label: 'Expired',   color: 'bg-arc-warning/20 text-arc-warning' },
  terminated:{ label: 'Terminated',color: 'bg-arc-danger/20 text-arc-danger' },
  disputed:  { label: 'Disputed',  color: 'bg-arc-danger/20 text-arc-danger' },
};

interface Contract {
  id: string;
  deal_id: string;
  deal_title?: string;
  status: string;
  version: number;
  effective_date: string;
  expiration_date: string;
  document_hash: string;
  created_at: string;
  signed_at?: string;
}

export default function LicensingContractsPage() {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  const fetchContracts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      const token = typeof window !== 'undefined' ? localStorage.getItem('arc_token') : null;
      const res = await fetch(`${API_URL}/portal/licensing/contracts?${params}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await res.json();
      if (data.ok) setContracts(data.data || []);
    } catch { /* */ }
    finally { setLoading(false); }
  }, [statusFilter]);

  useEffect(() => { fetchContracts(); }, [fetchContracts]);

  const activeCount = contracts.filter((c) => ['active', 'signed'].includes(c.status)).length;
  const expiringSoon = contracts.filter((c) => {
    if (!c.expiration_date) return false;
    const d = new Date(c.expiration_date).getTime() - Date.now();
    return d > 0 && d < 30 * 86400 * 1000;
  }).length;

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="mb-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-3">Licensing Hub</p>
        <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">Contracts</h1>
        <p className="mt-2 text-base text-arc-text-2">Manage licensing agreements with cryptographic proof.</p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Total</p>
          <p className="text-2xl font-bold text-arc-text-1 font-mono">{contracts.length}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Active</p>
          <p className="text-2xl font-bold text-[#2D8A5E] font-mono">{activeCount}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Expiring Soon</p>
          <p className="text-2xl font-bold text-arc-warning font-mono">{expiringSoon}</p>
        </div>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
          <p className="text-xs text-arc-text-3 mb-1">Disputed</p>
          <p className="text-2xl font-bold text-arc-danger font-mono">{contracts.filter((c) => c.status === 'disputed').length}</p>
        </div>
      </div>

      {/* Status filter */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[{ value: '', label: 'All' }, ...Object.entries(STATUS_MAP).map(([v, { label }]) => ({ value: v, label }))].map((f) => (
          <button key={f.value} onClick={() => setStatusFilter(f.value)} className={`px-3 py-1 text-xs rounded-full border transition-colors ${statusFilter === f.value ? 'border-arc-gold-1 text-arc-gold-1 bg-arc-gold-1/10' : 'border-arc-border-1 text-arc-text-3 hover:border-arc-gold-border'}`}>{f.label}</button>
        ))}
      </div>

      {/* Contract list */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          ))}
        </div>
      ) : contracts.length === 0 ? (
        <div className="text-center py-20">
          <p className="text-sm text-arc-text-2">No contracts found</p>
          <p className="text-xs text-arc-text-3 mt-1">Contracts are generated when deals progress to the signing stage</p>
        </div>
      ) : (
        <div className="space-y-3">
          {contracts.map((c) => {
            const st = STATUS_MAP[c.status] || { label: c.status, color: 'bg-arc-bg-3 text-arc-text-2' };
            return (
              <div key={c.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-5 rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 hover:border-arc-gold-border transition-colors">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-sm font-semibold text-arc-text-1 truncate">{c.deal_title || `Contract #${c.id.slice(0, 8)}`}</h3>
                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full shrink-0 ${st.color}`}>{st.label}</span>
                  </div>
                  <p className="text-xs text-arc-text-3">
                    Version {c.version} · Effective {c.effective_date ? new Date(c.effective_date).toLocaleDateString() : '—'}
                    {c.expiration_date && ` · Expires ${new Date(c.expiration_date).toLocaleDateString()}`}
                  </p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  {/* Hash proof */}
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wider text-arc-text-3 mb-0.5">Document Hash</p>
                    <p className="text-xs font-mono text-arc-text-2 truncate max-w-[160px]">{c.document_hash || '—'}</p>
                  </div>
                  {c.signed_at && (
                    <div className="w-8 h-8 rounded-full bg-arc-success-dim border border-[#2D8A5E]/30 flex items-center justify-center" title={`Signed ${new Date(c.signed_at).toLocaleDateString()}`}>
                      <svg className="w-4 h-4 text-[#2D8A5E]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
