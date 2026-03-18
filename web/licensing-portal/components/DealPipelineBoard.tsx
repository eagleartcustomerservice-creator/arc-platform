/**
 * Deal Pipeline Board Component
 *
 * Kanban-style board showing deals grouped by stage columns.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { LicensingDeal, DealStage } from '@arc/shared/lib/types';

const STAGE_ORDER: DealStage[] = [
  'LEAD', 'QUALIFIED', 'NEGOTIATION', 'LEGAL', 'SIGNING', 'ACTIVE', 'RENEWAL', 'CLOSED_WON', 'CLOSED_LOST',
];

const STAGE_COLORS: Record<DealStage, string> = {
  LEAD: 'border-arc-border-2',
  QUALIFIED: 'border-arc-info',
  NEGOTIATION: 'border-arc-warning',
  LEGAL: 'border-arc-warning',
  SIGNING: 'border-arc-purple-1',
  ACTIVE: 'border-arc-success',
  RENEWAL: 'border-arc-info',
  CLOSED_WON: 'border-arc-success',
  CLOSED_LOST: 'border-arc-danger',
};

function demoDeals(): LicensingDeal[] {
  const now = new Date().toISOString();
  return [
    { deal_id: 'deal_001', client_id: 'cli_001', stage: 'LEAD', owner_user_id: 'user_01', title: 'MoMA Exhibition Print License', estimated_value_cents: 1200000, currency: 'USD', close_target_date: '2026-06-15', probability: 20, notes: null, created_at: now, updated_at: now, organization_name: 'Museum of Modern Art' },
    { deal_id: 'deal_002', client_id: 'cli_002', stage: 'LEAD', owner_user_id: 'user_01', title: 'Saatchi Gallery Digital Display', estimated_value_cents: 450000, currency: 'USD', close_target_date: '2026-05-01', probability: 15, notes: null, created_at: now, updated_at: now, organization_name: 'Saatchi Gallery' },
    { deal_id: 'deal_003', client_id: 'cli_003', stage: 'QUALIFIED', owner_user_id: 'user_02', title: 'Hauser & Wirth Reproduction Rights', estimated_value_cents: 3500000, currency: 'USD', close_target_date: '2026-04-20', probability: 40, notes: null, created_at: now, updated_at: now, organization_name: 'Hauser & Wirth' },
    { deal_id: 'deal_004', client_id: 'cli_004', stage: 'QUALIFIED', owner_user_id: 'user_01', title: 'Tate Modern Educational License', estimated_value_cents: 800000, currency: 'USD', close_target_date: '2026-07-10', probability: 35, notes: null, created_at: now, updated_at: now, organization_name: 'Tate Modern' },
    { deal_id: 'deal_005', client_id: 'cli_005', stage: 'NEGOTIATION', owner_user_id: 'user_02', title: 'Gagosian Commercial Print Run', estimated_value_cents: 7500000, currency: 'USD', close_target_date: '2026-03-30', probability: 55, notes: null, created_at: now, updated_at: now, organization_name: 'Gagosian Gallery' },
    { deal_id: 'deal_006', client_id: 'cli_006', stage: 'NEGOTIATION', owner_user_id: 'user_01', title: 'Pace Gallery Limited Editions', estimated_value_cents: 2200000, currency: 'USD', close_target_date: '2026-05-15', probability: 50, notes: null, created_at: now, updated_at: now, organization_name: 'Pace Gallery' },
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

interface DealPipelineBoardProps {
  autoRefresh?: boolean;
  refreshInterval?: number;
  onSelectDeal?: (dealId: string) => void;
}

export function DealPipelineBoard({ autoRefresh = false, refreshInterval = 30000, onSelectDeal }: DealPipelineBoardProps) {
  const [deals, setDeals] = useState<LicensingDeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDeals = async () => {
    try {
      const res = await request<{ ok: boolean; data: { deals: LicensingDeal[]; total: number } }>(
        '/arc/licensing/deals?limit=500',
      );
      if (res.ok && res.data) {
        setDeals(res.data.deals || []);
        setError(null);
      }
    } catch {
      // Fall back to demo data on auth/network errors
      setDeals(demoDeals());
      setError(null);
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

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-8 animate-pulse">
        <div className="h-4 bg-arc-bg-3 rounded w-1/4 mb-4" />
        <div className="flex gap-4 overflow-x-auto">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="min-w-[220px] h-48 bg-arc-bg-3 rounded-[var(--arc-radius-small)]" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-small)] p-6">
        <p className="text-arc-danger font-semibold">Error loading pipeline</p>
        <p className="text-arc-text-2 text-sm mt-1">{error}</p>
      </div>
    );
  }

  const grouped = STAGE_ORDER.reduce<Record<string, LicensingDeal[]>>((acc, stage) => {
    acc[stage] = deals.filter((d) => d.stage === stage);
    return acc;
  }, {});

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Deal Pipeline</h2>
          <p className="text-sm text-arc-text-2 mt-1">Drag-free kanban view of all licensing deals</p>
        </div>
        <span className="px-3 py-1 bg-arc-purple-dim text-arc-purple-1 text-sm font-semibold rounded-[var(--arc-radius-pill)]">
          {deals.length} deals
        </span>
      </div>

      <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {STAGE_ORDER.map((stage) => (
          <div key={stage}>
            <div className={`rounded-[var(--arc-radius-small)] border-2 bg-arc-bg-3 ${STAGE_COLORS[stage]} p-3`}>
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-sm font-bold text-arc-text-2">{stage.replace(/_/g, ' ')}</h3>
                <span className="text-xs font-semibold text-arc-text-3 bg-arc-bg-2 px-2 py-0.5 rounded-[var(--arc-radius-pill)]">
                  {grouped[stage]?.length || 0}
                </span>
              </div>
              <div className="space-y-2">
                {(grouped[stage] || []).length === 0 ? (
                  <div className="text-center py-4 text-xs text-arc-text-3">No deals</div>
                ) : (
                  (grouped[stage] || []).map((deal) => (
                    <button
                      key={deal.deal_id}
                      onClick={() => onSelectDeal?.(deal.deal_id)}
                      className="w-full text-left bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-3 hover:border-arc-purple-border transition-colors duration-[var(--arc-transition-fast)]"
                    >
                      <div className="font-medium text-sm text-arc-text-1 truncate">{deal.title}</div>
                      {deal.organization_name && (
                        <div className="text-xs text-arc-text-3 mt-1 truncate">{deal.organization_name}</div>
                      )}
                      <div className="flex justify-between items-center mt-2 text-xs">
                        <span className="text-arc-success font-semibold">
                          ${(deal.estimated_value_cents / 100).toLocaleString()}
                        </span>
                        <span className="text-arc-text-3">{deal.probability}%</span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
