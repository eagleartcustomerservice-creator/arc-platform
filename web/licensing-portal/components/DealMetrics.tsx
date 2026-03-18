/**
 * Deal Metrics Component
 *
 * Summary stats: total deals, pipeline value, deals by stage, avg probability.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { LicensingDeal } from '@arc/shared/lib/types';

function demoMetricsDeals(): LicensingDeal[] {
  const now = new Date().toISOString();
  return [
    { deal_id: 'deal_001', client_id: 'cli_001', stage: 'LEAD', owner_user_id: 'user_01', title: 'MoMA Exhibition Print License', estimated_value_cents: 1200000, currency: 'USD', close_target_date: '2026-06-15', probability: 20, notes: null, created_at: now, updated_at: now, organization_name: 'Museum of Modern Art' },
    { deal_id: 'deal_003', client_id: 'cli_003', stage: 'QUALIFIED', owner_user_id: 'user_02', title: 'Hauser & Wirth Reproduction Rights', estimated_value_cents: 3500000, currency: 'USD', close_target_date: '2026-04-20', probability: 40, notes: null, created_at: now, updated_at: now, organization_name: 'Hauser & Wirth' },
    { deal_id: 'deal_005', client_id: 'cli_005', stage: 'NEGOTIATION', owner_user_id: 'user_02', title: 'Gagosian Commercial Print Run', estimated_value_cents: 7500000, currency: 'USD', close_target_date: '2026-03-30', probability: 55, notes: null, created_at: now, updated_at: now, organization_name: 'Gagosian Gallery' },
    { deal_id: 'deal_007', client_id: 'cli_007', stage: 'LEGAL', owner_user_id: 'user_02', title: 'Sotheby\'s Auction Catalogue Rights', estimated_value_cents: 1800000, currency: 'USD', close_target_date: '2026-04-01', probability: 70, notes: null, created_at: now, updated_at: now, organization_name: 'Sotheby\'s' },
    { deal_id: 'deal_008', client_id: 'cli_008', stage: 'SIGNING', owner_user_id: 'user_01', title: 'Christie\'s Digital Archive License', estimated_value_cents: 4200000, currency: 'USD', close_target_date: '2026-03-15', probability: 85, notes: null, created_at: now, updated_at: now, organization_name: 'Christie\'s' },
    { deal_id: 'deal_009', client_id: 'cli_009', stage: 'ACTIVE', owner_user_id: 'user_02', title: 'Artsy Platform Editorial License', estimated_value_cents: 950000, currency: 'USD', close_target_date: null, probability: 100, notes: null, created_at: now, updated_at: now, organization_name: 'Artsy' },
    { deal_id: 'deal_010', client_id: 'cli_010', stage: 'ACTIVE', owner_user_id: 'user_01', title: 'White Cube Gallery Merch Rights', estimated_value_cents: 1650000, currency: 'USD', close_target_date: null, probability: 100, notes: null, created_at: now, updated_at: now, organization_name: 'White Cube' },
    { deal_id: 'deal_011', client_id: 'cli_011', stage: 'ACTIVE', owner_user_id: 'user_02', title: 'David Zwirner Print Subscription', estimated_value_cents: 3100000, currency: 'USD', close_target_date: null, probability: 100, notes: null, created_at: now, updated_at: now, organization_name: 'David Zwirner' },
    { deal_id: 'deal_012', client_id: 'cli_012', stage: 'RENEWAL', owner_user_id: 'user_01', title: 'Guggenheim Annual License Renewal', estimated_value_cents: 2750000, currency: 'USD', close_target_date: '2026-08-01', probability: 80, notes: null, created_at: now, updated_at: now, organization_name: 'Guggenheim' },
    { deal_id: 'deal_013', client_id: 'cli_013', stage: 'CLOSED_WON', owner_user_id: 'user_02', title: 'Frieze Art Fair Catalogue License', estimated_value_cents: 1500000, currency: 'USD', close_target_date: null, probability: 100, notes: null, created_at: now, updated_at: now, organization_name: 'Frieze' },
    { deal_id: 'deal_014', client_id: 'cli_014', stage: 'CLOSED_LOST', owner_user_id: 'user_01', title: 'Phillips Auction House Proposal', estimated_value_cents: 600000, currency: 'USD', close_target_date: null, probability: 0, notes: null, created_at: now, updated_at: now, organization_name: 'Phillips' },
  ];
}

interface DealMetricsProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function DealMetrics({ autoRefresh = false, refreshInterval = 60000 }: DealMetricsProps) {
  const [deals, setDeals] = useState<LicensingDeal[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchDeals = async () => {
    try {
      const res = await request<{ ok: boolean; data: { deals: LicensingDeal[]; total: number } }>(
        '/arc/licensing/deals?limit=500',
      );
      if (res.ok && res.data) {
        setDeals(res.data.deals || []);
      }
    } catch {
      // Fall back to demo data on auth/network errors
      setDeals(demoMetricsDeals());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDeals();
    if (autoRefresh) {
      const interval = setInterval(fetchDeals, refreshInterval);
      return () => clearInterval(interval);
    }
  }, [autoRefresh, refreshInterval]);

  const totalDeals = deals.length;
  const pipelineValue = deals
    .filter((d) => !d.stage.startsWith('CLOSED'))
    .reduce((sum, d) => sum + d.estimated_value_cents, 0);
  const activeDeals = deals.filter((d) => d.stage === 'ACTIVE').length;
  const avgProbability = totalDeals > 0
    ? Math.round(deals.reduce((sum, d) => sum + d.probability, 0) / totalDeals)
    : 0;

  if (loading) {
    return (
      <div className="grid grid-cols-4 gap-4 animate-pulse">
        {[...Array(4)].map((_, i) => (
          <div key={i} className="h-24 bg-arc-bg-3 rounded-[var(--arc-radius-small)]" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Total Deals</div>
        <div className="text-3xl font-bold text-arc-text-1 mt-1">{totalDeals}</div>
        <div className="text-xs text-arc-text-3 mt-1">All stages</div>
      </div>
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Pipeline Value</div>
        <div className="text-3xl font-bold text-arc-success mt-1">
          ${(pipelineValue / 100).toLocaleString()}
        </div>
        <div className="text-xs text-arc-text-3 mt-1">Open deals only</div>
      </div>
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Active Licenses</div>
        <div className="text-3xl font-bold text-arc-info mt-1">{activeDeals}</div>
        <div className="text-xs text-arc-text-3 mt-1">Stage = ACTIVE</div>
      </div>
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-5">
        <div className="text-sm text-arc-text-2 font-medium">Avg Probability</div>
        <div className="text-3xl font-bold text-arc-purple-1 mt-1">{avgProbability}%</div>
        <div className="text-xs text-arc-text-3 mt-1">Across all deals</div>
      </div>
    </div>
  );
}
