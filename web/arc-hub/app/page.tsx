'use client';

import { useState, useEffect } from 'react';
import { IntelligenceFeed } from '../components/IntelligenceFeed';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface AtlasMetrics { total_users: number; total_assets: number; events_today: number; }

export default function HubHomePage() {
  const [metrics, setMetrics] = useState<AtlasMetrics | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('arc_access_token');
    fetch(`${API_BASE}/v1/hub/atlas`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
      .then((r) => r.json())
      .then((j) => { if (j.ok) setMetrics(j.data); })
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-arc-text-1">Command Center</h1>
        <p className="text-sm text-arc-text-3 mt-1">Real-time intelligence across the ARC cultural infrastructure.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard label="Total Users" value={metrics?.total_users ?? '\u2014'} />
        <KpiCard label="Registered Assets" value={metrics?.total_assets ?? '\u2014'} />
        <KpiCard label="Events Today" value={metrics?.events_today ?? '\u2014'} />
      </div>
      <IntelligenceFeed />
    </div>
  );
}

function KpiCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 px-5 py-4">
      <p className="text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">{label}</p>
      <p className="text-2xl font-bold text-arc-text-1 mt-1 font-display">{typeof value === 'number' ? value.toLocaleString() : value}</p>
    </div>
  );
}
