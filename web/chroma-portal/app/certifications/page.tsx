'use client';

import { useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STATUS_TABS = ['All', 'Active', 'Pending', 'Revoked', 'Expired'] as const;

function CertStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    pending: 'text-arc-warning bg-arc-warning-dim border-arc-warning/25',
    revoked: 'text-arc-danger bg-arc-danger-dim border-arc-danger/25',
    expired: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.pending}`}>
      {status || 'Pending'}
    </span>
  );
}

export default function CertificationsPage() {
  const [statusFilter, setStatusFilter] = useState('All');

  const { data, isLoading, error } = useApi(
    () => api.certifications.list(),
    [],
  );

  const certs = data ?? [];
  const filtered = statusFilter === 'All'
    ? certs
    : certs.filter((c) => (c.state || '').toLowerCase() === statusFilter.toLowerCase());

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display">Certifications</h1>
          <p className="mt-1 text-sm text-arc-text-3">ARC certificates of authenticity issued across the platform</p>
        </div>
        <span className="text-sm text-arc-text-3 font-mono tabular-nums">{certs.length} certificates</span>
      </header>

      {/* KPI row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'Total Issued', value: certs.length, color: 'text-arc-text-1' },
          { label: 'Certified', value: certs.filter((c) => c.is_certified).length, color: 'text-arc-success' },
          { label: 'Pending', value: certs.filter((c) => !c.is_certified && c.state === 'captured').length, color: 'text-arc-warning' },
          { label: 'Archived', value: certs.filter((c) => c.state === 'archived').length, color: 'text-arc-danger' },
        ].map((stat) => (
          <div key={stat.label} className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">{stat.label}</p>
            <p className={`text-xl font-display font-bold tabular-nums ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Status Tabs */}
      <div className="flex gap-1 overflow-x-auto pb-1">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            onClick={() => setStatusFilter(tab)}
            className={`px-3 py-2 text-xs font-medium rounded-[var(--arc-radius-button)] transition-all duration-[var(--arc-transition-fast)] whitespace-nowrap ${
              statusFilter === tab
                ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                : 'text-arc-text-2 hover:bg-arc-bg-3 border border-transparent'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="flex items-center justify-center h-48">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">{error}</div>
      )}

      {/* Table */}
      {!isLoading && !error && (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
          <div className="hidden sm:grid grid-cols-[2fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 border-b border-arc-border-1 bg-arc-bg-1">
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Certificate</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Artwork</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Status</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Issued</span>
            <span className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide">Action</span>
          </div>

          {filtered.length > 0 ? (
            <div className="divide-y divide-arc-border-1">
              {filtered.map((cert) => (
                <div key={cert.master_id} className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 sm:gap-4 px-5 py-3 hover:bg-arc-bg-3/40 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-[var(--arc-radius-small)] bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center shrink-0">
                      <svg className="w-4 h-4 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-arc-text-1 truncate">CERT-{cert.master_id.slice(-8).toUpperCase()}</p>
                      <p className="text-xs text-arc-text-3 font-mono truncate">{cert.master_id}</p>
                    </div>
                  </div>
                  <span className="text-sm text-arc-text-2 truncate">{cert.title || '—'}</span>
                  <div><CertStatusBadge status={cert.is_certified ? 'active' : cert.state} /></div>
                  <span className="text-xs text-arc-text-3">{cert.created_at ? new Date(cert.created_at).toLocaleDateString() : '—'}</span>
                  <button className="text-xs text-arc-text-3 hover:text-arc-gold-1 transition-colors">View &rsaquo;</button>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-5 py-16 text-center">
              <p className="text-sm text-arc-text-3">No certifications found.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
