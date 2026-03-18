/**
 * Contract Management Page
 *
 * Templates, document workflow, approvals, and e-sign tracking.
 */

'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ContractMetrics,
  TemplateRegistry,
  DocumentWorkflow,
  ContractTimeline,
  ApprovalQueue,
} from '../../components/contracts';
import { request } from '../../lib/api-client';
import type { LicensingDeal } from '../../../shared/lib/types';

type DealsListResponse = {
  ok: boolean;
  data: {
    deals: LicensingDeal[];
    total: number;
  };
};

export default function ContractsPage() {
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);
  const [deals, setDeals] = useState<LicensingDeal[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(true);
  const [dealLoadError, setDealLoadError] = useState<string | null>(null);

  const selectedDeal = useMemo(
    () => deals.find((deal) => deal.deal_id === selectedDealId) ?? null,
    [deals, selectedDealId],
  );

  const featuredDeals = useMemo(
    () => deals
      .filter((deal) => ['NEGOTIATION', 'LEGAL', 'SIGNING'].includes(deal.stage))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .slice(0, 6),
    [deals],
  );

  useEffect(() => {
    let cancelled = false;

    const fetchDeals = async () => {
      try {
        const response = await request<DealsListResponse>('/arc/licensing/deals?limit=500');
        if (!cancelled && response.ok && response.data?.deals) {
          setDeals(response.data.deals);
          setDealLoadError(null);
        }
      } catch (err) {
        if (!cancelled) {
          const message = err instanceof Error ? err.message : 'Failed to load deals';
          setDealLoadError(message);
          setDeals([]);
        }
      } finally {
        if (!cancelled) {
          setLoadingDeals(false);
        }
      }
    };

    fetchDeals();
    const interval = setInterval(fetchDeals, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="min-h-screen bg-arc-bg-1">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            Contract Management
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Manage contract templates, generate deal documents, route for approval,
            and send for electronic signature. Signed contracts automatically issue
            rights grants via the contract-to-rights reducer.
          </p>
        </div>
      </div>

      {/* Dashboard */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Metrics */}
        <section>
          <ContractMetrics dealId={selectedDealId} autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Deal Selection */}
        <section>
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-6">
            <h3 className="text-lg font-semibold text-arc-text-1 mb-3">Deal Selection</h3>
            <p className="text-sm text-arc-text-2 mb-4">
              Select a deal to manage its document lifecycle. The field supports IDs and autocomplete.
            </p>
            <div className="flex flex-wrap gap-3">
              <input
                type="text"
                list="contracts-deal-options"
                placeholder={loadingDeals ? 'Loading deals...' : 'Enter or select deal ID...'}
                value={selectedDealId || ''}
                onChange={(e) => setSelectedDealId(e.target.value || null)}
                className="flex-1 px-4 py-2 bg-arc-bg-3 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm focus:border-arc-gold-border focus:outline-none placeholder:text-arc-text-3"
              />
              <datalist id="contracts-deal-options">
                {deals.map((deal) => (
                  <option key={deal.deal_id} value={deal.deal_id}>
                    {deal.title}
                    {deal.organization_name ? ` · ${deal.organization_name}` : ''}
                  </option>
                ))}
              </datalist>
              <button
                onClick={() => setSelectedDealId(null)}
                className="px-4 py-2 bg-arc-bg-3 hover:bg-arc-bg-1 text-arc-text-2 rounded-[var(--arc-radius-button)] text-sm font-medium duration-[var(--arc-transition-fast)]"
              >
                Clear
              </button>
            </div>
            {selectedDeal ? (
              <div className="mt-3 text-xs text-arc-text-3">
                <span className="text-arc-text-1 font-semibold">{selectedDeal.title}</span>
                {' · '}
                stage {selectedDeal.stage}
                {selectedDeal.organization_name ? ` · ${selectedDeal.organization_name}` : ''}
              </div>
            ) : null}
            {dealLoadError ? (
              <div className="mt-3 text-xs text-arc-danger">
                Failed to refresh deals list: {dealLoadError}
              </div>
            ) : null}
            {featuredDeals.length > 0 ? (
              <div className="mt-4">
                <div className="text-xs text-arc-text-3 mb-2">In-flight deals</div>
                <div className="flex flex-wrap gap-2">
                  {featuredDeals.map((deal) => (
                    <button
                      key={deal.deal_id}
                      onClick={() => setSelectedDealId(deal.deal_id)}
                      className={`px-3 py-1.5 text-xs rounded-[var(--arc-radius-button)] border duration-[var(--arc-transition-fast)] ${
                        selectedDealId === deal.deal_id
                          ? 'border-arc-gold-border bg-arc-gold-dim text-arc-gold-1'
                          : 'border-arc-border-1 bg-arc-bg-3 text-arc-text-2 hover:bg-arc-bg-1'
                      }`}
                    >
                      {deal.title}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </section>

        {/* Document Workflow */}
        <section>
          <DocumentWorkflow dealId={selectedDealId} autoRefresh={true} refreshInterval={20000} />
        </section>

        {/* Timeline */}
        <section>
          <ContractTimeline dealId={selectedDealId} autoRefresh={true} refreshInterval={20000} />
        </section>

        {/* Approval Queue */}
        <section>
          <ApprovalQueue autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Template Registry */}
        <section>
          <TemplateRegistry autoRefresh={true} refreshInterval={60000} />
        </section>
      </div>

      {/* Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] p-6">
          <h3 className="font-semibold text-arc-gold-1 mb-3">Document Workflow</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-gold-1 font-medium">Generate / Upload</div>
              <div className="text-arc-text-1">Create from template or upload redline</div>
              <div className="text-xs text-arc-text-3 mt-1">DOCX and PDF formats supported</div>
            </div>
            <div>
              <div className="text-arc-gold-1 font-medium">Review & Approve</div>
              <div className="text-arc-text-1">Route for internal approval gates</div>
              <div className="text-xs text-arc-text-3 mt-1">All approvers must sign off</div>
            </div>
            <div>
              <div className="text-arc-gold-1 font-medium">E-Sign & Activate</div>
              <div className="text-arc-text-1">Send via DocuSign/AdobeSign/HelloSign</div>
              <div className="text-xs text-arc-text-3 mt-1">SIGNED triggers automatic rights grants</div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-arc-success-dim border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4">
          <h4 className="font-semibold text-arc-success text-sm mb-2">Contract-to-Rights Reducer</h4>
          <div className="text-xs text-arc-text-2">
            When a contract is signed, the reducer automatically issues rights grants for all assets in the deal.
            Each grant includes the license scope, territory, validity period, and edition cap from the deal terms.
            The envelope is marked <strong className="text-arc-text-1">SIGNED_REDUCED</strong> to prevent duplicate grants (idempotent).
          </div>
        </div>
      </div>
    </div>
  );
}
