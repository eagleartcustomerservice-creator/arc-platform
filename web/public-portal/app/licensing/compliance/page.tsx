'use client';

import { useState, useEffect, useCallback } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

const EVENT_TYPES: Record<string, { label: string; icon: string; color: string }> = {
  license_expired:     { label: 'License Expired',      icon: '⏰', color: 'border-arc-warning/40 bg-arc-warning/10' },
  usage_exceeded:      { label: 'Usage Exceeded',       icon: '📊', color: 'border-arc-danger/40 bg-arc-danger/10' },
  territory_violation: { label: 'Territory Violation',   icon: '🌍', color: 'border-arc-danger/40 bg-arc-danger/10' },
  report_missing:      { label: 'Missing Report',       icon: '📋', color: 'border-arc-warning/40 bg-arc-warning/10' },
  contract_breach:     { label: 'Contract Breach',      icon: '⚠️', color: 'border-arc-danger/40 bg-arc-danger/10' },
  audit_finding:       { label: 'Audit Finding',        icon: '🔍', color: 'border-arc-info/40 bg-arc-info/10' },
  renewal_required:    { label: 'Renewal Required',     icon: '🔄', color: 'border-arc-gold-1/40 bg-arc-gold-1/10' },
  rights_dispute:      { label: 'Rights Dispute',       icon: '⚖️', color: 'border-arc-danger/40 bg-arc-danger/10' },
  resolved:            { label: 'Resolved',             icon: '✅', color: 'border-[#2D8A5E]/40 bg-[#2D8A5E]/10' },
};

interface ComplianceEvent {
  id: string;
  event_type: string;
  severity: string;
  entity_type: string;
  entity_id: string;
  description: string;
  resolved: boolean;
  resolved_at?: string;
  created_at: string;
}

interface ComplianceDashboard {
  total_events: number;
  open_events: number;
  critical_events: number;
  expiring_licenses: number;
  missing_reports: number;
  active_disputes: number;
}

export default function ComplianceDashboardPage() {
  const [events, setEvents] = useState<ComplianceEvent[]>([]);
  const [dashboard, setDashboard] = useState<ComplianceDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState('');

  const token = typeof window !== 'undefined' ? localStorage.getItem('arc_token') : null;
  const authHeaders: Record<string, string> = {};
  if (token) authHeaders.Authorization = `Bearer ${token}`;

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter) params.set('event_type', typeFilter);
      const [evRes, dbRes] = await Promise.all([
        fetch(`${API_URL}/portal/licensing/compliance?${params}`, { headers: authHeaders }),
        fetch(`${API_URL}/portal/licensing/compliance/dashboard`, { headers: authHeaders }),
      ]);
      const [evData, dbData] = await Promise.all([evRes.json(), dbRes.json()]);
      if (evData.ok) setEvents(evData.data || []);
      if (dbData.ok) setDashboard(dbData.data);
    } catch { /* */ }
    finally { setLoading(false); }
  }, [typeFilter]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const severityColor = (sev: string) => {
    switch (sev) {
      case 'critical': return 'text-arc-danger';
      case 'high': return 'text-arc-warning';
      case 'medium': return 'text-arc-gold-1';
      default: return 'text-arc-text-2';
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-6 py-16 lg:px-8 lg:py-24">
      <div className="mb-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-3">Licensing Hub</p>
        <h1 className="text-3xl font-bold font-display text-arc-text-1 tracking-tight">Compliance Dashboard</h1>
        <p className="mt-2 text-base text-arc-text-2">Monitor licensing compliance, expirations, and enforcement events.</p>
      </div>

      {/* KPIs */}
      {dashboard && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-10">
          {[
            { label: 'Total Events', value: dashboard.total_events, color: 'text-arc-text-1' },
            { label: 'Open', value: dashboard.open_events, color: 'text-arc-warning' },
            { label: 'Critical', value: dashboard.critical_events, color: 'text-arc-danger' },
            { label: 'Expiring Licenses', value: dashboard.expiring_licenses, color: 'text-arc-gold-1' },
            { label: 'Missing Reports', value: dashboard.missing_reports, color: 'text-arc-warning' },
            { label: 'Active Disputes', value: dashboard.active_disputes, color: 'text-arc-danger' },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-4">
              <p className="text-[10px] uppercase tracking-wider text-arc-text-3 mb-1">{kpi.label}</p>
              <p className={`text-2xl font-bold font-mono ${kpi.color}`}>{kpi.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Event type filter */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button onClick={() => setTypeFilter('')} className={`px-3 py-1 text-xs rounded-full border transition-colors ${!typeFilter ? 'border-arc-gold-1 text-arc-gold-1 bg-arc-gold-1/10' : 'border-arc-border-1 text-arc-text-3 hover:border-arc-gold-border'}`}>All</button>
        {Object.entries(EVENT_TYPES).map(([key, { label }]) => (
          <button key={key} onClick={() => setTypeFilter(key)} className={`px-3 py-1 text-xs rounded-full border transition-colors ${typeFilter === key ? 'border-arc-gold-1 text-arc-gold-1 bg-arc-gold-1/10' : 'border-arc-border-1 text-arc-text-3 hover:border-arc-gold-border'}`}>{label}</button>
        ))}
      </div>

      {/* Events */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-20 rounded-[var(--arc-radius-card)] bg-arc-bg-2 border border-arc-border-1 animate-pulse" />
          ))}
        </div>
      ) : events.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-14 h-14 mx-auto rounded-full bg-arc-success-dim border border-[#2D8A5E]/30 flex items-center justify-center mb-4">
            <svg className="w-6 h-6 text-[#2D8A5E]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <p className="text-sm text-arc-text-1 font-semibold">All Clear</p>
          <p className="text-xs text-arc-text-3 mt-1">No compliance events to report</p>
        </div>
      ) : (
        <div className="space-y-3">
          {events.map((ev) => {
            const evType = EVENT_TYPES[ev.event_type] || { label: ev.event_type, icon: '📌', color: 'border-arc-border-1 bg-arc-bg-3' };
            return (
              <div key={ev.id} className={`flex items-start gap-4 p-4 rounded-[var(--arc-radius-card)] border ${ev.resolved ? 'border-arc-border-1 bg-arc-bg-2 opacity-60' : evType.color}`}>
                <div className="text-lg shrink-0 mt-0.5">{evType.icon}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-sm font-semibold text-arc-text-1">{evType.label}</span>
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${severityColor(ev.severity)}`}>{ev.severity}</span>
                    {ev.resolved && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#2D8A5E]/20 text-[#2D8A5E]">Resolved</span>
                    )}
                  </div>
                  <p className="text-xs text-arc-text-2 leading-relaxed">{ev.description}</p>
                  <p className="text-[10px] text-arc-text-3 mt-1">
                    {ev.entity_type} · {ev.entity_id.slice(0, 12)}... · {new Date(ev.created_at).toLocaleDateString()}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
