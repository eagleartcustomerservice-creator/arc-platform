/**
 * Deal Detail Panel Component
 *
 * Expanded view of a single deal: client, contacts, assets, terms, events.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { DealRoomDTO } from '@arc/shared/lib/types';
import { DealEventTimeline } from './DealEventTimeline';

const DEMO_DEAL_ROOMS: Record<string, DealRoomDTO> = {
  deal_001: {
    deal: { deal_id: 'deal_001', client_id: 'cli_001', stage: 'LEAD', owner_user_id: 'user_01', title: 'MoMA Exhibition Print License', estimated_value_cents: 1200000, currency: 'USD', close_target_date: '2026-06-15', probability: 20, notes: 'Initial inquiry from curatorial team', created_at: '2026-02-10T09:00:00Z', updated_at: '2026-02-18T14:30:00Z', organization_name: 'Museum of Modern Art' },
    client: { client_id: 'cli_001', organization_name: 'Museum of Modern Art' },
    contacts: [
      { contact_id: 'con_001', client_id: 'cli_001', name: 'Sarah Chen', email: 's.chen@moma.org', phone: null, role: 'Curator', is_primary: 1, created_at: '2026-02-10T09:00:00Z' },
      { contact_id: 'con_002', client_id: 'cli_001', name: 'James Wright', email: 'j.wright@moma.org', phone: null, role: 'Licensing Manager', is_primary: 0, created_at: '2026-02-10T09:00:00Z' },
    ],
    assets: [{ deal_id: 'deal_001', asset_id: 'master_00a1', role: 'PRIMARY', created_at: '2026-02-12T10:00:00Z' }],
    terms: null,
    events: [
      { event_id: 'ev_001', deal_id: 'deal_001', event_type: 'DEAL_CREATED', actor_user_id: 'user_01', payload_json: '{"source":"inbound email"}', created_at: '2026-02-10T09:00:00Z' },
      { event_id: 'ev_002', deal_id: 'deal_001', event_type: 'ASSET_ATTACHED', actor_user_id: 'user_01', payload_json: '{"asset_id":"master_00a1","role":"PRIMARY"}', created_at: '2026-02-12T10:00:00Z' },
    ],
  },
  deal_005: {
    deal: { deal_id: 'deal_005', client_id: 'cli_005', stage: 'NEGOTIATION', owner_user_id: 'user_02', title: 'Gagosian Commercial Print Run', estimated_value_cents: 7500000, currency: 'USD', close_target_date: '2026-03-30', probability: 55, notes: 'Limited edition series — 250 prints', created_at: '2026-01-20T11:00:00Z', updated_at: '2026-02-19T16:00:00Z', organization_name: 'Gagosian Gallery' },
    client: { client_id: 'cli_005', organization_name: 'Gagosian Gallery' },
    contacts: [
      { contact_id: 'con_005', client_id: 'cli_005', name: 'Marcus Bellini', email: 'm.bellini@gagosian.com', phone: null, role: 'Director of Editions', is_primary: 1, created_at: '2026-01-20T11:00:00Z' },
    ],
    assets: [
      { deal_id: 'deal_005', asset_id: 'master_00c3', role: 'PRIMARY', created_at: '2026-01-22T14:00:00Z' },
      { deal_id: 'deal_005', asset_id: 'master_00c4', role: 'OPTIONAL', created_at: '2026-01-25T09:00:00Z' },
    ],
    terms: { scope: 'PRINT', fee_model: 'FLAT', fee_cents: 7500000, territory: 'WORLDWIDE', edition_cap: 250, revshare_bps: null, start_date: '2026-04-01', end_date: '2027-04-01', auto_renew: 0, created_at: '2026-02-05T10:00:00Z', updated_at: '2026-02-15T11:00:00Z' } as any,
    events: [
      { event_id: 'ev_010', deal_id: 'deal_005', event_type: 'DEAL_CREATED', actor_user_id: 'user_02', payload_json: '{"source":"gallery referral"}', created_at: '2026-01-20T11:00:00Z' },
      { event_id: 'ev_011', deal_id: 'deal_005', event_type: 'STAGE_CHANGED', actor_user_id: 'user_02', payload_json: '{"from":"LEAD","to":"QUALIFIED"}', created_at: '2026-01-28T09:00:00Z' },
      { event_id: 'ev_012', deal_id: 'deal_005', event_type: 'TERMS_UPDATED', actor_user_id: 'user_02', payload_json: '{"scope":"PRINT","fee":"$75,000"}', created_at: '2026-02-05T10:00:00Z' },
      { event_id: 'ev_013', deal_id: 'deal_005', event_type: 'STAGE_CHANGED', actor_user_id: 'user_02', payload_json: '{"from":"QUALIFIED","to":"NEGOTIATION"}', created_at: '2026-02-10T14:00:00Z' },
    ],
  },
  deal_009: {
    deal: { deal_id: 'deal_009', client_id: 'cli_009', stage: 'ACTIVE', owner_user_id: 'user_02', title: 'Artsy Platform Editorial License', estimated_value_cents: 950000, currency: 'USD', close_target_date: null, probability: 100, notes: 'Covers editorial use across Artsy editorial and social', created_at: '2025-11-01T10:00:00Z', updated_at: '2026-02-01T08:00:00Z', organization_name: 'Artsy' },
    client: { client_id: 'cli_009', organization_name: 'Artsy' },
    contacts: [
      { contact_id: 'con_009', client_id: 'cli_009', name: 'Elena Rodriguez', email: 'e.rodriguez@artsy.net', phone: null, role: 'Head of Content', is_primary: 1, created_at: '2025-11-01T10:00:00Z' },
    ],
    assets: [{ deal_id: 'deal_009', asset_id: 'master_00e1', role: 'PRIMARY', created_at: '2025-11-05T09:00:00Z' }],
    terms: { scope: 'EDITORIAL', fee_model: 'SUBSCRIPTION', fee_cents: 950000, territory: 'WORLDWIDE', edition_cap: null, revshare_bps: null, start_date: '2025-12-01', end_date: '2026-12-01', auto_renew: 1, created_at: '2025-11-20T10:00:00Z', updated_at: '2025-11-20T10:00:00Z' } as any,
    events: [
      { event_id: 'ev_020', deal_id: 'deal_009', event_type: 'DEAL_CREATED', actor_user_id: 'user_02', payload_json: '{"source":"partnership"}', created_at: '2025-11-01T10:00:00Z' },
      { event_id: 'ev_021', deal_id: 'deal_009', event_type: 'SIGNATURE_COMPLETED', actor_user_id: 'user_02', payload_json: '{"method":"DocuSign"}', created_at: '2025-11-25T16:00:00Z' },
      { event_id: 'ev_022', deal_id: 'deal_009', event_type: 'RIGHTS_GRANT_ISSUED', actor_user_id: 'user_02', payload_json: '{"scope":"EDITORIAL","territory":"WORLDWIDE"}', created_at: '2025-12-01T00:00:00Z' },
    ],
  },
};

function getDemoDealRoom(dealId: string): DealRoomDTO {
  if (DEMO_DEAL_ROOMS[dealId]) return DEMO_DEAL_ROOMS[dealId];
  const now = new Date().toISOString();
  return {
    deal: { deal_id: dealId, client_id: 'cli_demo', stage: 'LEAD', owner_user_id: 'user_01', title: 'Demo Deal', estimated_value_cents: 500000, currency: 'USD', close_target_date: null, probability: 25, notes: null, created_at: now, updated_at: now, organization_name: 'Demo Organization' },
    client: { client_id: 'cli_demo', organization_name: 'Demo Organization' },
    contacts: [],
    assets: [],
    terms: null,
    events: [
      { event_id: 'ev_demo', deal_id: dealId, event_type: 'DEAL_CREATED', actor_user_id: 'user_01', payload_json: '{"source":"demo"}', created_at: now },
    ],
  };
}

interface DealDetailPanelProps {
  dealId: string | null;
}

export function DealDetailPanel({ dealId }: DealDetailPanelProps) {
  const [data, setData] = useState<DealRoomDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dealId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    request<{ ok: boolean; data: DealRoomDTO }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}`)
      .then((res) => {
        if (res.ok && res.data) setData(res.data);
      })
      .catch(() => {
        // Fall back to demo data on auth/network errors
        setData(getDemoDealRoom(dealId));
        setError(null);
      })
      .finally(() => setLoading(false));
  }, [dealId]);

  if (!dealId) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-12 text-center">
        <div className="text-5xl mb-4">📋</div>
        <p className="text-arc-text-2 text-lg">Select a deal to view details</p>
        <p className="text-arc-text-3 text-sm mt-2">Click on any deal card in the pipeline above</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-8 animate-pulse">
        <div className="h-6 bg-arc-bg-3 rounded w-1/3 mb-4" />
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-4 bg-arc-bg-3 rounded w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-small)] p-6">
        <p className="text-arc-danger font-semibold">Error loading deal</p>
        <p className="text-arc-text-2 text-sm mt-1">{error}</p>
      </div>
    );
  }

  if (!data) return null;
  const { deal, client, contacts, assets, terms, events } = data;

  const getStageBadge = (stage: string) => {
    const colors: Record<string, string> = {
      LEAD: 'bg-arc-bg-3 text-arc-text-2',
      QUALIFIED: 'bg-arc-info-dim text-arc-info',
      NEGOTIATION: 'bg-arc-warning-dim text-arc-warning',
      LEGAL: 'bg-arc-warning-dim text-arc-warning',
      SIGNING: 'bg-arc-purple-dim text-arc-purple-1',
      ACTIVE: 'bg-arc-success-dim text-arc-success',
      RENEWAL: 'bg-arc-info-dim text-arc-info',
      CLOSED_WON: 'bg-arc-success-dim text-arc-success',
      CLOSED_LOST: 'bg-arc-danger-dim text-arc-danger',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-[var(--arc-radius-pill)] ${colors[stage] || 'bg-arc-bg-3 text-arc-text-2'}`}>
        {stage.replace(/_/g, ' ')}
      </span>
    );
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      {/* Header */}
      <div className="px-6 py-4 border-b border-arc-border-1">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-arc-text-1">{deal.title}</h2>
            <div className="flex items-center gap-3 mt-2">
              {getStageBadge(deal.stage)}
              <span className="text-sm text-arc-text-3">
                Owner: <strong className="text-arc-text-2">{deal.owner_user_id}</strong>
              </span>
              <span className="text-sm text-arc-success font-semibold">
                ${(deal.estimated_value_cents / 100).toLocaleString()}
              </span>
            </div>
          </div>
          <div className="text-right text-sm text-arc-text-3">
            <div>Probability: {deal.probability}%</div>
            {deal.close_target_date && <div>Target: {new Date(deal.close_target_date).toLocaleDateString()}</div>}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-6">
        {/* Client & Contacts */}
        <div>
          <h3 className="text-sm font-bold text-arc-text-2 mb-3">Client</h3>
          {client ? (
            <div className="bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-4 border border-arc-border-1">
              <div className="font-medium text-arc-text-1">{client.organization_name}</div>
              <div className="text-xs text-arc-text-3 mt-1">ID: {client.client_id}</div>
            </div>
          ) : (
            <div className="text-sm text-arc-text-3">No client data</div>
          )}

          <h3 className="text-sm font-bold text-arc-text-2 mt-4 mb-2">Contacts ({contacts.length})</h3>
          {contacts.length === 0 ? (
            <div className="text-sm text-arc-text-3">No contacts</div>
          ) : (
            <div className="space-y-2">
              {contacts.map((c) => (
                <div key={c.contact_id} className="bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 border border-arc-border-1 text-sm">
                  <div className="font-medium text-arc-text-1">{c.name}</div>
                  <div className="text-xs text-arc-text-3">
                    {c.role && <span className="mr-2">{c.role}</span>}
                    {c.email && <span>{c.email}</span>}
                    {c.is_primary === 1 && (
                      <span className="ml-2 px-1.5 py-0.5 bg-arc-purple-dim text-arc-purple-1 text-xs rounded-[var(--arc-radius-pill)]">Primary</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Assets & Terms */}
        <div>
          <h3 className="text-sm font-bold text-arc-text-2 mb-3">Assets ({assets.length})</h3>
          {assets.length === 0 ? (
            <div className="text-sm text-arc-text-3">No assets attached</div>
          ) : (
            <div className="space-y-2">
              {assets.map((a) => (
                <div key={`${a.deal_id}-${a.asset_id}`} className="bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 border border-arc-border-1 text-sm flex justify-between items-center">
                  <span className="font-mono text-xs text-arc-text-2">{a.asset_id}</span>
                  <span className={`px-2 py-0.5 text-xs rounded-[var(--arc-radius-pill)] ${a.role === 'PRIMARY' ? 'bg-arc-purple-dim text-arc-purple-1' : 'bg-arc-bg-2 text-arc-text-2'}`}>
                    {a.role}
                  </span>
                </div>
              ))}
            </div>
          )}

          <h3 className="text-sm font-bold text-arc-text-2 mt-4 mb-2">Terms</h3>
          {terms ? (
            <div className="bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-4 border border-arc-border-1">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-arc-text-3 text-xs">Scope</div>
                  <div className="font-semibold text-arc-text-1">{terms.scope}</div>
                </div>
                <div>
                  <div className="text-arc-text-3 text-xs">Fee Model</div>
                  <div className="font-semibold text-arc-text-1">{terms.fee_model}</div>
                </div>
                <div>
                  <div className="text-arc-text-3 text-xs">Fee</div>
                  <div className="font-semibold text-arc-text-1">${(terms.fee_cents / 100).toLocaleString()}</div>
                </div>
                <div>
                  <div className="text-arc-text-3 text-xs">Territory</div>
                  <div className="font-semibold text-arc-text-1">{terms.territory || 'WORLDWIDE'}</div>
                </div>
                {terms.edition_cap && (
                  <div>
                    <div className="text-arc-text-3 text-xs">Edition Cap</div>
                    <div className="font-semibold text-arc-text-1">{terms.edition_cap}</div>
                  </div>
                )}
                {terms.revshare_bps && (
                  <div>
                    <div className="text-arc-text-3 text-xs">Rev Share</div>
                    <div className="font-semibold text-arc-text-1">{(terms.revshare_bps / 100).toFixed(1)}%</div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-sm text-arc-text-3">No terms set</div>
          )}
        </div>
      </div>

      {/* Events */}
      <div className="px-6 pb-6">
        <DealEventTimeline events={events} />
      </div>
    </div>
  );
}
