/**
 * Document Workflow Component
 *
 * Per-deal document list with status badges, generate/upload actions,
 * signature sending, and envelope tracking.
 */

'use client';

import { useEffect, useState } from 'react';
import { request } from '@arc/shared/lib/api-client';
import type { ContractDocument, SignatureEnvelope } from '@arc/shared/lib/types';
import { DocumentStatusBadge } from './DocumentStatusBadge';

interface DocumentWorkflowProps {
  dealId: string | null;
  autoRefresh?: boolean;
  refreshInterval?: number;
}

export function DocumentWorkflow({ dealId, autoRefresh = false, refreshInterval = 30000 }: DocumentWorkflowProps) {
  const [documents, setDocuments] = useState<ContractDocument[]>([]);
  const [envelopes, setEnvelopes] = useState<SignatureEnvelope[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState<string | null>(null);

  const fetchData = async () => {
    if (!dealId) return;
    try {
      const [docRes, sigRes] = await Promise.all([
        request<{ ok: boolean; data: { documents: ContractDocument[] } }>(
          `/arc/licensing/deals/${encodeURIComponent(dealId)}/documents`,
        ),
        request<{ ok: boolean; data: { envelopes: SignatureEnvelope[] } }>(
          `/arc/licensing/deals/${encodeURIComponent(dealId)}/signatures`,
        ),
      ]);
      if (docRes.ok && docRes.data) setDocuments(docRes.data.documents || []);
      if (sigRes.ok && sigRes.data) setEnvelopes(sigRes.data.envelopes || []);
    } catch {
      // Non-critical
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (dealId) {
      setLoading(true);
      fetchData();
      if (autoRefresh) {
        const interval = setInterval(fetchData, refreshInterval);
        return () => clearInterval(interval);
      }
    } else {
      setDocuments([]);
      setEnvelopes([]);
    }
  }, [dealId, autoRefresh, refreshInterval]);

  const handleSendForSignature = async (docId: string) => {
    if (!dealId) return;
    setSending(docId);
    try {
      await request<{ ok: boolean }>(`/arc/licensing/deals/${encodeURIComponent(dealId)}/signatures/send`, {
        method: 'POST',
        body: { doc_id: docId, provider: 'DOCUSIGN', signers_json: '[]' },
      });
      fetchData();
    } catch {
      // Handle silently
    } finally {
      setSending(null);
    }
  };

  if (!dealId) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-12 text-center">
        <div className="text-5xl mb-4">📄</div>
        <p className="text-arc-text-2 text-lg">Select a deal to manage documents</p>
        <p className="text-arc-text-3 text-sm mt-2">Documents are scoped to individual deals</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1 p-8 animate-pulse">
        <div className="h-4 bg-arc-bg-3 rounded w-1/3 mb-4" />
        {[...Array(2)].map((_, i) => (
          <div key={i} className="h-16 bg-arc-bg-3 rounded mb-2" />
        ))}
      </div>
    );
  }

  const getEnvelopeForDoc = (docId: string) =>
    envelopes.find((e) => e.doc_id === docId);

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-small)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1 flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold text-arc-text-1">Documents & Signatures</h2>
          <p className="text-sm text-arc-text-2 mt-1">Contract documents for this deal</p>
        </div>
        <span className="px-3 py-1 bg-arc-info-dim text-arc-info text-sm font-semibold rounded-[var(--arc-radius-pill)]">
          {documents.length} docs
        </span>
      </div>

      {documents.length === 0 ? (
        <div className="text-center py-12">
          <div className="text-5xl mb-4">📂</div>
          <p className="text-arc-text-2">No documents yet</p>
          <p className="text-arc-text-3 text-sm mt-2">Generate from a template or upload a document</p>
        </div>
      ) : (
        <div className="divide-y divide-arc-border-1">
          {documents.map((doc) => {
            const envelope = getEnvelopeForDoc(doc.doc_id);
            return (
              <div key={doc.doc_id} className="px-6 py-4 hover:bg-arc-bg-3 duration-[var(--arc-transition-fast)]">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2">
                      <DocumentStatusBadge status={doc.status} />
                      <span className="text-sm font-medium text-arc-text-1">{doc.doc_format}</span>
                      {doc.template_id && (
                        <span className="text-xs text-arc-text-3">from template</span>
                      )}
                    </div>
                    <div className="text-xs text-arc-text-3 mt-1 font-mono">{doc.doc_id}</div>
                    <div className="text-xs text-arc-text-3 mt-0.5">
                      Created {new Date(doc.created_at).toLocaleString()}
                      {doc.created_by && ` by ${doc.created_by}`}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {doc.status === 'APPROVED' && !envelope && (
                      <button
                        onClick={() => handleSendForSignature(doc.doc_id)}
                        disabled={sending === doc.doc_id}
                        className="px-3 py-1.5 bg-arc-gold-1 hover:bg-arc-gold-1/90 text-arc-black text-xs font-semibold rounded-[var(--arc-radius-button)] duration-[var(--arc-transition-fast)] disabled:opacity-50"
                      >
                        {sending === doc.doc_id ? 'Sending...' : 'Send for Signature'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Signature Envelope */}
                {envelope && (
                  <div className="mt-3 bg-arc-bg-3 rounded-[var(--arc-radius-small)] p-3 border border-arc-border-1">
                    <div className="flex items-center gap-3">
                      <span className="text-sm">✍️</span>
                      <DocumentStatusBadge status={envelope.status} />
                      <span className="text-xs text-arc-text-3">{envelope.provider}</span>
                      {envelope.signed_at && (
                        <span className="text-xs text-arc-success font-semibold">
                          Signed {new Date(envelope.signed_at).toLocaleDateString()}
                        </span>
                      )}
                      {envelope.status === 'SIGNED' || envelope.status === 'SIGNED_REDUCED' ? (
                        <span className="px-2 py-0.5 bg-arc-success-dim text-arc-success text-xs font-bold rounded-[var(--arc-radius-pill)] ml-auto">
                          Rights Granted
                        </span>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
