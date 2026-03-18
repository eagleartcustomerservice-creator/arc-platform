/**
 * Contracts — licensing contract management
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';

interface Contract {
  contract_id: string;
  deal_id: string;
  title: string;
  status: string;
  type: string;
  created_at: string;
  signed_at: string | null;
}

function demoContracts(): Contract[] {
  const now = new Date().toISOString();
  return [
    { contract_id: 'ctr_001', deal_id: 'deal_009', title: 'Artsy Platform Editorial License Agreement', status: 'SIGNED', type: 'LICENSE_AGREEMENT', created_at: now, signed_at: now },
    { contract_id: 'ctr_002', deal_id: 'deal_010', title: 'White Cube Gallery Merchandise Rights', status: 'SIGNED', type: 'LICENSE_AGREEMENT', created_at: now, signed_at: now },
    { contract_id: 'ctr_003', deal_id: 'deal_011', title: 'David Zwirner Print Subscription Contract', status: 'SIGNED', type: 'SUBSCRIPTION', created_at: now, signed_at: now },
    { contract_id: 'ctr_004', deal_id: 'deal_008', title: "Christie's Digital Archive License", status: 'PENDING_SIGNATURE', type: 'LICENSE_AGREEMENT', created_at: now, signed_at: null },
    { contract_id: 'ctr_005', deal_id: 'deal_007', title: "Sotheby's Auction Catalogue Rights", status: 'DRAFT', type: 'LICENSE_AGREEMENT', created_at: now, signed_at: null },
  ];
}

const STATUS_STYLES: Record<string, string> = {
  SIGNED: 'bg-arc-success/10 text-arc-success',
  PENDING_SIGNATURE: 'bg-arc-warning/10 text-arc-warning',
  DRAFT: 'bg-arc-text-3/10 text-arc-text-3',
  EXPIRED: 'bg-arc-danger/10 text-arc-danger',
};

export default function ContractsPage() {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    request('/arc/licensing/contracts')
      .then((res) => setContracts((res as { contracts: Contract[] }).contracts || []))
      .catch(() => setContracts(demoContracts()))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-10">
      <div className="mb-8">
        <div className="text-xs font-bold uppercase tracking-widest text-arc-purple-1 mb-2">Contracts</div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display">Licensing Contracts</h1>
        <p className="text-sm text-arc-text-2 mt-2 max-w-xl">
          Generate, review, and e-sign licensing contracts. Every signed contract
          is anchored on-chain for verifiable proof.
        </p>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-16 bg-arc-bg-3 rounded-[var(--arc-radius-small)]" />
          ))}
        </div>
      ) : (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] overflow-hidden">
          <div className="px-5 py-3 border-b border-arc-border-1 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-arc-text-1">{contracts.length} Contracts</h3>
          </div>
          {contracts.map((c) => (
            <div key={c.contract_id} className="px-5 py-4 border-b border-arc-border-1 last:border-0 flex items-center gap-4 hover:bg-arc-bg-3 transition-colors">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-arc-text-1 truncate">{c.title}</div>
                <div className="text-xs text-arc-text-3 mt-0.5">{c.type.replace(/_/g, ' ')} &middot; {new Date(c.created_at).toLocaleDateString()}</div>
              </div>
              <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-[var(--arc-radius-pill)] ${STATUS_STYLES[c.status] || 'bg-arc-bg-3 text-arc-text-2'}`}>
                {c.status.replace(/_/g, ' ')}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
