/**
 * Contract Management Page
 *
 * Templates, document workflow, approvals, and e-sign tracking.
 */

'use client';

import { useState } from 'react';
import { configureApi } from '@arc/shared/lib/api-client';
import {
  ContractMetrics,
  TemplateRegistry,
  DocumentWorkflow,
  ApprovalQueue,
} from '../../components/contracts';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function ContractsPage() {
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null);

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
          <ContractMetrics autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* Deal ID Input for Document Workflow */}
        <section>
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-6">
            <h3 className="text-lg font-semibold text-arc-text-1 mb-3">Document Workflow</h3>
            <p className="text-sm text-arc-text-2 mb-4">
              Enter a deal ID to view and manage its contract documents, approvals, and signatures.
            </p>
            <div className="flex gap-3">
              <input
                type="text"
                placeholder="Enter deal ID..."
                value={selectedDealId || ''}
                onChange={(e) => setSelectedDealId(e.target.value || null)}
                className="flex-1 px-4 py-2 bg-arc-bg-3 border border-arc-border-1 text-arc-text-1 rounded-[var(--arc-radius-small)] text-sm focus:border-arc-gold-border focus:outline-none placeholder:text-arc-text-3"
              />
              <button
                onClick={() => setSelectedDealId(null)}
                className="px-4 py-2 bg-arc-bg-3 hover:bg-arc-bg-1 text-arc-text-2 rounded-[var(--arc-radius-button)] text-sm font-medium duration-[var(--arc-transition-fast)]"
              >
                Clear
              </button>
            </div>
          </div>
        </section>

        {/* Document Workflow */}
        <section>
          <DocumentWorkflow dealId={selectedDealId} autoRefresh={true} refreshInterval={20000} />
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
